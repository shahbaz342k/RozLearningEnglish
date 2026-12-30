'use client';

import { useEffect, useRef, useState } from 'react';
import { AudioLines, LoaderCircle, Mic, RefreshCw, Sparkles, Square, Trash2 } from 'lucide-react';
import { alignmentAudioError, areTimingsValid, mergeAlignmentClipWithPrevious, normalizeAlignment, scriptLines, splitAlignmentClip } from '@/lib/alignment';
import { MAX_ALIGNMENT_AUDIO, MAX_VIDEO, timeLabel, type Lesson } from '@/lib/studio';
import { prepareVoice, type VoiceTrack } from '@/lib/voice';
import { Toggle, type Update } from './ui';
import { VoiceoverTimeline } from './voiceover-timeline';

export function VoiceoverSync({ lesson, update, voice, onVoiceChange, playhead, seek, playing, togglePlayback }: {
  lesson: Lesson;
  update: Update;
  voice: VoiceTrack | null;
  onVoiceChange: (track: VoiceTrack | null) => void;
  playhead: number;
  seek: (seconds: number) => void;
  playing: boolean;
  togglePlayback: () => void;
}) {
  const [recording, setRecording] = useState(false);
  const [decoding, setDecoding] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState('');
  const [messageError, setMessageError] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const mediaRec = useRef<MediaRecorder | null>(null);
  const request = useRef<AbortController | null>(null);
  const lines = scriptLines(lesson.text);
  const timings = lesson.syncedLines ?? [];

  useEffect(() => () => {
    request.current?.abort();
    mediaRec.current?.stream.getTracks().forEach((track) => track.stop());
  }, []);

  function report(text: string, error = false) {
    setMessage(text);
    setMessageError(error);
  }

  async function addRecording(file: File) {
    setDecoding(true);
    report('');
    try {
      const track = await prepareVoice(file);
      onVoiceChange(track);
      update({ syncedLines: [], syncedAudioDuration: 0, useSyncedTimings: false });
    } catch (error) {
      report((error as Error).message || 'Could not read the voiceover.', true);
    } finally {
      setDecoding(false);
    }
  }

  async function toggleVoiceEnhancement() {
    if (!voice || decoding || syncing) return;
    setDecoding(true);
    report('');
    try {
      onVoiceChange(await prepareVoice(voice.file, { enhance: !voice.enhanced }));
    } catch (error) {
      report((error as Error).message || 'Could not enhance the voiceover.', true);
    } finally {
      setDecoding(false);
    }
  }

  function toggleRecording() {
    if (recording && mediaRec.current) {
      mediaRec.current.stop();
      setRecording(false);
      return;
    }
    report('');
    void navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true } })
      .then((stream) => {
        const chunks: Blob[] = [];
        const recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
        recorder.onstop = () => {
          stream.getTracks().forEach((track) => track.stop());
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          void addRecording(new File([blob], 'mic-voiceover.webm', { type: blob.type }));
        };
        mediaRec.current = recorder;
        recorder.start();
        setRecording(true);
      })
      .catch(() => report('Microphone access denied or unavailable.', true));
  }

  function removeVoice() {
    request.current?.abort();
    onVoiceChange(null);
    update({ useSyncedTimings: false });
    report('');
  }

  async function sync() {
    if (!voice || syncing) return;
    const durationError = alignmentAudioError(voice.duration);
    if (durationError) { report(durationError, true); return; }
    if (lines.length > 100) { report('Auto-sync supports up to 100 non-empty script lines.', true); return; }
    if (!lines.length) { report('Add script lines before syncing the voiceover.', true); return; }

    const controller = new AbortController();
    request.current = controller;
    setSyncing(true);
    report('Sending audio and script to Gemini…');
    try {
      const form = new FormData();
      form.append('audio', voice.file);
      form.append('audioDuration', String(voice.duration));
      form.append('lines', JSON.stringify(lines.map(({ id, text }) => ({ id, text }))));
      const response = await fetch('/api/align', { method: 'POST', body: form, signal: controller.signal });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || 'Could not sync this voiceover.');
      const aligned = normalizeAlignment(lines, payload, voice.duration);
      if (!aligned.length || !areTimingsValid(aligned, voice.duration)) {
        throw new Error('Gemini returned unusable timings. Try again or adjust them manually.');
      }
      update({
        syncedLines: aligned,
        syncedAudioDuration: Math.min(voice.duration, MAX_VIDEO),
        useSyncedTimings: true,
      });
      const needsCheck = aligned.filter((line) => line.needsCheck).length;
      report(`Synced ${aligned.length - needsCheck} lines. ${needsCheck} ${needsCheck === 1 ? 'needs' : 'need'} a check.`);
    } catch (error) {
      if (!controller.signal.aborted) report((error as Error).message || 'Could not sync this voiceover.', true);
    } finally {
      if (!controller.signal.aborted) setSyncing(false);
    }
  }

  function applyTiming(index: number, start: number, end: number) {
    const next = timings.map((line, i) => i === index ? { ...line, start, end, needsCheck: false } : line);
    if (!areTimingsValid(next, lesson.syncedAudioDuration)) {
      report('Times must increase, not overlap, and stay within the audio duration.', true);
      return;
    }
    update({ syncedLines: next }, { group: 'timing' });
    report('');
  }

  function changeTime(index: number, field: 'start' | 'end', value: string) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    const line = timings[index];
    if (!line) return;
    applyTiming(index, field === 'start' ? parsed : line.start, field === 'end' ? parsed : line.end);
  }

  const textByLineId = new Map(lines.map((line) => [line.lineId, line.text]));

  function splitClip(index: number, at: number) {
    const split = splitAlignmentClip(timings, index, at);
    if (!split) return;
    update({ syncedLines: split }, { group: 'timing' });
    report('');
  }

  function mergeClip(index: number) {
    const merged = mergeAlignmentClipWithPrevious(timings, index);
    if (!merged) return;
    update({ syncedLines: merged }, { group: 'timing' });
    report('');
  }

  function changeCaption(index: number, captionText: string) {
    const next = timings.map((line, i) => i === index ? { ...line, captionText } : line);
    update({ syncedLines: next }, { group: 'timing' });
  }

  return <div className="voice-sync">
    <div className="voice-sync-controls">
      {voice ? <>
        <div className="voice-track">
          <audio controls preload="metadata" src={voice.previewUrl} />
          <div className="voice-track-info">
            <strong title={voice.name}>{voice.name}</strong>
            <small>{timeLabel(Math.ceil(voice.duration))} · {voice.duration > MAX_VIDEO ? 'Audio will be trimmed for export' : 'Voiceover ready'}</small>
          </div>
          <button type="button" className="icon-button trash" aria-label="Remove recording" onClick={removeVoice}><Trash2 size={17} /></button>
        </div>
        <button type="button" className="btn secondary compact" disabled={decoding || syncing} onClick={() => void toggleVoiceEnhancement()}>
          {decoding ? <><LoaderCircle size={15} className="spin" />Processing…</> : <><Sparkles size={15} />{voice.enhanced ? 'Voice enhance: on · Restore original' : 'Enhance voice for preview and export'}</>}
        </button>
        <p className="form-note">Cuts low-frequency rumble and evens out voice levels. Your saved project keeps the original upload.</p>
      </> : <div className="along" style={{ gap: 8 }}>
        <button type="button" className="add-voice" style={{ flex: 1 }} disabled={decoding || recording} onClick={() => fileInput.current?.click()}>
          {decoding ? <><LoaderCircle size={17} className="spin" />Reading audio…</> : <><AudioLines size={18} />Upload audio <small>MP3/WAV/M4A/WebM</small></>}
        </button>
        <button type="button" className={`btn ${recording ? 'danger' : 'secondary'}`} style={{ height: 46 }} disabled={decoding} onClick={toggleRecording}>
          {recording ? <><Square size={15} fill="currentColor" /> Stop</> : <><Mic size={16} /> Record</>}
        </button>
      </div>}
      <input hidden ref={fileInput} aria-label="Voiceover recording" type="file"
        accept=".mp3,.wav,.m4a,.webm,audio/mpeg,audio/wav,audio/mp4,audio/webm"
        onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) void addRecording(file); event.currentTarget.value = ''; }} />
      {voice && <button type="button" className="btn secondary compact" disabled={syncing || decoding} onClick={() => void sync()}>
        {syncing ? <><LoaderCircle className="spin" size={16} />Syncing…</> : timings.length ? <><RefreshCw size={15} />Re-sync</> : <><AudioLines size={16} />Auto-sync text with voiceover</>}
      </button>}
      {timings.length > 0 && <div className="setting-line">
        Use synced timings <Toggle label="Use synced timings" checked={lesson.useSyncedTimings} set={(useSyncedTimings) => update({ useSyncedTimings })} />
      </div>}
      {timings.length > 0 && <div className="setting-line">
        Captions <Toggle label="Show captions in video" checked={lesson.captionsEnabled} set={(captionsEnabled) => update({ captionsEnabled })} />
      </div>}
      {timings.length > 0 && <p className="form-note">Synced mode follows the voiceover timeline; scroll speed, repeat pause, and pause-on-line settings are ignored.</p>}
      {voice && voice.duration > MAX_ALIGNMENT_AUDIO && <p className="form-note">{alignmentAudioError(voice.duration)}</p>}
      {message && <p className={messageError ? 'error-note' : 'form-note'} role={messageError ? 'alert' : 'status'}>{message}</p>}
      {timings.length > 0 && <>
        <VoiceoverTimeline
          timings={timings}
          texts={textByLineId}
          duration={lesson.syncedAudioDuration}
          playhead={playhead}
          waveform={voice?.waveform ?? []}
          playing={playing}
          onSeek={seek}
          onTogglePlay={togglePlayback}
          onTimingChange={applyTiming}
          onSplit={splitClip}
          onMerge={mergeClip}
        />
        <details className="sync-precise-controls">
          <summary>Precise timing controls</summary>
          <div className="sync-timeline" aria-label="Synced line timings">
            {timings.map((line, index) => <div key={line.clipId ?? `${line.lineId}-${line.start}`} className={`sync-timing ${line.needsCheck ? 'needs-check' : ''}`}>
              <span className="sync-line-text">{line.lineId + 1}. {textByLineId.get(line.lineId) || 'Script line'}</span>
              <label>Start
                <input aria-label={`Line ${line.lineId + 1} start time`} type="number" min="0" max={lesson.syncedAudioDuration} step="0.1" value={line.start.toFixed(1)}
                  onChange={(event) => changeTime(index, 'start', event.currentTarget.value)} />
              </label>
              <label>End
                <input aria-label={`Line ${line.lineId + 1} end time`} type="number" min="0" max={lesson.syncedAudioDuration} step="0.1" value={line.end.toFixed(1)}
                  onChange={(event) => changeTime(index, 'end', event.currentTarget.value)} />
              </label>
              {line.needsCheck && <strong>Needs check</strong>}
              {lesson.captionsEnabled && <label className="sync-caption">Caption
                <input aria-label={`Line ${line.lineId + 1} caption`} type="text" maxLength={500}
                  value={line.captionText || textByLineId.get(line.lineId) || ''}
                  onChange={(event) => changeCaption(index, event.currentTarget.value)} />
              </label>}
            </div>)}
          </div>
        </details>
      </>}
    </div>
  </div>;
}
