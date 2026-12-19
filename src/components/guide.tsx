import { BookOpen, Download, Palette, Play, Type } from 'lucide-react';
import { Modal } from './ui';

export function Guide({ close }: { close: () => void }) {
  return <Modal title="Studio guide" icon={<BookOpen />} close={close} className="guide-modal">
    <div className="guide-list">
      <section><Type /><div><h3>Start with a script</h3><p>Write one phrase per line, choose a template, or ask Gemini for a lesson. Use the speaker icon to practice with your device’s English voice.</p></div></section>
      <section><Palette /><div><h3>Make it yours</h3><p>Change the font under Text. In Style, choose a scene, upload an image, or customize highlighting. Open channel settings from your avatar to edit the watermark.</p></div></section>
      <section><Play /><div><h3>Practice the timing</h3><p>Set the direction, spacing and pace in Motion. Drag the timeline to practice a phrase. Change 16:9 to 9:16 for short vertical videos.</p></div></section>
            <section><Download /><div><h3>Save or export</h3><p>Save editable projects for this browser. Export an MP4 with an optional voice recording, an animated GIF, or a still PNG of the current frame.</p></div></section>
    </div>
    <div className="shortcuts"><span>Play / pause <kbd>Space</kbd></span><span>Seek <kbd>←</kbd><kbd>→</kbd></span><span>Save <kbd>Ctrl / ⌘ S</kbd></span></div>
    <div className="modal-actions"><button type="button" className="btn primary" onClick={close}>Got it</button></div>
  </Modal>;
}
