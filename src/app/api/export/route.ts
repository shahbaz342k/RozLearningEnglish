import { z } from 'zod';
import { DurationError, encode } from '@/lib/encoder';
import { AUDIO_RATE, lessonSchema, MAX_VIDEO } from '@/lib/studio';

export const runtime = 'nodejs';
export const maxDuration = 240;
const input = z.discriminatedUnion('format', [
  z.object({ lesson: lessonSchema, format: z.literal('mp4'), size: z.union([z.literal(720), z.literal(1080)]) }),
  z.object({ lesson: lessonSchema, format: z.literal('gif'), size: z.union([z.literal(270), z.literal(360)]) }),
]);
const maxTrack = AUDIO_RATE * 2 * MAX_VIDEO;
let active = 0;

export async function POST(request: Request) {
  const form = request.headers.get('content-type')?.startsWith('multipart/form-data');
  if (Number(request.headers.get('content-length')) > (form ? 2_100_000 + maxTrack : 2_100_000)) {
    return Response.json({ error: 'Background or voice-over too large.' }, { status: 413 });
  }
  let settings: unknown;
  let voice: Uint8Array | undefined;
  try {
    if (form) {
      const body = await request.formData();
      const recording = body.get('voice');
      const config = body.get('settings');
      if (typeof config !== 'string' || !(recording instanceof Blob) || !recording.size || recording.size > maxTrack || recording.size % 2) {
        return Response.json({ error: 'Check the voice-over file.' }, { status: 400 });
      }
      voice = new Uint8Array(await recording.arrayBuffer());
      settings = JSON.parse(config);
    } else settings = await request.json();
  } catch { return Response.json({ error: 'Invalid export request.' }, { status: 400 }); }
  const data = input.safeParse(settings);
  if (!data.success || !data.data.lesson.text.trim() || (voice && data.data.format !== 'mp4')) {
    return Response.json({ error: 'Check your script and export settings.' }, { status: 400 });
  }
  if (active >= 2) return Response.json({ error: 'The render queue is busy. Please try again in a moment.' }, { status: 429 });
  active++;
  const { lesson, format, size } = data.data;
  try {
    const bytes = await encode(lesson, format, size, AbortSignal.any([request.signal, AbortSignal.timeout(220_000)]), voice);
    return new Response(bytes, { headers: {
      'Content-Type': format === 'gif' ? 'image/gif' : 'video/mp4',
      'Content-Disposition': `attachment; filename="RozLearningEnglish.${format}"`,
      'Content-Length': String(bytes.length), 'Cache-Control': 'no-store',
    } });
  } catch (error) {
    if (error instanceof DurationError) return Response.json({ error: error.message }, { status: 422 });
    if (!request.signal.aborted) console.error('Lesson encoding failed:', error);
    return Response.json({ error: 'Unable to finish rendering. Try another size or a shorter script.' }, { status: 500 });
  } finally {
    active--;
  }
}
