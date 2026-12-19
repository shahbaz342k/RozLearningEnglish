import { spawn, execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import ffmpeg from '@ffmpeg-installer/ffmpeg';
import sharp from 'sharp';
import { AUDIO_RATE, frameSize, hasDevanagari, MAX_GIF, MAX_VIDEO, type Lesson } from './studio';
import { makeRenderer, type SourceImage } from './render';

const loaded = new Set<string>();
function registerFont(family: string, weight: number, italic: boolean) {
  const slug = family.replaceAll(' ', '-').toLowerCase();
  const style = italic ? 'italic' : 'normal';
  const file = `${slug}-latin-${weight}-${style}.woff2`;
  if (loaded.has(file)) return;
  const font = join(process.cwd(), 'node_modules', '@fontsource', slug, 'files', file);
  if (!GlobalFonts.registerFromPath(font, family, { weight, style })) throw new Error('Font missing');
  loaded.add(file);
}

function registerDevanagariFont(family: string) {
  const key = `hi:${family}`;
  if (loaded.has(key)) return;
  const candidates = [
    '/System/Library/Fonts/Kohinoor.ttc',
    '/System/Library/Fonts/Supplemental/Devanagari Sangam MN.ttc',
    '/System/Library/Fonts/Supplemental/DevanagariMT.ttc',
    '/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf',
  ];
  for (const path of candidates) {
    try {
      if (GlobalFonts.registerFromPath(path, family)) {
        loaded.add(key);
        return;
      }
    } catch { /* try next font path */ }
  }
}

async function getBackground(lesson: Lesson) {
  if (lesson.scene === 'solid') return null;
  if (lesson.scene === 'upload') {
    const jpeg = Buffer.from(lesson.image!.split(',')[1], 'base64');
    if (jpeg.readUInt16BE(0) !== 0xffd8) throw new Error('Invalid JPEG');
    const safe = await sharp(jpeg, { limitInputPixels: 5_000_000 }).jpeg({ quality: 95 }).toBuffer();
    return loadImage(safe);
  }
  const path = join(process.cwd(), 'public', 'scenes', `${lesson.scene}.jpg`);
  try {
    await access(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  return loadImage(path);
}

export class DurationError extends Error {}

export async function encode(lesson: Lesson, format: 'gif' | 'mp4', size: number, signal: AbortSignal, voice?: Uint8Array) {
  const gif = format === 'gif';
  const fps = gif ? 12 : 24;
  const { width, height } = frameSize(lesson.ratio, size);
  const canvas = createCanvas(width, height);
  const layer = createCanvas(width, height);
  registerFont(lesson.font, lesson.bold ? 700 : 400, lesson.italic);
  registerFont('Inter', 600, false);
  if (hasDevanagari(lesson.text)) registerDevanagariFont(lesson.hindiFont || 'Noto Sans Devanagari');
  const background = await getBackground(lesson);
  const movie = makeRenderer(
    canvas.getContext('2d') as unknown as CanvasRenderingContext2D,
    layer as unknown as HTMLCanvasElement,
    background as unknown as SourceImage | null, lesson,
  );
  if (!movie.duration || movie.duration > (gif ? MAX_GIF : MAX_VIDEO)) {
    throw new DurationError('Shorten the text or increase the scroll speed before exporting.');
  }
  const frames = Math.ceil(fps * movie.duration);
  const dir = await mkdtemp(join(tmpdir(), 'roz-'));
  const output = join(dir, `lesson.${format}`);
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${width}x${height}`, '-framerate', String(fps), '-i', 'pipe:0'];
  try {
    if (gif) {
      // Only text moves, so one representative frame supplies the entire palette.
      const sample = join(dir, 'still.png');
      const palette = join(dir, 'palette.png');
      movie.draw(movie.poster);
      await writeFile(sample, canvas.toBuffer('image/png'));
      await promisify(execFile)(ffmpeg.path, ['-loglevel', 'error', '-i', sample, '-vf', 'palettegen', palette], { signal });
      args.push('-i', palette, '-filter_complex', '[0:v][1:v]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle', '-loop', lesson.loop ? '0' : '-1');
    } else {
      if (voice) {
        const voicePath = join(dir, 'narration.pcm');
        await writeFile(voicePath, voice);
        args.push('-f', 's16le', '-ar', String(AUDIO_RATE), '-ac', '1', '-i', voicePath,
          '-c:a', 'aac', '-b:a', '96k', '-af', 'apad', '-t', String(frames / fps));
      } else args.push('-an');
      args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-threads', '2', '-preset', 'veryfast', '-crf', '18', '-movflags', '+faststart');
    }
    signal.throwIfAborted();
    const child = spawn(ffmpeg.path, [...args, output], { signal, stdio: ['pipe', 'ignore', 'pipe'] });
    let message = '';
    child.stderr.on('data', (data) => { if (message.length < 800) message += data.toString(); });
    const done = new Promise<void>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code) => code === 0 ? resolve() : reject(new Error(message || 'Encoder stopped')));
    });
    async function* pixels() {
      for (let frame = 0; frame < frames; frame++) {
        signal.throwIfAborted();
        movie.draw(frame / fps);
        // Snapshot the mutable canvas. Pipeline backpressure bounds memory to a few frames.
        yield Buffer.from(canvas.data());
      }
    }
    try {
      await Promise.all([pipeline(Readable.from(pixels(), { objectMode: false }), child.stdin, { signal }), done]);
    } catch (err) {
      child.kill('SIGKILL');
      throw err;
    }
    return await readFile(output);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
