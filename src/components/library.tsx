import { useEffect, useState } from 'react';
import { ArrowRight, Check, FolderOpen, LayoutGrid, LoaderCircle, Plus, Save, Search, Trash2 } from 'lucide-react';
import { sceneUrl, type Lesson, type Project } from '@/lib/studio';
import type { VoiceTrack } from '@/lib/voice';
import { TEMPLATES, type Template } from '@/lib/templates';
import { IconButton, Modal, type Notify } from './ui';

export type Draft = { id?: string; name: string; lesson: Lesson };
type UseTemplate = { apply: (template: Template) => void };

function TemplateCard({ item, apply }: UseTemplate & { item: Template }) {
  return <button type="button" className="template" onClick={() => apply(item)}>
    <span className="template-art" style={{ backgroundImage: `url('/thumbs/${item.scene}.webp')` }} />
    <span className="template-name">{item.name}</span>
  </button>;
}

export function QuickTemplates({ apply, viewAll }: UseTemplate & { viewAll: () => void }) {
  return <section className="quick-templates" aria-label="Quick templates">
    <div className="templates-heading"><h2>Quick templates</h2><button type="button" className="link-button" onClick={viewAll}>View all <ArrowRight size={17} /></button></div>
    <div className="quick-grid">{TEMPLATES.slice(0, 5).map((item) => <TemplateCard key={item.name} item={item} apply={apply} />)}</div>
  </section>;
}

export function TemplatesModal({ close, apply }: UseTemplate & { close: () => void }) {
  const [filter, setFilter] = useState('');
  const searchable = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const matches = TEMPLATES.filter((item) => searchable([item.name, ...item.lines].join(' ')).includes(searchable(filter)));
  return <Modal title="Templates" icon={<LayoutGrid />} close={close} className="library-modal">
    <p className="intro">Choose a lesson to load its text and style. You can undo this in the editor.</p>
    <div className="search-box"><Search size={18} /><input placeholder="Search templates" type="search" value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Search templates" /></div>
    {matches.length ? <div className="library-grid">{matches.map((item) => <TemplateCard key={item.name} item={item} apply={apply} />)}</div> : <div className="empty-state">No templates match this search.</div>}
  </Modal>;
}

let temporaryWorkspace: string | undefined;
function workspaceKey() {
  if (temporaryWorkspace) return temporaryWorkspace;
  const key = 'roz-workspace-v1';
  try {
    const saved = localStorage.getItem(key);
    if (saved) return (temporaryWorkspace = saved);
    temporaryWorkspace = crypto.randomUUID();
    localStorage.setItem(key, temporaryWorkspace);
  } catch { temporaryWorkspace ??= crypto.randomUUID(); }
  return temporaryWorkspace;
}

async function projectsApi<T>(method: 'GET' | 'POST' | 'DELETE', draft?: Draft, id?: string, voice?: File): Promise<T> {
  const headers: Record<string, string> = { 'x-studio-workspace': workspaceKey() };
  let body: BodyInit | undefined;
  if (method === 'POST' && draft) {
    const form = new FormData();
    form.append('project', JSON.stringify(draft));
    if (voice) form.append('audio', voice);
    body = form;
  } else if (draft) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(draft);
  }
  const res = await fetch(`/api/projects${id ? `?id=${encodeURIComponent(id)}` : ''}`, {
    method, headers, body, cache: 'no-store',
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload) throw new Error(payload?.error || 'Could not reach your projects. Please try again.');
  return payload;
}

export function SaveModal({ draft, voice, close, saved }: {
  draft: Draft; voice: VoiceTrack | null; close: () => void; saved: (project: Project) => void;
}) {
  const [name, setName] = useState(draft.name);
  const [copy, setCopy] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  async function save() {
    if (!name.trim() || working) return;
    setError(''); setWorking(true);
    try { saved(await projectsApi<Project>('POST', { ...draft, name: name.trim(), id: copy ? undefined : draft.id }, undefined, voice?.file)); }
    catch (err) { setError((err as Error).message); setWorking(false); }
  }
  return <Modal title="Save project" icon={<Save />} close={() => { if (!working) close(); }}>
    <p className="intro">{voice ? 'Your project, synced timings and voiceover will be available when you reopen it.' : 'Your projects are available in this browser, even after you close the studio.'}</p>
    <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <label className="field"><span className="field-name">Project name</span><input className="text-input" placeholder="Name your lesson" value={name} maxLength={80} onChange={(event) => setName(event.target.value)} onFocus={(event) => event.target.select()} /></label>
      {draft.id && <label className="checkbox-line"><input type="checkbox" checked={copy} onChange={(event) => setCopy(event.target.checked)} />Save as a new copy</label>}
      {error && <p role="alert" className="error-note">{error}</p>}
      <div className="modal-actions"><button type="button" className="btn secondary" disabled={working} onClick={close}>Cancel</button><button type="submit" className="btn primary" disabled={working || !name.trim()}>{working ? <LoaderCircle className="spin" /> : <Check />} {copy ? 'Save copy' : 'Save project'}</button></div>
    </form>
  </Modal>;
}

export function ProjectsModal({ open, close, create, save, deleted, notify }: {
  open: (project: Project, voice?: File) => void; close: () => void; create: () => void; save: () => void; deleted: (id: string) => void; notify: Notify;
}) {
  const [items, setItems] = useState<Project[] | null>(null);
  const [removing, setRemoving] = useState<Project | null>(null);
  const [working, setWorking] = useState(false);
  const [opening, setOpening] = useState('');
  const [error, setError] = useState('');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let active = true;
    projectsApi<Project[]>('GET').then((data) => { if (active) setItems(data); }).catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [tries]);
  async function remove() {
    if (!removing) return;
    setWorking(true); setError('');
    try {
      await projectsApi('DELETE', undefined, removing.id);
      setItems((items) => items?.filter((item) => item.id !== removing.id) ?? []);
      deleted(removing.id); setRemoving(null); notify('Project deleted');
    } catch (err) { setError((err as Error).message); }
    finally { setWorking(false); }
  }
  async function openProject(project: Project) {
    if (opening) return;
    setError('');
    if (!project.hasVoiceover) {
      open(project);
      return;
    }
    setOpening(project.id);
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(project.id)}/audio`, {
        headers: { 'x-studio-workspace': workspaceKey() },
        cache: 'no-store',
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || 'Could not load the saved voiceover.');
      }
      const audio = await response.blob();
      open(project, new File([audio], 'saved-voiceover', { type: audio.type }));
    } catch (err) {
      setError((err as Error).message || 'Could not load the saved voiceover.');
    } finally {
      setOpening('');
    }
  }
  if (removing) return <Modal title="Delete project?" icon={<Trash2 />} close={() => { if (!working) setRemoving(null); }}>
    <p className="intro">“{removing.name}” will be removed from My projects. This cannot be undone.</p>
    {error && <p className="error-note">{error}</p>}
    <div className="modal-actions"><button type="button" className="btn secondary" disabled={working} onClick={() => { setRemoving(null); setError(''); }}>Cancel</button><button type="button" disabled={working} className="btn danger" onClick={remove}>Delete project</button></div>
  </Modal>;
  return <Modal title="My projects" icon={<FolderOpen />} close={close} className="library-modal">
    <div className="project-intro"><p>Saved in this browser</p><button type="button" className="btn secondary compact" onClick={create}><Plus />New project</button></div>
    {error ? <div className="empty-state"><p className="error-note">{error}</p><button type="button" className="link-button" onClick={() => { setError(''); setTries(tries + 1); }}>Try again</button></div> : !items ?
      <div className="empty-state"><LoaderCircle className="spin" />Loading projects…</div> : !items.length ?
      <div className="empty-state"><FolderOpen size={40} /><h3>No saved projects yet</h3><p>Save your first lesson to come back to it later.</p><button type="button" className="btn primary compact" onClick={save}><Save />Save current project</button></div> :
      <div className="library-grid projects-grid">{items.map((item) => {
        const url = sceneUrl(item.lesson, true);
        return <div className="project-card" key={item.id}>
          <button type="button" className="project-open" title={`Open ${item.name}`} disabled={!!opening} onClick={() => void openProject(item)}>
            <span className="project-image" style={{ backgroundImage: url ? `url("${url}")` : undefined, backgroundColor: item.lesson.background }}><span>{item.lesson.ratio}</span></span>
            <strong>{item.name}</strong><small>{opening === item.id ? 'Loading voiceover…' : `Edited ${new Date(item.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`}</small>
          </button>
          <IconButton className="trash" label={`Delete ${item.name}`} onClick={() => setRemoving(item)}><Trash2 size={17} /></IconButton>
        </div>;
      })}</div>}
  </Modal>;
}
