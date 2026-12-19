import { useRef, useState } from 'react';
import { Check, FileSpreadsheet, Shuffle, Upload } from 'lucide-react';
import { formatItemsToScript, parseDatasetFile, pickRandomItems, type ImportedDataset } from '@/lib/importer';
import { Modal, type Notify } from './ui';

const SAMPLE_JSON = JSON.stringify(
  {
    topic: 'Been vs Being',
    keyword: 'BEEN',
    sections: [
      {
        title: 'Been: kab se',
        items: [
          { en: 'I have been here for an hour.', hi: 'मैं यहाँ एक घंटे से हूँ।' },
          { en: 'Have you ever been to Goa?', hi: 'क्या आप कभी गोवा गए/गई हैं?' },
          { en: 'She has been busy since morning.', hi: 'वह सुबह से व्यस्त है।' },
          { en: 'We have been waiting for you.', hi: 'हम आपका इंतज़ार कर रहे हैं।' },
          { en: 'It has been a long day.', hi: 'आज का दिन बहुत लंबा रहा।' },
        ],
      },
      {
        title: 'Being: abhi ka vyavahar',
        items: [
          { en: 'He is being very polite today.', hi: 'वह आज बहुत विनम्र बन रहा है।' },
          { en: 'Stop being so stubborn.', hi: 'इतने ज़िद्दी बनना बंद करो।' },
          { en: 'You are being unfair right now.', hi: 'आप अभी ठीक नहीं कर रहे हैं।' },
          { en: 'Thanks for being patient with me.', hi: 'मेरे साथ धैर्य रखने के लिए शुक्रिया।' },
          { en: 'She is just being honest.', hi: 'वह बस ईमानदार बन रही है।' },
        ],
      },
    ],
  },
  null,
  2,
);

export function ImportModal({ close, apply, notify }: {
  close: () => void;
  apply: (text: string, topic: string, keyword?: string) => void;
  notify: Notify;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [dataset, setDataset] = useState<ImportedDataset | null>(null);
  const [sectionIdx, setSectionIdx] = useState(0);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [error, setError] = useState('');

  async function handleFile(file: File) {
    setError('');
    try {
      const content = await file.text();
      const parsed = parseDatasetFile(content, file.name);
      setDataset(parsed);
      setSectionIdx(0);
      setSelected(new Set());
    } catch (err) {
      setError((err as Error).message || 'Could not parse that file.');
    }
  }

  function loadSample() {
    const parsed = parseDatasetFile(SAMPLE_JSON, 'Been_vs_Being.json');
    setDataset(parsed);
    setSectionIdx(0);
    setSelected(new Set());
    setError('');
  }

  const allItems = dataset ? dataset.sections.flatMap((s) => s.items) : [];
  const currentItems = dataset?.sections[sectionIdx]?.items ?? [];

  function toggleItem(idx: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  }

  function usePick10() {
    if (!allItems.length) return;
    const picked = pickRandomItems(allItems, 10);
    apply(formatItemsToScript(picked), dataset!.topic, dataset?.keyword);
    notify(`Picked ${picked.length} sentences from "${dataset!.topic}"`);
    close();
  }

  function useSelected() {
    const items = selected.size
      ? currentItems.filter((_, i) => selected.has(i))
      : currentItems.slice(0, 10);
    if (!items.length) return;
    apply(formatItemsToScript(items), dataset!.topic, dataset?.keyword);
    notify(`Loaded ${items.length} sentences`);
    close();
  }

  return (
    <Modal title="Import 100-Sentence Data & Pick 10" icon={<FileSpreadsheet />} close={close} className="library-modal">
      <p className="intro">Upload your JSON or CSV dataset (`Hindi | English` or `{`{ topic, keyword, sections }`}`), then pick 10 sentences for a reel.</p>
      <div className="along" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
        <button type="button" className="btn secondary compact" onClick={() => fileRef.current?.click()}>
          <Upload size={15} /> Upload JSON / CSV
        </button>
        <button type="button" className="btn secondary compact" onClick={loadSample}>
          Load Sample (Been vs Being)
        </button>
        <input
          hidden
          ref={fileRef}
          type="file"
          accept=".json,.csv,.txt"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
            e.target.value = '';
          }}
        />
      </div>

      {error && <p className="error-note" role="alert">{error}</p>}

      {dataset && (
        <>
          <div className="project-intro" style={{ margin: '10px 0 12px' }}>
            <div>
              <strong>{dataset.topic}</strong>
              {dataset.keyword && <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--purple)' }}>Keyword: {dataset.keyword}</span>}
            </div>
            <button type="button" className="btn primary compact" onClick={usePick10}>
              <Shuffle size={15} /> Pick 10 Random
            </button>
          </div>

          <div className="suggestions" style={{ marginBottom: 12 }}>
            {dataset.sections.map((sec, i) => (
              <button
                type="button"
                key={sec.title + i}
                style={i === sectionIdx ? { background: 'var(--soft)', color: 'var(--purple)', borderColor: '#b9a6fa' } : undefined}
                onClick={() => { setSectionIdx(i); setSelected(new Set()); }}
              >
                {sec.title} ({sec.items.length})
              </button>
            ))}
          </div>

          <div className="variant-list" style={{ maxHeight: 260, overflowY: 'auto' }}>
            {currentItems.map((item, i) => {
              const checked = selected.has(i);
              return (
                <label key={i} className="variant-row" style={{ cursor: 'pointer', justifyContent: 'flex-start' }}>
                  <input type="checkbox" checked={checked} onChange={() => toggleItem(i)} />
                  <span><strong>{item.en}</strong>{item.hi ? ` — ${item.hi}` : ''}</span>
                </label>
              );
            })}
          </div>

          <div className="modal-actions">
            <button type="button" className="btn secondary" onClick={close}>Cancel</button>
            <button type="button" className="btn primary" onClick={useSelected}>
              <Check size={16} /> Use {selected.size || Math.min(10, currentItems.length)} sentences
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
