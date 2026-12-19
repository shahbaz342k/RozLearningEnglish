import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Check, ChevronDown, Maximize, Minimize, Monitor, Pause, Play, Repeat, RotateCcw, Scan, Smartphone, Square } from 'lucide-react';
import { clamp, frameSize, hasDevanagari, RATIOS, RATIO_NAMES, sceneUrl, timeLabel, type Lesson } from '@/lib/studio';
import { hindiTextFont, makeRenderer, textFont, type LessonRenderer } from '@/lib/render';
import type { VoiceTrack } from '@/lib/voice';
import { IconButton, Popover, Range, Select, type Notify, type Update } from './ui';

export type Player = {
  toggle: () => void;
  pause: () => void;
  seek: (seconds: number) => void;
  skip: (seconds: number) => void;
  snapshot: (shortSide?: number) => Promise<Blob>;
  snapshotSlides: (shortSide?: number) => Promise<Blob[]>;
};

type Props = {
  lesson: Lesson; update: Update; notify: Notify; ref: Ref<Player>; onPlaying: (playing: boolean) => void;
  focus: { line?: number }; onDuration: (seconds: number) => void; onTime: (seconds: number) => void; voice: VoiceTrack | null;
};

const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];

export function Preview({ lesson, update, notify, focus, ref, onDuration, onTime, onPlaying, voice }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const backdrop = useRef<HTMLCanvasElement | null>(null);
  const image = useRef<{ url: string; source: HTMLImageElement | null } | null>(null);
  const engine = useRef<LessonRenderer | null>(null);
  const lastFocus = useRef<Props['focus'] | null>(null);
  const current = useRef(0);
  const [time, setTime] = useState(4);
  const [duration, setDuration] = useState(24);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [compact, setCompact] = useState(false);
  const [safeZone, setSafeZone] = useState(false);
  const [slideCount, setSlideCount] = useState(1);
  const { width: hdWidth, height: hdHeight } = frameSize(lesson.ratio);
  const { width, height } = frameSize(lesson.ratio, compact ? 360 : 720);

  useEffect(() => onPlaying(playing), [onPlaying, playing]);

  // Large CSS downscales make fine letter strokes jagged. Render to a closer
  // backing size when the stage occupies less than half the HD pixel area.
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const bounds = entry.contentRect;
      const scale = Math.min(bounds.width / hdWidth, bounds.height / hdHeight) * window.devicePixelRatio;
      setCompact(scale > 0 && scale < 0.48);
    });
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, [hdWidth, hdHeight]);
  const AspectIcon = lesson.ratio === '16:9' ? Monitor : lesson.ratio === '1:1' ? Square : Smartphone;
  const draw = useCallback((seconds: number, seekAudio = true) => {
    if (!engine.current) return;
    const t = clamp(seconds, 0, engine.current.duration);
    if (seekAudio && audio.current && voice) {
      audio.current.currentTime = Math.min(t, voice.duration);
    }
    engine.current.draw(t); current.current = t; setTime(t); onTime(Math.round(t * 10) / 10);
  }, [voice, onTime]);

  useEffect(() => {
    let outdated = false;
    async function prepare() {
      const url = sceneUrl(lesson);
      let source: HTMLImageElement | null = null;
      if (url) {
        if (image.current?.url === url) source = image.current.source;
        else {
          source = new Image(); source.src = url;
          try {
            await source.decode();
          } catch (error) {
            if (lesson.scene === 'upload') throw error;
            source = null;
            notify('Scene image unavailable; using a gradient background instead.');
          }
          if (outdated) return;
          image.current = { url, source };
        }
      }
      await Promise.all([
        document.fonts.load(textFont(lesson, 48)),
        document.fonts.load('600 19px "Inter"'),
        ...(hasDevanagari(lesson.text) ? [document.fonts.load(hindiTextFont(lesson, 42)).catch(() => [])] : []),
      ]);
      if (outdated || !canvas.current) return;
      const ctx = canvas.current.getContext('2d', { alpha: false });
      if (!ctx) throw new Error('No canvas');
      const layer = backdrop.current ?? document.createElement('canvas');
      layer.width = width; layer.height = height; backdrop.current = layer;
      const previous = engine.current;
      const movie = makeRenderer(ctx, layer, source, lesson);
      engine.current = movie;
      let target = movie.poster;
      if (lastFocus.current === focus && previous?.duration) target = current.current / previous.duration * movie.duration;
      else if (focus.line !== undefined) target = movie.timeForLine(focus.line);
      lastFocus.current = focus;
      setDuration(movie.duration); onDuration(movie.duration);
      setSlideCount(movie.slideCount);
      draw(target); setReady(true);
      if (!movie.duration) setPlaying(false);
    }
    prepare().catch(() => {
      if (!outdated) { setPlaying(false); notify('Unable to draw that background or font. Try another style.', true); }
    });
    return () => { outdated = true; };
  }, [lesson, width, height, focus, onDuration, draw, notify]);

  useEffect(() => {
    if (!voice) {
      audio.current?.pause();
      return;
    }
    if (audio.current && voice) audio.current.currentTime = Math.min(current.current, voice.duration);
  }, [voice]);

  useEffect(() => {
    if (!playing || !duration) return;
    let last = performance.now();
    let frame: number;
    const tick = (now: number) => {
      const elapsed = Math.max(0, now - last) / 1000;
      const track = audio.current;
      const next = lesson.useSyncedTimings && track && !track.paused
        ? track.currentTime
        : current.current + elapsed;
      last = now;
      if (next >= duration) {
        draw(duration); setPlaying(false); return;
      }
      draw(next, false);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [draw, playing, duration, lesson.useSyncedTimings]);

  useEffect(() => {
    if (!expanded) return;
    const handle = (event: KeyboardEvent) => { if (event.key === 'Escape') setExpanded(false); };
    document.addEventListener('keydown', handle);
    return () => document.removeEventListener('keydown', handle);
  }, [expanded]);

  function toggle() {
    if (!duration || !ready) return;
    if (playing) {
      audio.current?.pause();
      setPlaying(false);
      return;
    }
    if (current.current >= duration - 0.01) draw(0);
    if (voice && current.current < voice.duration) {
      const track = audio.current;
      if (track) {
        track.currentTime = current.current;
        void track.play().catch(() => {
          setPlaying(false);
          notify('Could not play the voiceover in preview. Re-upload the audio and try again.', true);
        });
      }
    }
    setPlaying(true);
  }
  useImperativeHandle(ref, () => ({
    toggle, pause: () => { audio.current?.pause(); setPlaying(false); }, seek: draw, skip: (amount) => draw(current.current + amount),
    snapshot: (shortSide?: number) => new Promise<Blob>((resolve, reject) => {
      if (!canvas.current) return reject(new Error('Preview not ready yet.'));
      let target = canvas.current;
      if (compact || shortSide) {
        const dim = frameSize(lesson.ratio, shortSide ?? 720);
        target = document.createElement('canvas');
        const layer = document.createElement('canvas');
        target.width = layer.width = dim.width;
        target.height = layer.height = dim.height;
        const source = image.current?.url === sceneUrl(lesson) ? image.current.source : null;
        const hd = makeRenderer(target.getContext('2d')!, layer, source, lesson);
        hd.draw(current.current);
      }
      target.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not capture the frame.')), 'image/png');
    }),
    snapshotSlides: async (shortSide = 1080) => {
      const dim = frameSize(lesson.ratio, shortSide);
      const target = document.createElement('canvas');
      const layer = document.createElement('canvas');
      target.width = layer.width = dim.width;
      target.height = layer.height = dim.height;
      const source = image.current?.url === sceneUrl(lesson) ? image.current.source : null;
      const hd = makeRenderer(target.getContext('2d')!, layer, source, lesson);
      const times: number[] = [];
      for (let i = 0; i < hd.slideCount; i++) times.push(hd.timeForSlide(i));
      if (lesson.ctaEnabled && lesson.ctaKeyword?.trim() && hd.duration > 0) {
        times.push(Math.max(0, hd.duration - 0.5));
      }
      if (!times.length) times.push(current.current);
      const blobs: Blob[] = [];
      for (const t of times) {
        hd.draw(t);
        const blob = await new Promise<Blob>((resolve, reject) => {
          target.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not capture slide.'))), 'image/png');
        });
        blobs.push(blob);
      }
      return blobs;
    },
  }));

  return <section className={`card preview ${expanded ? 'expanded' : ''}`} aria-label="Live preview">
    <div className="preview-header">
      <h2><span className="status-dot" />Live preview</h2>
      <div className="preview-options">
        <IconButton label={safeZone ? 'Hide Reel safe zone' : 'Show Reel safe zone'} className={`safe-toggle ${safeZone ? 'active' : ''}`} aria-pressed={safeZone} onClick={() => setSafeZone(!safeZone)}><Scan size={18} /></IconButton>
        <Select label="Aspect ratio" options={RATIOS} value={lesson.ratio} className="ratio-select" select={(ratio) => update({ ratio })}
          display={(ratio, index) => `${ratio} ${RATIO_NAMES[index]}`}><AspectIcon size={17} /></Select>
        <IconButton label={expanded ? 'Exit full screen' : 'Full screen'} className="expand-button" onClick={() => setExpanded(!expanded)}>{expanded ? <Minimize size={19} /> : <Maximize size={19} />}</IconButton>
      </div>
    </div>
    <button type="button" data-ratio={lesson.ratio} className={`viewport ${!ready ? 'loading-preview' : ''}`} aria-label={playing ? 'Pause preview' : 'Play preview'} disabled={!duration || !ready} onClick={toggle}>
      <canvas aria-label="Animated lesson" ref={canvas} width={width} height={height} style={{ aspectRatio: `${width} / ${height}` }} />
      {safeZone && <div className="safe-zone-overlay" aria-hidden="true">
        <div className="safe-top">Top UI (Profile / Title)</div>
        <div className="safe-box"><span>Safe Zone</span></div>
        <div className="safe-right" title="Likes / Comments / Share" />
        <div className="safe-bottom">Bottom UI (Caption &amp; Audio)</div>
      </div>}
      {ready && !duration && <span className="preview-empty">Enter some text to preview your lesson</span>}
    </button>
    <audio ref={audio} hidden preload="auto" src={voice?.previewUrl} />
    {lesson.layoutMode === 'list' && slideCount > 1 && <div className="slide-strip" role="group" aria-label="List slides">
      {Array.from({ length: slideCount }, (_, i) => <button key={i} type="button" className="slide-pill" onClick={() => {
        if (engine.current) draw(engine.current.timeForSlide(i));
      }}>Slide {i + 1}</button>)}
    </div>}
    <div className="playback">
      <IconButton label={playing ? 'Pause' : 'Play'} className="play-button" disabled={!duration || !ready} onClick={toggle}>
        {playing ? <Pause size={19} fill="currentColor" strokeWidth={2.2} /> : <Play size={20} fill="currentColor" strokeWidth={1.7} />}
      </IconButton>
      <IconButton label="Restart" className="restart" disabled={!duration} onClick={() => draw(0)}><RotateCcw size={20} /></IconButton>
      <div className="timeline">
        <span>{timeLabel(time >= duration ? Math.ceil(duration) : time)}</span>
        <Range label="Playback position" min={0} max={duration} step={0.01} value={time} onChange={draw} className="scrubber" />
        <span>{timeLabel(Math.ceil(duration))}</span>
      </div>
      <IconButton label="Loop playback" className="repeat" aria-pressed={lesson.loop} onClick={() => update({ loop: !lesson.loop })}><Repeat size={20} /></IconButton>
      <Popover label="Playback speed" className="speed-picker" buttonClass="speed-button" trigger={<>{lesson.speed}× <ChevronDown size={15} /></>}>
        {(close) => <>{speeds.map((speed) => <button type="button" key={speed} className="menu-item" aria-pressed={lesson.speed === speed} onClick={() => { update({ speed }); close(); }}>
          {speed}× {lesson.speed === speed && <Check size={16} />}
        </button>)}</>}
      </Popover>
    </div>
  </section>;
}
