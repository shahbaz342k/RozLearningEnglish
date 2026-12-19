import { hasDevanagari } from './studio';

export interface ImportedItem {
  en: string;
  hi: string;
}

export interface ImportedSection {
  title: string;
  items: ImportedItem[];
}

export interface ImportedDataset {
  topic: string;
  keyword?: string;
  sections: ImportedSection[];
}

function parseCsvRow(line: string): string[] {
  const cols: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

export function parseDatasetFile(raw: string, filename: string): ImportedDataset {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('The file is empty.');

  // 1. JSON format: { topic, keyword, sections: [{ title, items: [{ en, hi }] }] }
  if (filename.toLowerCase().endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      const items = parsed
        .map((row) => ({
          en: String(row.en ?? row.english ?? '').trim(),
          hi: String(row.hi ?? row.hindi ?? '').trim(),
        }))
        .filter((i) => i.en || i.hi);
      return { topic: filename.replace(/\.[^.]+$/, ''), sections: [{ title: 'All Sentences', items }] };
    }
    if (parsed && Array.isArray(parsed.sections)) {
      const sections: ImportedSection[] = parsed.sections
        .map((s: { title?: unknown; items?: unknown[] }) => ({
          title: String(s.title || 'Section').trim(),
          items: Array.isArray(s.items)
            ? s.items
                .map((it) => {
                  const obj = it as Record<string, unknown>;
                  return { en: String(obj.en ?? '').trim(), hi: String(obj.hi ?? '').trim() };
                })
                .filter((i) => i.en || i.hi)
            : [],
        }))
        .filter((s: ImportedSection) => s.items.length > 0);
      return {
        topic: String(parsed.topic || filename.replace(/\.[^.]+$/, '')).trim(),
        keyword: parsed.keyword ? String(parsed.keyword).trim().toUpperCase() : undefined,
        sections,
      };
    }
    throw new Error('JSON must have { topic, sections: [{ title, items: [{ en, hi }] }] }.');
  }

  // 2. CSV or line-by-line
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const sectionMap = new Map<string, ImportedItem[]>();
  lines.forEach((line, idx) => {
    if (idx === 0 && /^(section|en|english|hi|hindi)[,\t]/i.test(line)) return;
    if (line.includes('|')) {
      const [left, right] = line.split('|').map((s) => s.trim());
      const item = hasDevanagari(left) ? { hi: left, en: right } : { en: left, hi: right };
      const arr = sectionMap.get('Imported') ?? [];
      arr.push(item);
      sectionMap.set('Imported', arr);
      return;
    }
    const cols = parseCsvRow(line);
    if (cols.length >= 3) {
      const [sec, c1, c2] = cols;
      const item = hasDevanagari(c1) ? { hi: c1, en: c2 } : { en: c1, hi: c2 };
      const arr = sectionMap.get(sec || 'Imported') ?? [];
      arr.push(item);
      sectionMap.set(sec || 'Imported', arr);
    } else if (cols.length === 2) {
      const [c1, c2] = cols;
      const item = hasDevanagari(c1) ? { hi: c1, en: c2 } : { en: c1, hi: c2 };
      const arr = sectionMap.get('Imported') ?? [];
      arr.push(item);
      sectionMap.set('Imported', arr);
    } else {
      const arr = sectionMap.get('Imported') ?? [];
      arr.push({ en: cols[0], hi: '' });
      sectionMap.set('Imported', arr);
    }
  });

  const sections = Array.from(sectionMap.entries()).map(([title, items]) => ({ title, items }));
  if (!sections.length) throw new Error('No sentences found in that file.');
  return { topic: filename.replace(/\.[^.]+$/, ''), sections };
}

export function formatItemsToScript(items: ImportedItem[]): string {
  return items
    .map((it) => (it.hi && it.en ? `${it.hi} | ${it.en}` : it.en || it.hi))
    .join('\n');
}

export function pickRandomItems(items: ImportedItem[], count = 10): ImportedItem[] {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, pool.length));
}

export interface QualityWarning {
  line: number;
  message: string;
}

export function analyzeScriptQuality(text: string, previousScripts: string[] = []): QualityWarning[] {
  const warnings: QualityWarning[] = [];
  const seenPrev = new Set(
    previousScripts
      .flatMap((s) => s.split(/\r?\n/))
      .map((l) => l.trim().toLowerCase())
      .filter((l) => l.length > 6),
  );
  const genderVerbRegex = /(?:^|\s)(सकता|सकती|रहा|रही|करता|करती|जाता|जाती|आता|आती|चाहता|चाहती)(?=\s|[।,.!?]|$)/;

  text.split(/\r?\n/).forEach((raw, idx) => {
    const line = raw.trim();
    if (!line) return;
    if (genderVerbRegex.test(line) && !line.includes('/')) {
      warnings.push({
        line: idx + 1,
        message: `Line ${idx + 1}: Gendered Hindi verb without "/" (e.g. सकता/सकती) — check if neutral form is needed.`,
      });
    }
    if (seenPrev.has(line.toLowerCase())) {
      warnings.push({
        line: idx + 1,
        message: `Line ${idx + 1}: Duplicate sentence already used in a previous lesson.`,
      });
    }
  });
  return warnings;
}
