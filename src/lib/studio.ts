import { z } from 'zod';

export const SCENES = ['twilight', 'coast', 'cafe', 'voyage', 'glade', 'moonlight', 'metropolis', 'bloom'] as const;
export type Scene = (typeof SCENES)[number];
export const SCENE_NAMES: Record<Scene, string> = {
  twilight: 'Alpine sunset', coast: 'Sunlit coast', cafe: 'Cozy café', voyage: 'Above the clouds',
  glade: 'Enchanted forest', moonlight: 'Starry night', metropolis: 'City lights', bloom: 'Cherry blossoms',
};
export const FONTS = ['Poppins', 'Inter', 'Montserrat', 'Nunito', 'Lora', 'Roboto Mono'] as const;
export const HINDI_FONTS = ['Noto Sans Devanagari', 'Kohinoor Devanagari', 'Devanagari Sangam MN'] as const;
export const RATIOS = ['16:9', '9:16', '1:1', '4:5'] as const;
export const RATIO_NAMES = ['Landscape', 'Portrait', 'Square', 'Feed'];
export const DIRECTIONS = ['up', 'down', 'left', 'right'] as const;
export const SCRIPT_LIMIT = 2000;
export const BRAND = 'RozLearningEnglish';
export const BRAND_COLORS = ['#3e8682', '#c8664a', '#fbf7f0', '#ffd9a8', '#ffffff', '#171b2b', '#ffde45', '#ffa748', '#77caff', '#b9ff95'] as const;
export const HANDLE_PRESETS = ['@RozLearningEnglish', 'Roz Learning English'] as const;
export const CTA_KEYWORDS = [
  'PDF', 'MISTAKES', 'STORIES', 'KEEP', 'TAKE', 'CALL', 'POLITE', 'JOB', 'PLAN', 'COURSE',
  'CHAT', 'CHAT100', 'REPLY', 'PHRASE', 'FEEL', 'WOULD', 'COULD', 'SHOULD', 'BEEN', 'CORP',
] as const;
export const MAX_VIDEO = 150;
export const MAX_GIF = 90;
export const AUDIO_RATE = 24_000;
export const MAX_ALIGNMENT_AUDIO = 120;
const hex = z.string().regex(/^#[a-f\d]{6}$/i);

const syncedLineSchema = z.object({
  clipId: z.string().min(1).max(64).optional(),
  lineId: z.number().int().min(0),
  start: z.number().min(0),
  end: z.number().min(0),
  captionText: z.string().max(500).default(''),
  needsCheck: z.boolean(),
  found: z.boolean(),
  spokenText: z.string().max(500),
  confidence: z.number().min(0).max(1),
});

export const lessonSchema = z.object({
  text: z.string().max(SCRIPT_LIMIT),
  font: z.enum(FONTS), size: z.number().int().min(18).max(96),
  bold: z.boolean(), italic: z.boolean(), underline: z.boolean(),
  align: z.enum(['left', 'center', 'right']), color: hex,
  highlight: z.boolean(), accent: hex, shadow: z.boolean(),
  scene: z.enum([...SCENES, 'solid', 'upload']), background: hex,
  image: z.string().max(1_900_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/).optional(),
  dim: z.number().int().min(0).max(85),
  ratio: z.enum(RATIOS), direction: z.enum(DIRECTIONS),
  speed: z.number().min(0.25).max(3), spacing: z.number().min(1.2).max(3.4),
  steps: z.boolean(), loop: z.boolean(), watermark: z.boolean(),
  handle: z.string().max(36),
  hindiFont: z.enum(HINDI_FONTS).default('Noto Sans Devanagari'),
  hindiSize: z.number().int().min(18).max(96).default(42),
  repeatPause: z.number().min(0).max(4).default(1.5),
  conversationMode: z.boolean().default(false),
  layoutMode: z.enum(['scroll', 'list']).default('scroll'),
  autoFit: z.boolean().default(true),
  itemsPerSlide: z.number().int().min(3).max(12).default(10),
  ctaEnabled: z.boolean().default(false),
  ctaKeyword: z.string().trim().max(24).default('PDF'),
  ctaDuration: z.number().min(2).max(6).default(3),
  karaoke: z.boolean().default(false),
  hookText: z.string().max(120).default(''),
  syncedLines: z.array(syncedLineSchema).max(200).default([]),
  syncedAudioDuration: z.number().min(0).max(MAX_VIDEO).default(0),
  useSyncedTimings: z.boolean().default(false),
  captionsEnabled: z.boolean().default(false),
}).refine((data) => data.scene !== 'upload' || !!data.image, { message: 'Missing background image' });

export type Lesson = z.infer<typeof lessonSchema>;
export interface Project {
  id: string;
  name: string;
  lesson: Lesson;
  updatedAt: string;
  hasVoiceover?: boolean;
}

export const DEFAULT_LESSON: Lesson = {
  text: [
    'Good morning!',
    'How are you today?',
    "I'm doing great, thank you!",
    'How about you?',
    "I'm doing well, thanks.",
    'Have a wonderful day!',
  ].join('\n'),
  font: 'Poppins', size: 48, bold: true, italic: false, underline: false,
  align: 'center', color: '#ffffff', highlight: true, accent: '#ffde45', shadow: true,
  scene: 'twilight', dim: 17, background: '#20203d', ratio: '16:9',
  speed: 1, direction: 'up', spacing: 1.94, steps: false, loop: true,
  watermark: true, handle: '@' + BRAND,
  hindiFont: 'Noto Sans Devanagari', hindiSize: 42, repeatPause: 1.5, conversationMode: false,
  layoutMode: 'scroll', autoFit: true, itemsPerSlide: 10,
  ctaEnabled: false, ctaKeyword: 'PDF', ctaDuration: 3,
  karaoke: false, hookText: '',
  syncedLines: [], syncedAudioDuration: 0, useSyncedTimings: false, captionsEnabled: false,
};

export function frameSize(ratio: Lesson['ratio'], shortSide = 720) {
  const [a, b] = ratio.split(':').map(Number);
  const unit = shortSide / Math.min(a, b);
  return { width: Math.round(unit * a / 2) * 2, height: Math.round(unit * b / 2) * 2 };
}

export function sceneUrl(lesson: Lesson, thumbnail = false) {
  if (lesson.scene === 'solid') return '';
  if (lesson.scene === 'upload') return lesson.image || '';
  return thumbnail ? `/thumbs/${lesson.scene}.webp` : `/scenes/${lesson.scene}.jpg`;
}

export const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
export const timeLabel = (t: number) => {
  const seconds = Math.max(0, Math.floor(t));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};
export function isVertical(lesson: Lesson) {
  return lesson.direction === 'up' || lesson.direction === 'down';
}
export function hasDevanagari(text: string) {
  return /[\u0900-\u097F]/.test(text);
}
export function hasPairs(text: string) {
  return /^\s*[^|\n]+\s*\|\s*[^|\n]+/m.test(text);
}
export function hasSpeakers(text: string) {
  return /^\s*[AB]\s*:/m.test(text);
}

export const WRITING_STYLES = [
  '10 sentences + Hindi',
  'A:B conversation (10)',
  'Hindi → English story',
  'Grammar doubt: X vs Y',
  'Hook ideas (5)',
  'Conversation',
  'Useful phrases',
  'Mini story',
  'Speaking prompts',
] as const;
export const LEVELS = ['Beginner', 'Intermediate', 'Advanced'] as const;
export const requestSchema = z.object({
  topic: z.string().trim().min(1).max(450),
  style: z.enum(WRITING_STYLES),
  level: z.enum(LEVELS),
  length: z.union([z.literal(5), z.literal(6), z.literal(8), z.literal(10), z.literal(12)]),
});
export type WritingRequest = z.infer<typeof requestSchema>;
