import { useEffect, useRef, useState } from 'react';
import {
  AlignCenter, AlignLeft, AlignRight, AlertTriangle, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Bold, Check, ChevronDown, Copy,
  FileSpreadsheet, Italic, Mic, Minus, Palette, Plus, RotateCcw, Square, Trash2, Type, Underline, Upload, Volume2, Wind,
} from 'lucide-react';
import { analyzeScriptQuality } from '@/lib/importer';
import { BRAND_COLORS, clamp, CTA_KEYWORDS, DEFAULT_LESSON, DIRECTIONS, FONTS, hasDevanagari, hasPairs, hasSpeakers, HINDI_FONTS, isVertical, SCENES, SCENE_NAMES, SCRIPT_LIMIT, type Lesson } from '@/lib/studio';
import type { VoiceTrack } from '@/lib/voice';
import { Field, GeminiMark, IconButton, Popover, Range, Select, Toggle, type Notify, type Update } from './ui';
import { VoiceoverSync } from './voiceover-sync';

type Controls = { lesson: Lesson; update: Update; notify: Notify };
const tabs = [
  { name: 'Text', Icon: Type }, { name: 'Style', Icon: Palette }, { name: 'Motion', Icon: Wind },
];

export function Editor({ lesson, update, notify, write, importData, voice, onVoiceChange, playhead, seek, playing: voicePreviewIsPlaying, togglePlayback: toggleVoicePreview }: Controls & {
  write: () => void; importData: () => void; voice: VoiceTrack | null; onVoiceChange: (track: VoiceTrack | null) => void;
  playhead: number; seek: (seconds: number) => void; playing: boolean; togglePlayback: () => void;
}) {
  const [tab, setTab] = useState('Text');
  return <section className="card editor" aria-label="Lesson editor">
    <div className="tabs" role="tablist" aria-label="Editor controls">
      {tabs.map(({ name, Icon }, i) => <button key={name} type="button" role="tab" id={`tab-${name}`} aria-controls="tools" aria-selected={tab === name}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            const t = tabs[(i + (e.key === 'ArrowLeft' ? 2 : 1)) % tabs.length].name;
            setTab(t); document.getElementById('tab-' + t)?.focus();
          }
        }} onClick={() => setTab(name)}><Icon size={20} />{name}</button>)}
    </div>
    <div id="tools" className="tools" role="tabpanel" aria-labelledby={`tab-${tab}`}>
      {tab === 'Text' && <TextControls lesson={lesson} update={update} notify={notify} write={write} importData={importData} voice={voice} onVoiceChange={onVoiceChange} playhead={playhead} seek={seek} playing={voicePreviewIsPlaying} togglePlayback={toggleVoicePreview} />}
      {tab === 'Style' && <StyleControls lesson={lesson} update={update} notify={notify} />}
      {tab === 'Motion' && <MotionControls lesson={lesson} update={update} />}
    </div>
  </section>;
}

function TextControls({ lesson, update, notify, write, importData, voice, onVoiceChange, playhead, seek, playing, togglePlayback }: Controls & {
  write: () => void; importData: () => void; voice: VoiceTrack | null; onVoiceChange: (track: VoiceTrack | null) => void;
  playhead: number; seek: (seconds: number) => void; playing: boolean; togglePlayback: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [speaking, setSpeaking] = useState(false);
  const [editingSize, setEditingSize] = useState<string | null>(null);
  const [editingHindiSize, setEditingHindiSize] = useState<string | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [enVoiceUri, setEnVoiceUri] = useState('');
  const [hiVoiceUri, setHiVoiceUri] = useState('');
  const [linePauseMs, setLinePauseMs] = useState(1000);
  const readingToken = useRef(0);
  const showHindi = hasDevanagari(lesson.text) || hasPairs(lesson.text);
  const showSpeakers = hasSpeakers(lesson.text);
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      const enDefault = list.find((v) => v.lang === 'en-IN') || list.find((v) => v.lang.startsWith('en'));
      const hiDefault = list.find((v) => v.lang.startsWith('hi'));
      if (enDefault) setEnVoiceUri((prev) => prev || enDefault.voiceURI);
      if (hiDefault) setHiVoiceUri((prev) => prev || hiDefault.voiceURI);
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.cancel();
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, []);

  async function copy() {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(lesson.text);
      else {
        ref.current?.select();
        if (!document.execCommand('copy')) throw new Error();
      }
      notify('Script copied to clipboard');
    } catch {
      ref.current?.select(); notify('Your script is selected. Use the Copy shortcut.', true);
    }
  }
  async function copyVoiceoverScript() {
    const lines = lesson.text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const formatted = lines.map((line, i) => {
      const pipe = line.indexOf('|');
      if (pipe > 0 && pipe < line.length - 1) {
        const left = line.slice(0, pipe).trim();
        const right = line.slice(pipe + 1).trim();
        return `${i + 1}. [Hindi bolo]: ${left}\n   [Pause ${(linePauseMs / 1000).toFixed(1)}s — Viewer repeats]\n   [English bolo]: ${right}`;
      }
      return `${i + 1}. [Speak]: ${line}\n   [Pause ${(linePauseMs / 1000).toFixed(1)}s]`;
    }).join('\n\n');
    try {
      await navigator.clipboard.writeText(formatted);
      notify('Voiceover script copied');
    } catch {
      notify('Could not copy voiceover script.', true);
    }
  }
  function read() {
    if (speaking) { readingToken.current++; window.speechSynthesis.cancel(); setSpeaking(false); return; }
    if (!('speechSynthesis' in window)) { notify('Read aloud requires a browser with speech support.', true); return; }
    const token = ++readingToken.current;
    const segments: { text: string; lang: 'hi' | 'en' }[] = [];
    for (const raw of lesson.text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      const pipe = line.indexOf('|');
      if (pipe > 0 && pipe < line.length - 1) {
        const left = line.slice(0, pipe).trim();
        const right = line.slice(pipe + 1).trim();
        if (left) segments.push({ text: left, lang: hasDevanagari(left) ? 'hi' : 'en' });
        if (right) segments.push({ text: right, lang: hasDevanagari(right) ? 'hi' : 'en' });
      } else {
        segments.push({ text: line, lang: hasDevanagari(line) ? 'hi' : 'en' });
      }
    }
    if (!segments.length) return;
    setSpeaking(true);
    let idx = 0;
    const speakNext = () => {
      if (token !== readingToken.current || idx >= segments.length) {
        setSpeaking(false);
        return;
      }
      const seg = segments[idx++];
      const speech = new SpeechSynthesisUtterance(seg.text);
      const chosen = voices.find((v) => v.voiceURI === (seg.lang === 'hi' ? hiVoiceUri : enVoiceUri));
      if (chosen) speech.voice = chosen;
      speech.lang = chosen?.lang || (seg.lang === 'hi' ? 'hi-IN' : 'en-IN');
      speech.rate = 0.88;
      speech.onend = () => {
        if (token !== readingToken.current) return;
        setTimeout(speakNext, linePauseMs);
      };
      speech.onerror = (error) => {
        setSpeaking(false);
        if (error.error !== 'canceled' && error.error !== 'interrupted') notify('No speech voice available on this device.', true);
      };
      window.speechSynthesis.speak(speech);
    };
    speakNext();
  }
  function sizeChange(value: number) { update({ size: clamp(Math.round(value), 18, 96) }, { group: 'size' }); }
  function hindiSizeChange(value: number) { update({ hindiSize: clamp(Math.round(value), 18, 96) }, { group: 'hindiSize' }); }
  function addCorrectionExample() {
    const example = '❌ Wrong: I am agree\n✅ Correct: I agree';
    const text = `${lesson.text.trimEnd()}${lesson.text.trim() ? '\n' : ''}${example}`;
    update({ text }, { group: 'typing' });
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(text.length, text.length);
    });
  }

  const qualityWarnings = analyzeScriptQuality(lesson.text);

  return <div className="text-tools tool-page">
    <div className="tool-heading">
      <label className="subhead" htmlFor="lesson-text">Your text</label>
      <div className="along" style={{ gap: 6 }}>
        <button type="button" className="btn secondary compact" style={{ height: 34, padding: '0 10px' }} onClick={importData}><FileSpreadsheet size={15} />Import</button>
        <button type="button" className="gemini-button" onClick={write}><GeminiMark />Generate with AI</button>
      </div>
    </div>
    <div className="writing-box">
      <textarea ref={ref} id="lesson-text" placeholder="Type one phrase per line, or Hindi | English pairs (e.g. नमस्ते | Hello)…" spellCheck="true" value={lesson.text} maxLength={SCRIPT_LIMIT}
        onChange={(event) => {
          const area = event.currentTarget;
          const line = area.value.slice(0, area.selectionStart).split('\n').length - 1;
          const isPaste = Math.abs(area.value.length - lesson.text.length) > 4;
          if (speaking) read();
          update({ text: area.value }, { group: 'typing', line: isPaste ? undefined : line });
        }} />
      <div className="writing-bar">
        <span>{lesson.text.length.toLocaleString('en-US')} / 2,000</span>
        <div>
          <Popover label="TTS Voice & Script" buttonClass="icon-button" className="color-popover" trigger={<Mic size={17} />}>
            {() => <>
              <strong>TTS &amp; Voiceover</strong>
              <label className="field" style={{ marginTop: 10 }}><span className="field-name">English voice</span>
                <select className="text-input" style={{ height: 34 }} value={enVoiceUri} onChange={(e) => setEnVoiceUri(e.target.value)}>
                  {voices.filter((v) => v.lang.startsWith('en')).map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
                </select>
              </label>
              <label className="field" style={{ marginTop: 10 }}><span className="field-name">Hindi voice</span>
                <select className="text-input" style={{ height: 34 }} value={hiVoiceUri} onChange={(e) => setHiVoiceUri(e.target.value)}>
                  {voices.filter((v) => v.lang.startsWith('hi')).map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
                </select>
              </label>
              <label className="field" style={{ marginTop: 10 }}><span className="field-name">Pause between lines</span>
                <select className="text-input" style={{ height: 34 }} value={linePauseMs} onChange={(e) => setLinePauseMs(Number(e.target.value))}>
                  <option value={500}>0.5s</option>
                  <option value={1000}>1.0s</option>
                  <option value={1500}>1.5s</option>
                  <option value={2000}>2.0s</option>
                </select>
              </label>
              <button type="button" className="btn secondary compact" style={{ width: '100%', marginTop: 12 }} onClick={() => void copyVoiceoverScript()}>Copy VO Script</button>
            </>}
          </Popover>
          <IconButton label={speaking ? 'Stop reading' : 'Read aloud'} disabled={!lesson.text.trim()} className={speaking ? 'listening' : ''} onClick={read}>{speaking ? <Square size={16} fill="currentColor" /> : <Volume2 size={18} />}</IconButton>
          <IconButton label="Copy text" disabled={!lesson.text} onClick={copy}><Copy size={17} /></IconButton>
          <IconButton label="Clear text" className="trash" disabled={!lesson.text} onClick={() => { if (speaking) read(); update({ text: '' }); ref.current?.focus(); }}><Trash2 size={17} /></IconButton>
        </div>
      </div>
    </div>
    <div className="correction-script-hint">
      <span>Mark teaching lines as <code>❌ Wrong:</code> or <code>✅ Correct:</code>; auto-sync matches only the spoken sentence.</span>
      <button type="button" className="link-button" onClick={addCorrectionExample}>Add example pair</button>
    </div>
    <Field label="Voiceover sync">
      <VoiceoverSync lesson={lesson} update={update} voice={voice} onVoiceChange={onVoiceChange} playhead={playhead} seek={seek} playing={playing} togglePlayback={togglePlayback} />
    </Field>
    <div className="font-row">
      <Field label="Font family">
        <Select label="Font family" className="font-select" value={lesson.font} options={FONTS} select={(font) => update({ font })} />
      </Field>
      <Field label="Font size">
        <div className="stepper">
          <IconButton label="Decrease font size" disabled={lesson.size <= 18} onClick={() => sizeChange(lesson.size - 1)}><Minus size={17} /></IconButton>
          <input type="number" inputMode="numeric" aria-label="Font size" value={editingSize ?? lesson.size} min="18" max="96" onChange={(e) => {
            setEditingSize(e.target.value);
            if (+e.target.value >= 18 && +e.target.value <= 96) sizeChange(+e.target.value);
          }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          onBlur={() => { if (editingSize && Number.isFinite(+editingSize)) sizeChange(+editingSize); setEditingSize(null); }} />
          <IconButton label="Increase font size" disabled={lesson.size >= 96} onClick={() => sizeChange(lesson.size + 1)}><Plus size={17} /></IconButton>
        </div>
      </Field>
    </div>
    {showHindi && <div className="font-row">
      <Field label="Hindi font">
        <Select label="Hindi font" className="font-select" value={lesson.hindiFont} options={HINDI_FONTS} select={(hindiFont) => update({ hindiFont })} />
      </Field>
      <Field label="Hindi size">
        <div className="stepper">
          <IconButton label="Decrease Hindi size" disabled={lesson.hindiSize <= 18} onClick={() => hindiSizeChange(lesson.hindiSize - 1)}><Minus size={17} /></IconButton>
          <input type="number" inputMode="numeric" aria-label="Hindi size" value={editingHindiSize ?? lesson.hindiSize} min="18" max="96" onChange={(e) => {
            setEditingHindiSize(e.target.value);
            if (+e.target.value >= 18 && +e.target.value <= 96) hindiSizeChange(+e.target.value);
          }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          onBlur={() => { if (editingHindiSize && Number.isFinite(+editingHindiSize)) hindiSizeChange(+editingHindiSize); setEditingHindiSize(null); }} />
          <IconButton label="Increase Hindi size" disabled={lesson.hindiSize >= 96} onClick={() => hindiSizeChange(lesson.hindiSize + 1)}><Plus size={17} /></IconButton>
        </div>
      </Field>
    </div>}
    {showSpeakers && <div className="setting-line" style={{ marginTop: 14 }}>
      A:B conversation bubbles <Toggle label="A:B conversation bubbles" checked={lesson.conversationMode} set={(conversationMode) => update({ conversationMode })} />
    </div>}
    {qualityWarnings.length > 0 && <div className="compliance-item warning" style={{ marginTop: 10 }} title={qualityWarnings.map((w) => w.message).join('\n')}>
      <AlertTriangle size={15} />
      <span>{qualityWarnings[0].message}{qualityWarnings.length > 1 ? ` (+${qualityWarnings.length - 1} more)` : ''}</span>
    </div>}
    <div className="format-row">
      <div className="segmented" role="group" aria-label="Text emphasis">
        {([{ key: 'bold', Icon: Bold }, { key: 'italic', Icon: Italic }, { key: 'underline', Icon: Underline }] as const).map(({ key, Icon }) =>
          <IconButton key={key} label={key[0].toUpperCase() + key.slice(1)} aria-pressed={lesson[key]} onClick={() => update({ [key]: !lesson[key] })}>
            <Icon size={19} strokeWidth={key === 'bold' ? 2.7 : 2.1} />
          </IconButton>)}
      </div>
      <div className="segmented" role="group" aria-label="Text alignment">
        {([{ a: 'left', Icon: AlignLeft }, { a: 'center', Icon: AlignCenter }, { a: 'right', Icon: AlignRight }] as const).map(({ a, Icon }) =>
          <IconButton key={a} label={`Align ${a}`} aria-pressed={lesson.align === a} onClick={() => update({ align: a })}><Icon size={19} strokeWidth={2.1} /></IconButton>)}
      </div>
      <Popover label="Text color" buttonClass="color-button" className="color-popover" trigger={<><span className="color-letter">A<span style={lesson.color === '#ffffff' ? undefined : { background: lesson.color }} /></span><ChevronDown size={15} /></>}>
        {(close) => <>
          <strong>Text color</strong>
          <div className="palette-grid">{BRAND_COLORS.map((color) =>
            <button type="button" key={color} aria-label={color} aria-pressed={lesson.color === color} style={{ backgroundColor: color }} onClick={() => { update({ color }); close(); }}>{color === lesson.color && <Check size={15} />}</button>)}</div>
          <ColorChip label="Custom text color" color={lesson.color} set={(color) => update({ color }, { group: 'color' })} />
        </>}
      </Popover>
    </div>
  </div>;
}

function ColorChip({ label, color, set }: { label: string; color: string; set: (value: string) => void }) {
  return <label className="color-chip"><span style={{ background: color }} />{color.toUpperCase()}<input type="color" aria-label={label} value={color} onChange={(event) => set(event.target.value)} /></label>;
}

async function shrinkImage(file: File) {
  if (file.size > 16_000_000) throw new Error('Please choose an image under 16 MB.');
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.9, 0.78, 0.62, 0.48]) {
    const jpeg = canvas.toDataURL('image/jpeg', quality);
    if (jpeg.length < 1_900_000) return jpeg;
  }
  throw new Error('This image is too large. Try a smaller image.');
}

function StyleControls({ lesson, update, notify }: Controls) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [customKeywords, setCustomKeywords] = useState<string[]>([]);
  const [newKeyword, setNewKeyword] = useState('');
  const [addingKw, setAddingKw] = useState(false);
  const solid = lesson.scene === 'solid';
  const allKeywords = Array.from(new Set([...CTA_KEYWORDS, ...customKeywords, ...(lesson.ctaKeyword ? [lesson.ctaKeyword] : [])]));
  function applyBrandKit() {
    update({
      scene: 'solid',
      background: '#3e8682',
      color: '#fbf7f0',
      accent: '#ffd9a8',
      font: 'Montserrat',
      hindiFont: 'Noto Sans Devanagari',
    });
    notify('Roz Brand Kit applied');
  }
  function addKeyword() {
    const clean = newKeyword.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
    if (!clean) return;
    setCustomKeywords((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
    update({ ctaKeyword: clean });
    setNewKeyword('');
    setAddingKw(false);
  }
  async function upload(file: File) {
    setUploading(true);
    try {
      const image = await shrinkImage(file);
      update({ image, scene: 'upload' });
    } catch { notify('Use a valid JPG, PNG or WebP image under 16 MB.', true); }
    finally { setUploading(false); }
  }
  return <div className="tool-page style-tools">
    <div className="tool-heading"><h3 className="subhead">Background</h3>
      <button type="button" className="link-button" disabled={uploading} onClick={() => input.current?.click()}><Upload size={16} />{uploading ? 'Uploading…' : 'Upload image'}</button>
      <input type="file" hidden accept="image/png,image/jpeg,image/webp" aria-label="Upload background" ref={input} onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); event.target.value = ''; }} />
    </div>
    <div className="scene-grid">{SCENES.map((scene) => <button type="button" key={scene} aria-label={SCENE_NAMES[scene]} title={SCENE_NAMES[scene]} aria-pressed={lesson.scene === scene} style={{ backgroundImage: `url('/thumbs/${scene}.webp')` }} onClick={() => update({ scene, image: undefined })}>
      {lesson.scene === scene && <span><Check size={13} strokeWidth={3} /></span>}
    </button>)}</div>
    <div className="solid-row">
      <button type="button" aria-pressed={solid} className="solid-button" onClick={() => update({ scene: solid ? 'twilight' : 'solid', image: undefined })}><span style={{ backgroundColor: lesson.background }} />Solid color</button>
      {solid ? <ColorChip label="Background color" color={lesson.background} set={(background) => update({ background }, { group: 'background' })} /> :
        <div className="dim-control">Dim <Range label="Dim background" min={0} max={85} step={1} value={lesson.dim} onChange={(dim) => update({ dim }, { group: 'dim' })} /><span>{lesson.dim}%</span></div>}
    </div>
    <div className="tool-divider" />
    <div className="setting-line">Text color <ColorChip label="Text color" color={lesson.color} set={(color) => update({ color }, { group: 'color' })} /></div>
    <div className="setting-line">Highlight active line <div className="along">{lesson.highlight && <ColorChip label="Highlight color" color={lesson.accent} set={(accent) => update({ accent }, { group: 'accent' })} />}<Toggle label="Highlight active line" checked={lesson.highlight} set={(highlight) => update({ highlight })} /></div></div>
    <div className="setting-line">Karaoke word highlight <Toggle label="Karaoke word highlight" checked={lesson.karaoke} set={(karaoke) => update({ karaoke })} /></div>
    <label className="field"><span className="field-name">Pinned hook (first 3s)</span><input type="text" className="text-input" style={{ height: 36 }} maxLength={120} placeholder="e.g. Been ya Being?" value={lesson.hookText} onChange={(e) => update({ hookText: e.target.value }, { group: 'hook' })} /></label>
    <div className="setting-line">Text shadow <Toggle label="Text shadow" checked={lesson.shadow} set={(shadow) => update({ shadow })} /></div>
    <div className="setting-line">Channel watermark <Toggle label="Channel watermark" checked={lesson.watermark} set={(watermark) => update({ watermark })} /></div>
    <div className="setting-line">Roz Brand Kit <button type="button" className="link-button" onClick={applyBrandKit}>Apply brand colors &amp; fonts</button></div>
    <div className="tool-divider" />
    <div className="setting-line">Layout
      <div className="option-row compact-row">
        <button type="button" aria-pressed={lesson.layoutMode === 'scroll'} onClick={() => update({ layoutMode: 'scroll' })}>Scroll</button>
        <button type="button" aria-pressed={lesson.layoutMode === 'list'} onClick={() => update({ layoutMode: 'list' })}>List cards</button>
      </div>
    </div>
    {lesson.layoutMode === 'list' ? (
      <div className="setting-line">Items per slide
        <Select label="Items per slide" value={String(lesson.itemsPerSlide)} options={['5', '8', '10', '12'] as const} select={(v) => update({ itemsPerSlide: Number(v) })} />
      </div>
    ) : (
      <div className="setting-line">Auto-fit long lines <Toggle label="Auto-fit long lines" checked={lesson.autoFit} set={(autoFit) => update({ autoFit })} /></div>
    )}
    <div className="tool-divider" />
    <div className="setting-line">CTA End Card <Toggle label="CTA End Card" checked={lesson.ctaEnabled} set={(ctaEnabled) => update({ ctaEnabled })} /></div>
    {lesson.ctaEnabled && <div className="cta-box">
      <div className="setting-line">Comment keyword
        <div className="along">
          <Select label="Comment keyword" value={lesson.ctaKeyword} options={allKeywords} select={(ctaKeyword) => update({ ctaKeyword })} />
          <IconButton label="Add keyword" onClick={() => setAddingKw(!addingKw)}><Plus size={16} /></IconButton>
        </div>
      </div>
      {addingKw && <div className="along" style={{ marginTop: 8 }}>
        <input type="text" className="text-input" placeholder="e.g. FLUENT" maxLength={24} value={newKeyword} onChange={(e) => setNewKeyword(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addKeyword(); } }} />
        <button type="button" className="btn secondary compact" onClick={addKeyword}>Add</button>
      </div>}
      <p className="cta-reminder">Reminder: Inflish mein <strong>{lesson.ctaKeyword}</strong> ke liye Auto-DM aur Drive link set kar do.</p>
    </div>}
  </div>;
}

function MotionControls({ lesson, update }: Pick<Controls, 'lesson' | 'update'>) {
  const { direction, spacing, speed, steps, loop } = DEFAULT_LESSON;
  const vertical = isVertical(lesson);
  return <div className="tool-page motion-tools">
    <div>
      <div className="tool-heading"><h3 className="subhead">Scroll direction</h3><button type="button" className="link-button" onClick={() => update({ direction, spacing, speed, steps, loop })}><RotateCcw size={15} />Reset</button></div>
      <div className="direction-options">{DIRECTIONS.map((direction, i) => {
        const Icon = [ArrowUp, ArrowDown, ArrowLeft, ArrowRight][i];
        return <button type="button" key={direction} aria-pressed={lesson.direction === direction} onClick={() => update({ direction })}><Icon size={19} />{direction}</button>;
      })}</div>
    </div>
    <div className="motion-range">
      <div className="setting-line">Scroll speed<span>{lesson.speed}×</span></div>
      <Range min={0.25} max={3} value={lesson.speed} step={0.25} label="Scroll speed" onChange={(speed) => update({ speed }, { group: 'speed' })} />
      <div className="range-captions"><span>Slower</span><span>Faster</span></div>
    </div>
    <div className="motion-range">
      <div className="setting-line">{vertical ? 'Line' : 'Phrase'} spacing<span>{lesson.spacing.toFixed(2)}</span></div>
      <Range min={1.2} max={3.4} value={lesson.spacing} step={0.01} label="Line spacing" onChange={(spacing) => update({ spacing }, { group: 'spacing' })} />
    </div>
    <div className="tool-divider" />
    <div className={`setting-line ${vertical ? '' : 'unavailable'}`} title={vertical ? undefined : 'Available for vertical motion only'}>Pause on each line {vertical ? <Toggle label="Pause on each line" checked={lesson.steps} set={(steps) => update({ steps })} /> : <small>Vertical only</small>}</div>
    {vertical && hasPairs(lesson.text) && <div className="motion-range">
      <div className="setting-line">Repeat pause (after Hindi)<span>{lesson.repeatPause}s</span></div>
      <Range min={0} max={4} value={lesson.repeatPause} step={0.5} label="Repeat pause" onChange={(repeatPause) => update({ repeatPause }, { group: 'repeatPause' })} />
    </div>}
    <div className="setting-line">Loop animation <Toggle label="Loop animation" checked={lesson.loop} set={(loop) => update({ loop })} /></div>
  </div>;
}
