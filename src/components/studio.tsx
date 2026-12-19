'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import {
  AlertCircle, Check, ChevronDown, CircleHelp, Download, FilePlus2, FolderClosed, Hash, LayoutGrid,
  PanelsTopLeft, Redo2, Save, Settings2, Undo2, X,
} from 'lucide-react';
import { BRAND, DEFAULT_LESSON, lessonSchema, type Project } from '@/lib/studio';
import { lessonFromTemplate, type Template } from '@/lib/templates';
import { Editor } from './editor';
import { Preview, type Player } from './preview';
import { ProjectsModal, QuickTemplates, SaveModal, TemplatesModal, type Draft } from './library';
import { ChannelSettings, Writer } from './writer';
import { ExportModal } from './export';
import { Guide } from './guide';
import { SocialModal } from './social';
import { ImportModal } from './importer';
import { IconButton, Popover, type Notify, type Update } from './ui';
import { prepareVoice, type VoiceTrack } from '@/lib/voice';

type DialogName = 'templates' | 'projects' | 'save' | 'export' | 'write' | 'guide' | 'settings' | 'social' | 'import';
type Changes = { now: Draft; before: Draft[]; after: Draft[]; group?: string; at?: number };
const START: Draft = { name: 'Morning Greetings', lesson: DEFAULT_LESSON };
const DRAFT_KEY = 'roz-draft-v1';
const TRACKED = 50;

export function Studio({ configured }: { configured: boolean }) {
  const [history, setHistory] = useState<Changes>({ now: START, before: [], after: [] });
  const [initialized, setInitialized] = useState(false);
  const [modal, setModal] = useState<DialogName | null>(null);
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null);
  const [focus, setFocus] = useState<{ line?: number }>({});
  const [duration, setDuration] = useState(24);
  const [playhead, setPlayhead] = useState(0);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [sessionKey, setSessionKey] = useState('');
  const [voice, setVoice] = useState<VoiceTrack | null>(null);
  const player = useRef<Player>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draft = history.now;
  const { lesson } = draft;
  const access = { configured, keyValue: sessionKey, changeKey: setSessionKey };

  useEffect(() => () => {
    if (voice) URL.revokeObjectURL(voice.previewUrl);
  }, [voice]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const raw = localStorage.getItem(DRAFT_KEY);
        if (raw) {
          const saved = JSON.parse(raw) as Draft;
          const result = lessonSchema.safeParse(saved.lesson);
          if (result.success && typeof saved.name === 'string') {
            setHistory({ now: { name: saved.name, id: saved.id, lesson: result.data }, before: [], after: [] });
          }
        }
      } catch { /* Private browsing may disable local drafts. */ }
      setInitialized(true);
    });
    return () => {
      active = false;
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);
  useEffect(() => {
    if (!initialized) return;
    const persist = () => {
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch { /* Explicit saves still use PostgreSQL. */ }
    };
    const timer = setTimeout(persist, 200);
    window.addEventListener('pagehide', persist);
    return () => { clearTimeout(timer); window.removeEventListener('pagehide', persist); };
  }, [draft, initialized]);

  const notify = useCallback<Notify>((message, error = false) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setNotice({ message, error });
    toastTimer.current = setTimeout(() => setNotice(null), error ? 5500 : 2700);
  }, []);
  const seekPreview = useCallback((seconds: number) => player.current?.seek(seconds), []);
  const togglePreview = useCallback(() => player.current?.toggle(), []);

  function resetPlayer(line?: number) { player.current?.pause(); setFocus({ line }); }
  function commit(transform: (draft: Draft) => Draft, group?: string) {
    const at = Date.now();
    setHistory((state) => {
      const now = transform(state.now);
      if (now === state.now) return state;
      const merge = group && state.group === group && at - (state.at || 0) < 800;
      return { before: merge ? state.before : [...state.before.slice(1 - TRACKED), state.now], now, after: [], group, at };
    });
  }
  const update: Update = (patch, options) => {
    if ('text' in patch || 'direction' in patch || 'ratio' in patch) resetPlayer(options?.line);
    commit((doc) => {
      if (Object.entries(patch).every(([key, val]) => doc.lesson[key as keyof typeof doc.lesson] === val)) return doc;
      const lesson = { ...doc.lesson, ...patch };
      if ('text' in patch && patch.text !== doc.lesson.text) {
        lesson.syncedLines = [];
        lesson.syncedAudioDuration = 0;
        lesson.useSyncedTimings = false;
      }
      return { ...doc, lesson };
    }, options?.group);
  };

  const travel = useCallback((undo: boolean) => {
    player.current?.pause(); setFocus({});
    setHistory((state) => {
      const next = (undo ? state.before : state.after).at(-1);
      if (!next) return state;
      return {
        now: next,
        before: undo ? state.before.slice(0, -1) : [...state.before, state.now],
        after: undo ? [...state.after, state.now] : state.after.slice(0, -1),
      };
    });
  }, []);
  const open = useCallback((next: DialogName) => {
    player.current?.pause(); window.speechSynthesis?.cancel(); setNotice(null); setModal(next);
  }, []);
  function close() { setModal(null); }
  function showEditor() { window.scrollTo({ top: 0, behavior: 'smooth' }); }
  function replace(doc: Draft) {
    resetPlayer(); commit(() => doc); close(); showEditor();
  }
  function applyTemplate(template: Template) {
    replace({ name: template.name, lesson: lessonFromTemplate(template, lesson) });
    notify(`${template.name} template applied`);
  }
  function createProject() {
    replace({ name: 'Untitled project', lesson: { ...DEFAULT_LESSON, handle: lesson.handle, watermark: lesson.watermark, text: '' } });
    notify('Blank project created');
  }
  function insertScript(text: string, title: string) {
    resetPlayer();
    commit((doc) => ({ ...doc, name: doc.id ? doc.name : title.slice(0, 80), lesson: { ...doc.lesson, text } }));
    close(); notify('Script added to the editor');
  }
  function importScript(text: string, title: string, keyword?: string) {
    resetPlayer();
    commit((doc) => ({
      ...doc,
      name: title.slice(0, 80),
      lesson: { ...doc.lesson, text, ...(keyword ? { ctaKeyword: keyword } : {}) },
    }));
  }
  function saved(project: Project) {
    setHistory((state) => {
      const linkProject = (doc: Draft) => doc.id === state.now.id && doc.name === state.now.name
        ? { ...doc, id: project.id, name: project.name } : doc;
      return { now: linkProject(state.now), before: state.before.map(linkProject), after: state.after.map(linkProject) };
    });
    close(); notify('Project saved to My projects');
  }
  function deleted(id: string) {
    const detach = (doc: Draft) => doc.id === id ? { ...doc, id: undefined } : doc;
    setHistory((state) => ({ now: detach(state.now), before: state.before.map(detach), after: state.after.map(detach) }));
  }

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (modal || event.defaultPrevented) return;
      const element = event.target as HTMLElement;
      const inField = element.closest('textarea,input,select,[contenteditable]');
      const command = event.ctrlKey || event.metaKey;
      if (command && event.code === 'KeyS') { event.preventDefault(); open('save'); return; }
      if (inField) return;
      if (command && (event.code === 'KeyZ' || event.code === 'KeyY')) {
        event.preventDefault(); travel(event.code === 'KeyZ' && !event.shiftKey); return;
      }
      if (event.code === 'Space' && !element.closest('button,a')) { event.preventDefault(); player.current?.toggle(); }
      if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
        if (element.closest('[role=tab]')) return;
        event.preventDefault(); player.current?.skip(event.code === 'ArrowLeft' ? -1 : 1);
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [modal, travel, open]);

  return <>
    <header className="site-header">
      <div className="shell header-content">
        <button type="button" className="brand" aria-label={BRAND} onClick={showEditor}>
          <Image src="/icon.svg" width={44} height={44} alt="" unoptimized priority />
          <span>RozLearning<span>English</span></span>
        </button>
        <nav className="navigation" aria-label="Studio navigation">
          <button type="button" onClick={showEditor} aria-current="page"><PanelsTopLeft />Editor</button>
          <button type="button" onClick={() => open('templates')}><LayoutGrid />Templates</button>
          <button type="button" onClick={() => open('projects')}><FolderClosed />My projects</button>
        </nav>
        <div className="account">
          <button type="button" className="help-button" aria-label="Help" onClick={() => open('guide')}><CircleHelp size={20} /><span>Help</span></button>
          <span className="divider" />
          <Popover label="Channel menu" className="account-menu" buttonClass="avatar-button" trigger={<><Image width={40} height={40} alt="" src="/roz.png" unoptimized priority /><ChevronDown size={16} /></>}>
            {(dismiss) => <>
              <strong>{BRAND}</strong>
              <button type="button" className="menu-item" onClick={() => { dismiss(); open('settings'); }}><Settings2 />Channel settings</button>
              <button type="button" className="menu-item" onClick={() => { dismiss(); createProject(); }}><FilePlus2 />New project</button>
            </>}
          </Popover>
        </div>
      </div>
    </header>
    <main className="shell workspace">
      <div className="studio-toolbar">
        <h1>Scrolling Text Studio</h1>
        <div className="studio-actions">
          <div className="undo-redo">
            <IconButton label="Undo" onClick={() => travel(true)} disabled={!history.before.length}><Undo2 size={21} /></IconButton>
            <IconButton label="Redo" onClick={() => travel(false)} disabled={!history.after.length}><Redo2 size={21} /></IconButton>
          </div>
          <span className="divider" />
          <button type="button" className="btn secondary save-trigger" aria-label="Save project" onClick={() => open('save')}><Save /><span>Save project</span></button>
          <button type="button" className="btn secondary" onClick={() => open('social')} disabled={!lesson.text.trim()}><Hash /><span>Caption &amp; DM</span></button>
          <button type="button" className="btn primary export-trigger" onClick={() => open('export')} disabled={!lesson.text.trim() || !duration}><Download />Export</button>
        </div>
      </div>
      <div className="work-grid">
        <Editor lesson={lesson} update={update} notify={notify} voice={voice} onVoiceChange={setVoice} playhead={playhead} seek={seekPreview} playing={previewPlaying} togglePlayback={togglePreview} write={() => open('write')} importData={() => open('import')} />
        <Preview lesson={lesson} focus={focus} update={update} ref={player} onDuration={setDuration} onTime={setPlayhead} onPlaying={setPreviewPlaying} notify={notify} voice={voice} />
      </div>
      <QuickTemplates apply={applyTemplate} viewAll={() => open('templates')} />
    </main>
    {modal === 'templates' && <TemplatesModal close={close} apply={applyTemplate} />}
    {modal === 'projects' && <ProjectsModal close={close} open={(project, audio) => {
      setVoice(null);
      replace({ id: project.id, name: project.name, lesson: project.lesson });
      if (audio) void prepareVoice(audio).then(setVoice).catch((error) => notify((error as Error).message || 'Could not load the saved voiceover.', true));
    }} create={createProject} save={() => open('save')} deleted={deleted} notify={notify} />}
    {modal === 'save' && <SaveModal close={close} draft={draft} voice={voice} saved={saved} />}
    {modal === 'write' && <Writer close={close} access={access} insert={insertScript} />}
    {modal === 'settings' && <ChannelSettings close={close} access={access} update={update} lesson={lesson} />}
    {modal === 'guide' && <Guide close={close} />}
    {modal === 'social' && <SocialModal close={close} lesson={lesson} title={draft.name} notify={notify} />}
    {modal === 'import' && <ImportModal close={close} apply={importScript} notify={notify} />}
    {modal === 'export' && <ExportModal close={close} draft={draft} duration={duration} voice={voice} onVoiceChange={setVoice} update={update} playhead={playhead} seek={seekPreview} playing={previewPlaying} togglePlayback={togglePreview} capture={(s) => player.current!.snapshot(s)} captureSlides={(s) => player.current!.snapshotSlides(s)} />}
    {notice && !modal && <div className={`toast ${notice.error ? 'failure' : ''}`} role="status">
      {notice.error ? <AlertCircle size={20} /> : <Check size={19} />}<span>{notice.message}</span><IconButton label="Dismiss" onClick={() => setNotice(null)}><X size={16} /></IconButton>
    </div>}
  </>;
}
