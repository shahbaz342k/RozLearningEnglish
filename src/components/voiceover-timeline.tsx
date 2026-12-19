'use client';

import { useRef, useState, type PointerEvent } from 'react';
import { Minus, Pause, Play, Plus, Scissors } from 'lucide-react';
import { adjustAlignmentTiming, type AlignmentResultLine, type TimelineDragMode } from '@/lib/alignment';
import { clamp, timeLabel } from '@/lib/studio';

type Props = {
  timings: AlignmentResultLine[];
  texts: Map<number, string>;
  duration: number;
  playhead: number;
  waveform: number[];
  playing: boolean;
  onSeek: (seconds: number) => void;
  onTogglePlay: () => void;
  onTimingChange: (index: number, start: number, end: number) => void;
  onSplit: (index: number, at: number) => void;
  onMerge: (index: number) => void;
};

type Drag = {
  index: number;
  mode: TimelineDragMode;
  originX: number;
  start: number;
  end: number;
  pointerId: number;
  moved: boolean;
};

const zoomLevels = [16, 24, 32, 48];

export function VoiceoverTimeline({ timings, texts, duration, playhead, waveform, playing, onSeek, onTogglePlay, onTimingChange, onSplit, onMerge }: Props) {
  const [zoomIndex, setZoomIndex] = useState(1);
  const [selected, setSelected] = useState(0);
  const [dragPreview, setDragPreview] = useState<{ index: number; start: number; end: number } | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const scrubbing = useRef(false);
  if (!duration) return null;

  const pixelsPerSecond = zoomLevels[zoomIndex];
  const width = Math.max(720, Math.ceil(duration * pixelsPerSecond));
  const interval = duration <= 30 ? 2 : 5;
  const tickCount = Math.floor(duration / interval);
  const selectedLine = timings[selected];
  const canSplit = selectedLine && playhead > selectedLine.start + 0.1 && playhead < selectedLine.end - 0.1;
  const canMerge = selected > 0 && timings[selected - 1]?.lineId === selectedLine?.lineId;

  function timeAt(clientX: number) {
    const bounds = track.current?.getBoundingClientRect();
    return bounds ? clamp((clientX - bounds.left) / bounds.width * duration, 0, duration) : 0;
  }

  function seekPointer(event: PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    scrubbing.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    onSeek(timeAt(event.clientX));
  }

  function movePointer(event: PointerEvent<HTMLDivElement>) {
    if (scrubbing.current) onSeek(timeAt(event.clientX));
  }

  function endScrub() {
    scrubbing.current = false;
  }

  function rangeFor(dragState: Drag, clientX: number) {
    const delta = (clientX - dragState.originX) / pixelsPerSecond;
    const previousEnd = timings[dragState.index - 1]?.end ?? 0;
    const nextStart = timings[dragState.index + 1]?.start ?? duration;
    return adjustAlignmentTiming(
      { start: dragState.start, end: dragState.end },
      dragState.mode,
      delta,
      previousEnd,
      nextStart,
      duration,
    );
  }

  function startClipDrag(index: number, event: PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    const original = timings[index];
    if (!original) return;
    const edge = (event.target as HTMLElement).closest<HTMLElement>('[data-edge]')?.dataset.edge;
    const mode: TimelineDragMode = edge === 'start' || edge === 'end' ? edge : 'move';
    drag.current = { index, mode, originX: event.clientX, start: original.start, end: original.end, pointerId: event.pointerId, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelected(index);
  }

  function moveClipPointer(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    if (Math.abs(event.clientX - active.originX) > 2) active.moved = true;
    if (!active.moved) return;
    const range = rangeFor(active, event.clientX);
    setDragPreview({ index: active.index, ...range });
  }

  function endClipDrag(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    if (active.moved) {
      const range = rangeFor(active, event.clientX);
      onTimingChange(active.index, range.start, range.end);
    } else {
      onSeek(active.start);
    }
    drag.current = null;
    setDragPreview(null);
  }

  function cancelClipDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    setDragPreview(null);
  }

  function nudgeClip(index: number, mode: TimelineDragMode, delta: number) {
    const line = timings[index];
    if (!line) return;
    const range = adjustAlignmentTiming(
      line,
      mode,
      delta,
      timings[index - 1]?.end ?? 0,
      timings[index + 1]?.start ?? duration,
      duration,
    );
    setSelected(index);
    onTimingChange(index, range.start, range.end);
  }

  function keyboardAdjust(index: number, event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const edge = (event.target as HTMLElement).closest<HTMLElement>('[data-edge]')?.dataset.edge;
    const mode: TimelineDragMode = edge === 'start' || edge === 'end' ? edge : 'move';
    const step = event.shiftKey ? 0.5 : 0.1;
    nudgeClip(index, mode, event.key === 'ArrowLeft' ? -step : step);
  }

  function activeAt(index: number, start: number, end: number) {
    const nextStart = timings[index + 1]?.start ?? end + 0.5;
    return playhead >= start && playhead < nextStart;
  }

  return <section className="sync-editor" aria-label="Voiceover timing editor">
    <div className="sync-editor-toolbar">
      <strong>Timeline</strong>
      <button type="button" className="sync-transport" aria-label={playing ? 'Pause preview' : 'Play preview'} onClick={onTogglePlay}>
        {playing ? <Pause size={14} /> : <Play size={14} />}
      </button>
      <span className="sync-playhead-time">{timeLabel(Math.floor(Math.min(playhead, duration)))} / {timeLabel(Math.ceil(duration))}</span>
      <button type="button" className="sync-action" disabled={!canSplit} onClick={() => canSplit && onSplit(selected, playhead)}><Scissors size={13} />Split</button>
      <button type="button" className="sync-action" disabled={!canMerge} onClick={() => canMerge && onMerge(selected)}>Merge prev</button>
      <div className="sync-zoom" role="group" aria-label="Timeline zoom">
        <button type="button" aria-label="Zoom out" disabled={zoomIndex === 0} onClick={() => setZoomIndex((value) => Math.max(0, value - 1))}><Minus size={14} /></button>
        <button type="button" aria-label="Zoom in" disabled={zoomIndex === zoomLevels.length - 1} onClick={() => setZoomIndex((value) => Math.min(zoomLevels.length - 1, value + 1))}><Plus size={14} /></button>
      </div>
    </div>
    <div className="sync-editor-content">
      <div className="sync-track-names" aria-hidden="true">
        <span>Audio</span>
        <span>Text</span>
      </div>
      <div className="sync-timeline-scroll">
        <div
          ref={track}
          className="sync-track"
          style={{ width }}
          onPointerDown={seekPointer}
          onPointerMove={movePointer}
          onPointerUp={endScrub}
          onPointerCancel={endScrub}
        >
          <div className="sync-ruler" aria-hidden="true">
            {Array.from({ length: tickCount + 1 }, (_, index) => {
              const seconds = index * interval;
              return <span key={seconds} className="sync-tick" style={{ left: `${seconds / duration * 100}%` }}>{timeLabel(seconds)}</span>;
            })}
          </div>
          <div className="sync-audio-lane" aria-label="Voiceover waveform">
            {waveform.map((peak, index) => <span key={index} style={{
              left: `${index / waveform.length * 100}%`,
              height: `${Math.max(3, peak * 34)}px`,
            }} />)}
          </div>
          <div className="sync-text-lane" style={{ backgroundSize: `${pixelsPerSecond}px 100%` }}>
            {timings.map((line, index) => {
              const start = dragPreview?.index === index ? dragPreview.start : line.start;
              const end = dragPreview?.index === index ? dragPreview.end : line.end;
              return <div
                key={line.clipId ?? `${line.lineId}-${line.start}`}
                role="group"
                tabIndex={0}
                aria-label={`Line ${line.lineId + 1}: ${texts.get(line.lineId) ?? 'Script line'}. Drag to adjust timing; use arrow keys for fine adjustment.`}
                className={`sync-clip ${line.needsCheck ? 'needs-check' : ''} ${selected === index || activeAt(index, start, end) ? 'active' : ''}`}
                style={{ left: `${start / duration * 100}%`, width: `${Math.max(0.4, (end - start) / duration * 100)}%` }}
                onPointerDown={(event) => startClipDrag(index, event)}
                onPointerMove={moveClipPointer}
                onPointerUp={endClipDrag}
                onPointerCancel={cancelClipDrag}
                onKeyDown={(event) => keyboardAdjust(index, event)}
                onDoubleClick={() => onSeek(start)}
                title={`${line.lineId + 1}. ${texts.get(line.lineId) ?? 'Script line'} · ${line.start.toFixed(1)}–${line.end.toFixed(1)}s`}
              >
                <button type="button" className="sync-clip-handle start" data-edge="start" aria-label={`Adjust line ${line.lineId + 1} start`} />
                <span className="sync-clip-label">{line.lineId + 1}. {texts.get(line.lineId) ?? 'Script line'}</span>
                <button type="button" className="sync-clip-handle end" data-edge="end" aria-label={`Adjust line ${line.lineId + 1} end`} />
              </div>;
            })}
          </div>
          <div className="sync-playhead" style={{ left: `${clamp(playhead, 0, duration) / duration * 100}%` }} aria-hidden="true"><span /></div>
        </div>
      </div>
    </div>
    <p className="sync-editor-hint">Drag a clip to move it, drag either edge to trim, or click the timeline to seek the preview. Use arrow keys for 0.1s nudges.</p>
    {selected >= 0 && timings[selected]?.needsCheck && <p className="sync-editor-warning">Selected line needs a timing check.</p>}
  </section>;
}
