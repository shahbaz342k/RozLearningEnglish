import { DEFAULT_LESSON, type Lesson, type Scene } from './studio';

export interface Template {
  name: string;
  scene: Scene;
  lines: string[];
  settings?: Partial<Lesson>;
}

export const TEMPLATES: Template[] = [
  {
    name: 'Hindi → English', scene: 'cafe',
    lines: [
      'मैं यहाँ एक घंटे से हूँ। | I have been here for an hour.',
      'क्या आप मेरी मदद कर सकते/सकती हैं? | Could you help me, please?',
      'मुझे थोड़ा समय चाहिए। | I need a little time.',
      'यह काम हो सकता/सकती है। | This can be done.',
      'चलो फिर से कोशिश करते हैं। | Let’s try again.',
    ],
    settings: { font: 'Montserrat', size: 44, hindiSize: 40, repeatPause: 1.5, accent: '#ffde45', spacing: 1.85, steps: true },
  },
  {
    name: 'A:B Conversation', scene: 'coast',
    lines: [
      'A: Excuse me, is this seat taken?',
      'B: No, please go ahead.',
      'A: Thank you! Do you live nearby?',
      'B: Yes, just ten minutes away.',
      'A: That’s convenient!',
      'B: Definitely. Nice meeting you!',
    ],
    settings: { font: 'Poppins', size: 44, conversationMode: true, accent: '#ffd9a8', spacing: 1.9, steps: true },
  },
  {
    name: '10 Sentences List', scene: 'moonlight',
    lines: [
      'मैं आ रहा हूँ। | I am on my way.',
      'मुझ पर भरोसा करो। | Trust me on this.',
      'कोई बात नहीं। | No problem at all.',
      'ध्यान से सुनो। | Listen carefully.',
      'मुझे थोड़ा समय दो। | Give me a moment.',
      'आप सही कह रहे हैं। | You have a point.',
      'चलो शुरू करते हैं। | Let’s get started.',
      'यह बहुत आसान है। | It is very simple.',
      'जल्दी मत करो। | Take your time.',
      'फिर मिलेंगे। | See you soon.',
    ],
    settings: { font: 'Montserrat', size: 42, hindiSize: 36, layoutMode: 'list', itemsPerSlide: 10, accent: '#ffd9a8', color: '#fbf7f0' },
  },
  {
    name: 'Daily Phrases', scene: 'coast',
    lines: ["It's nice to see you!", 'How have you been?', "I've been busy lately.", "Let's catch up soon.", 'Are you free tomorrow?', 'That works for me!', "I'll see you then.", 'Take care!'],
    settings: { font: 'Nunito', size: 54, dim: 35, accent: '#fff3a3', spacing: 1.75 },
  },
  {
    name: 'At the Café', scene: 'cafe',
    lines: ['What can I get for you?', 'A latte, please.', 'What size would you like?', 'A medium, please.', 'For here or to go?', 'To go, thanks!', 'That will be four dollars.', 'Here you go.'],
    settings: { font: 'Lora', size: 51, accent: '#ffd397', steps: true, spacing: 1.85 },
  },
  {
    name: 'Travel English', scene: 'voyage',
    lines: ['Where is the check-in desk?', 'Do you have your passport?', 'May I have a window seat?', 'Which gate do I need?', 'When does boarding start?', 'Is the flight on time?'],
    settings: { font: 'Montserrat', size: 46, accent: '#ffe99d', dim: 29, speed: 0.75 },
  },
  {
    name: 'Short Stories', scene: 'glade',
    lines: ['Mia found a tiny key.', 'It lay under an old tree.', 'The tree had a little door.', 'She turned the key slowly.', 'A golden light appeared.', 'A small voice whispered,', '“We’ve been waiting for you.”'],
    settings: { font: 'Lora', size: 47, dim: 28, speed: 0.75, accent: '#c8ffad', italic: true },
  },
  {
    name: 'Motivation', scene: 'moonlight',
    lines: ['Learning takes time.', 'Every word is a step.', 'Mistakes help you grow.', 'Speak a little every day.', 'Listen with curiosity.', 'Your voice matters.'],
    settings: { font: 'Poppins', size: 50, accent: '#ffb9ed', spacing: 1.85 },
  },
  {
    name: 'Business English', scene: 'metropolis',
    lines: ['Thanks for joining us.', "Let's get started.", 'Could you share your screen?', 'Let me clarify one point.', 'What are our next steps?', "I'll send a summary today."],
    settings: { font: 'Inter', accent: '#8deaff', dim: 33, steps: true },
  },
    {
    name: 'English Idioms',
    scene: 'bloom',
    lines: [
      'Break the ice — चुप्पी तोड़ना | Start a conversation',
      'Ex: Let’s play a game to break the ice.',
      'A piece of cake — बहुत आसान | Something very easy',
      'Ex: That quiz was a piece of cake.',
      'Once in a blue moon — कभी-कभार | Very rarely',
      'Ex: He visits us once in a blue moon.',
      'Under the weather — तबीयत ढीली | Feeling a little sick',
      'Ex: I’m feeling under the weather today.',
    ],
    settings: {
      font: 'Nunito',
      size: 36,
      hindiSize: 30,
      spacing: 1.65,
      dim: 38,
      accent: '#ffe0f2',
      layoutMode: 'list',
      itemsPerSlide: 2,
      color: '#fbf7f0',
    },
  },
,
  {
    name: 'Night Story', scene: 'moonlight',
    lines: [
      'रात के बारह बज रहे थे। | It was twelve at night.',
      'सड़क पूरी तरह सुनसान थी। | The street was completely empty.',
      'अचानक एक आवाज़ आई। | Suddenly, a sound came.',
      'मैंने पीछे मुड़कर देखा। | I turned around and looked.',
      'वहाँ कोई नहीं था। | Nobody was there.',
      'हिम्मत कभी मत हारो। | Moral: Never lose courage.',
    ],
    settings: { font: 'Lora', size: 43, hindiSize: 38, repeatPause: 1.5, color: '#fbf7f0', accent: '#ffd9a8', ctaEnabled: true, ctaKeyword: 'STORIES' },
  },
  {
    name: 'Grammar Rules', scene: 'metropolis',
    lines: [
      'Been vs Being — फर्क समझो! | Been vs Being — Understand the difference!',
      'Been = अब तक का अनुभव | Been = Experience up to now',
      'I have been to Delhi. | मैं दिल्ली जा चुका/चुकी हूँ।',
      'Being = अभी का व्यवहार | Being = Temporary behavior right now',
      'He is being polite today. | वह आज विनम्र बन रहा है।',
    ],
    settings: { font: 'Montserrat', size: 42, hindiSize: 38, steps: true, accent: '#ffd9a8', ctaEnabled: true, ctaKeyword: 'BEEN' },
  },
  {
    name: 'CTA End Card', scene: 'glade',
    lines: [
      'आज के 5 ज़रूरी वाक्य | 5 Essential Sentences Today',
      'मेरी बात मानो। | Take my word for it.',
      'यह मेरे बस की बात नहीं। | It’s beyond me.',
      'चलो मान लेते हैं। | Let’s say so.',
      'मुझे गलत मत समझना। | Don’t get me wrong.',
    ],
    settings: { scene: 'solid', background: '#3e8682', color: '#fbf7f0', accent: '#ffd9a8', font: 'Montserrat', hindiFont: 'Noto Sans Devanagari', layoutMode: 'list', ctaEnabled: true, ctaKeyword: 'PDF' },
  },
  {
    name: 'Morning Greetings', scene: 'twilight', lines: DEFAULT_LESSON.text.split('\n'),
  },
];

export function lessonFromTemplate(template: Template, previous: Lesson): Lesson {
  return {
    ...DEFAULT_LESSON,
    scene: template.scene, text: template.lines.join('\n'),
    ...template.settings,
    ratio: previous.ratio, handle: previous.handle, watermark: previous.watermark,
  };
}
