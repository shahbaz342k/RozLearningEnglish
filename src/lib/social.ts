import type { Lesson } from './studio';

export type SocialPlatform = 'instagram' | 'facebook';

export interface ComplianceIssue {
  level: 'warning' | 'ok';
  message: string;
}

const BASE_HASHTAGS = [
  '#RozLearningEnglish',
  '#SpokenEnglish',
  '#LearnEnglish',
  '#DailyEnglish',
  '#EnglishSpeaking',
];

export function extractTopicWords(text: string, title: string): string[] {
  const combined = `${title} ${text}`.replace(/\|/g, ' ');
  const words = combined
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !['this', 'that', 'with', 'from', 'have', 'been', 'your', 'what', 'when', 'where', 'here', 'there', 'they', 'them', 'will', 'would', 'could', 'should'].includes(w));
  return Array.from(new Set(words)).slice(0, 8);
}

export function generateCaption(lesson: Lesson, title: string, platform: SocialPlatform): string {
  const keyword = (lesson.ctaKeyword || 'PDF').trim().toUpperCase();
  const lines = lesson.text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 3)
    .map((l) => {
      const pipe = l.indexOf('|');
      return pipe > 0 ? l.slice(pipe + 1).trim() : l;
    });

  const sample = lines.length ? `\n\nPractice today:\n${lines.map((l) => `• ${l}`).join('\n')}` : '';
  const limit = platform === 'instagram' ? 5 : 3;
  const tags = BASE_HASHTAGS.slice(0, limit).join(' ');
  const topicLine = title.trim() ? `${title.trim()} — Roz bole jaane wale English sentences!` : 'Roz bole jaane wale English sentences!';

  return `${topicLine}${sample}\n\nSave karo aur roz 2 minute bol kar practice karo.\n\n1. Follow @RozLearningEnglish\n2. Comment "${keyword}" aur main aapko practice guide DM kar dunga!\n\n${tags}`;
}

export function generatePinComments(keyword: string): string[] {
  const kw = (keyword || 'PDF').trim().toUpperCase();
  return [
    `Comment "${kw}" below & I’ll DM you the free practice sheet! (Link in bio bhi check kar sakte ho 📥)`,
    `Ye sentences save kar lo! Free PDF chahiye toh neeche "${kw}" comment karo 👇`,
    `Aaj ka challenge: isme se 1 sentence comment mein likho, ya "${kw}" likho guide ke liye!`,
    `Full 100-sentence PDF ke liye comment karo "${kw}" — DM mein turant milega (Link in bio).`,
    `Roz 5 min practice = fluent English! Comment "${kw}" for notes 📥`,
  ];
}

export function generateAutoDm(keyword: string, title: string): string {
  const kw = (keyword || 'PDF').trim().toUpperCase();
  const topic = title.trim() || 'English Speaking Practice';
  return `Namaste! 👋 Aapne "${kw}" comment kiya tha.\n\nYahan hai aapka ${topic} practice PDF:\n[Paste Google Drive Link Here]\n\nRoz 5 minute zor se bol kar practice zaroor karna! Koi doubt ho toh reply karo.`;
}

export function generateSeoKeywords(text: string, title: string): string[] {
  const topicWords = extractTopicWords(text, title);
  const core = [
    'daily use english sentences',
    'hindi to english speaking practice',
    'spoken english for beginners',
    'roz bolne wale english sentences',
    'english speaking course in hindi',
  ];
  const dynamic = topicWords.slice(0, 4).map((w) => `${w} english sentences`);
  return Array.from(new Set([...dynamic, ...core])).slice(0, 8);
}

export function checkCompliance(caption: string, platform: SocialPlatform): ComplianceIssue[] {
  const issues: ComplianceIssue[] = [];
  const hashtagCount = (caption.match(/#[\w\u0900-\u097F]+/g) || []).length;
  const maxTags = platform === 'instagram' ? 5 : 3;

  if (hashtagCount > maxTags) {
    issues.push({ level: 'warning', message: `${platform === 'instagram' ? 'Instagram' : 'Facebook'} limit exceeded: ${hashtagCount} hashtags (max ${maxTags}).` });
  }
  if (/https?:\/\/|www\.|\b\w+\.(com|in|org|io|ly)\b/i.test(caption)) {
    issues.push({ level: 'warning', message: 'Link detected in caption — remove links to avoid reach drop.' });
  }
  if (/\b(guaranteed|100%|90% log|viral|overnight fluent)\b/i.test(caption)) {
    issues.push({ level: 'warning', message: 'Unverifiable claim detected (e.g. "guaranteed", "viral", "90%"). Soften wording.' });
  }
  if (/([₹$]\s*\d+|\b(rs\.?|rupees|price)\b)/i.test(caption)) {
    issues.push({ level: 'warning', message: 'Price/currency mentioned — keep prices out of captions & images.' });
  }
  if (!issues.length) {
    issues.push({ level: 'ok', message: `All checks passed for ${platform === 'instagram' ? 'Instagram' : 'Facebook'} (${hashtagCount}/${maxTags} hashtags, no links or claims).` });
  }
  return issues;
}
