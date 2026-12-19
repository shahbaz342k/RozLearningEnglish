import { useEffect, useRef, useState } from 'react';
import { Check, Clapperboard, Download, FileText, FileVideo, Image as Picture, LoaderCircle } from 'lucide-react';
import { BRAND, frameSize, MAX_GIF, MAX_VIDEO, timeLabel } from '@/lib/studio';
import { openPrintablePdf, renderTopmateCover } from '@/lib/pdfExport';
import type { VoiceTrack } from '@/lib/voice';
import { Field, Modal, Select, Toggle, type Update } from './ui';
import type { Draft } from './library';
import type { Player } from './preview';
import { VoiceoverSync } from './voiceover-sync';

const formats = [
  { id: 'mp4', name: 'MP4 video', icon: FileVideo },
  { id: 'gif', name: 'Animated GIF', icon: Clapperboard },
  { id: 'png', name: 'PNG slides', icon: Picture },
  { id: 'pdf', name: 'A4 PDF', icon: FileText },
] as const;

export function ExportModal({ draft, duration, capture, captureSlides, close, voice, onVoiceChange, update, playhead, seek, playing, togglePlayback }: {
  draft: Draft;
  duration: number;
  capture: Player['snapshot'];
  captureSlides: Player['snapshotSlides'];
  close: () => void;
  voice: VoiceTrack | null;
  onVoiceChange: (track: VoiceTrack | null) => void;
  update: Update;
  playhead: number;
  seek: (seconds: number) => void;
  playing: boolean;
  togglePlayback: () => void;
}) {
  const [format, setFormat] = useState<(typeof formats)[number]['id']>('mp4');
  const [size, setSize] = useState<'270' | '360' | '720' | '1080'>('720');
  const [facebookCopy, setFacebookCopy] = useState(false);
  const [allSlides, setAllSlides] = useState(true);
  const [working, setWorking] = useState(false);
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  const url = useRef('');
  useEffect(() => () => {
    controller.current?.abort();
    if (url.current) URL.revokeObjectURL(url.current);
  }, []);
  const { lesson, name } = draft;
  const slug = name.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Lesson';
  const suffix = format === 'mp4' && facebookCopy ? '_Facebook' : '';
  const filename = `${slug}${suffix}.${format}`;
  const gif = format === 'gif';
  const still = format === 'png';
  const pdf = format === 'pdf';
  const dimensions = (short: string) => {
    const { width, height } = frameSize(lesson.ratio, Number(short));
    return `${width} × ${height}`;
  };
  const max = gif ? MAX_GIF : MAX_VIDEO;
  const tooLong = !still && !pdf && duration > max;

  function triggerDownload(blob: Blob, nameOverride: string) {
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = nameOverride;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return objectUrl;
  }

  async function downloadCover(ratio: '16:9' | '1:1') {
    setError('');
    try {
      const blob = await renderTopmateCover(name, ratio, lesson);
      const u = triggerDownload(blob, `${slug}_Topmate_${ratio === '16:9' ? '16x9' : '1x1'}.png`);
      setTimeout(() => URL.revokeObjectURL(u), 2000);
    } catch (err) {
      setError((err as Error).message || 'Could not generate cover.');
    }
  }

  async function download() {
    if (working || tooLong) return;
    if (pdf) {
      const ok = openPrintablePdf(name, lesson);
      if (!ok) setError('Pop-up blocked. Allow pop-ups to print or save A4 PDF.');
      return;
    }
    setWorking(true); setError('');
    const abort = new AbortController();
    controller.current = abort;
    try {
      if (still) {
        if (allSlides) {
          const blobs = await captureSlides(Number(size));
          if (abort.signal.aborted) return;
          blobs.forEach((b, idx) => {
            const label = String(idx + 1).padStart(2, '0');
            const u = triggerDownload(b, `${slug}_${label}_Slide.png`);
            if (idx === 0) url.current = u;
            else setTimeout(() => URL.revokeObjectURL(u), 4000);
          });
          setOutput(url.current);
        } else {
          const blob = await capture(Number(size));
          if (abort.signal.aborted) return;
          url.current = triggerDownload(blob, filename);
          setOutput(url.current);
        }
        return;
      }
      const settings = JSON.stringify({ format, lesson, size: Number(size) });
      const request: RequestInit = { method: 'POST', signal: abort.signal };
      if (!gif && voice) {
        const form = new FormData();
        form.append('settings', settings); form.append('voice', voice.pcm, 'voice.pcm');
        request.body = form;
      } else {
        request.headers = { 'Content-Type': 'application/json' };
        request.body = settings;
      }
      const res = await fetch('/api/export', request);
      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        throw new Error(payload?.error || 'Export failed. Try a shorter script or a smaller size.');
      }
      const blob = await res.blob();
      if (abort.signal.aborted) return;
      url.current = triggerDownload(blob, filename);
      setOutput(url.current);
    } catch (err) {
      if (!abort.signal.aborted) setError((err as Error).message || 'Could not save the download. Please try again.');
    } finally { setWorking(false); }
  }

  return <Modal title="Export lesson" icon={<Download />} close={close} className="export-modal">
    {output ? <div className="export-status"><span><Check size={31} /></span><h3>Your {format.toUpperCase()} is ready</h3>
      <p>{filename}</p>
      {format === 'mp4' && <p className="form-note">Tip: Trending audio Instagram app mein hi lagana hota hai.</p>}
      <div className="modal-actions"><a href={output} download={filename} className="btn secondary"><Download />Download again</a><button type="button" className="btn primary" onClick={close}>Done</button></div>
    </div> : working ? <div role="status" className="export-status"><span><LoaderCircle size={31} className="spin" /></span><h3>Rendering your {format.toUpperCase()}…</h3>
      <p>Keep this dialog open while we prepare the download.</p><button type="button" className="btn secondary" onClick={close}>Cancel export</button>
    </div> : <>
      <p className="intro">{name} · {lesson.ratio}{still || pdf ? '' : ` · ${timeLabel(Math.ceil(duration))}`}</p>
      <Field label="File format"><div className="option-row file-formats">{formats.map(({ id, name, icon: Icon }) => <button type="button" key={id} aria-pressed={format === id} onClick={() => { setSize(id === 'gif' ? '360' : id === 'png' ? '1080' : '720'); setFormat(id); setError(''); }}><Icon size={23} />{name}</button>)}</div></Field>
      {!pdf && <Field label="Resolution"><Select label="Resolution" options={gif ? ['270', '360'] as const : ['720', '1080'] as const} value={size} select={setSize}
        display={(short) => `${dimensions(short)} — ${short === '720' ? 'HD' : short === '1080' ? 'Full HD' : short === '360' ? 'Large' : 'Small'}`} /></Field>}
      {still && <>
        <div className="setting-line" style={{ marginTop: 14 }}>Export all slides + CTA <Toggle label="Export all slides" checked={allSlides} set={setAllSlides} /></div>
        <div className="setting-line" style={{ marginTop: 10 }}>Topmate cover
          <div className="along">
            <button type="button" className="btn secondary compact" onClick={() => void downloadCover('16:9')}>16:9 PNG</button>
            <button type="button" className="btn secondary compact" onClick={() => void downloadCover('1:1')}>1:1 PNG</button>
          </div>
        </div>
      </>}
      {(format === 'mp4' || format === 'gif') && <>
        {format === 'mp4' && <div className="setting-line" style={{ marginTop: 14 }}>Separate Facebook file name <Toggle label="Separate Facebook file name" checked={facebookCopy} set={setFacebookCopy} /></div>}
        <Field label="Voice-over (optional)">
          <VoiceoverSync lesson={lesson} update={update} voice={voice} onVoiceChange={onVoiceChange} playhead={playhead} seek={seek} playing={playing} togglePlayback={togglePlayback} />
        </Field>
      </>}
      <p className="form-note">{pdf ? 'Opens a clean A4 practice sheet with Roz brand cover, numbered table & CTA page — ready to Save as PDF.' : still ? `Save ${allSlides ? 'every slide + CTA' : 'current preview frame'} as ${dimensions(size)} PNG.` : gif ? 'A 12 fps animation. GIF is silent; when enabled, synced timings control the text.' : voice ? 'The recording is muxed into MP4. Synced timings and the voiceover remain in this session.' : 'Without a recording, the video is silent. Note: Trending audio Instagram app mein lagayein.'}</p>
      {tooLong && <p className="error-note">The {format.toUpperCase()} limit is {max} seconds. Increase the speed under Motion or shorten the text.</p>}
      {error && <p className="error-note" role="alert">{error}</p>}
      <div className="modal-actions"><button type="button" className="btn secondary" onClick={close}>Cancel</button><button type="button" className="btn primary" disabled={tooLong} onClick={download}><Download />{pdf ? 'Open A4 PDF' : `Download ${format.toUpperCase()}`}</button></div>
    </>}
  </Modal>;
}
