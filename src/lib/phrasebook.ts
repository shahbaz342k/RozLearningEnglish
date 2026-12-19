import type { WritingRequest } from './studio';

// These are local lesson starters, not AI responses. Keep them useful without an API key.
const conversations: [RegExp, string[]][] = [
  [/coffee|café|cafe|latte|tea shop/i, [
    'Welcome! What can I get you?', "I'd like a coffee, please.", 'Would you like milk?', 'Just a little, thanks.', 'For here or to go?', 'For here, please.', 'That will be three dollars.', 'Can I pay by card?', 'Of course. Tap right here.', 'Thank you very much.', 'Your coffee is ready.', 'It smells wonderful!',
  ]],
  [/restaurant|order|dinner|lunch|food|breakfast|menu/i, [
    'Do you have a table for two?', 'Yes, right this way.', 'May I see the menu?', 'Of course. Here you are.', 'What do you recommend?', 'The vegetable soup is great.', "I'll have the soup, please.", 'What would you like to drink?', 'Just water, thanks.', 'How was your meal?', 'Delicious! May I have the bill?', 'Of course. Here you go.',
  ]],
  [/interview|hiring|apply for|new job/i, [
    'Tell me about yourself.', 'I work in customer service.', 'What do you enjoy about it?', 'I love helping people.', 'Why do you want this job?', "I'd like to lead a team.", 'What is your greatest strength?', 'I stay calm under pressure.', 'Can you give me an example?', 'I often help upset customers.', 'When could you start?', 'I could start next Monday.',
  ]],
  [/airport|travel|flight|plane|passport|abroad|vacation|trip/i, [
    'Where are you flying today?', "I'm going to London.", 'May I see your passport?', 'Of course. Here it is.', 'Are you checking any bags?', 'Yes, just this suitcase.', 'Would you like a window seat?', 'Yes, please.', 'Here is your boarding pass.', 'Which gate should I go to?', 'Gate twelve, on your left.', 'Thank you for your help!',
  ]],
  [/shop|store|clothes|market|buy|price/i, [
    'Can I help you?', "I'm looking for a jacket.", 'What size do you need?', 'A medium, please.', 'How about this blue one?', 'May I try it on?', 'Sure. The mirror is over there.', 'It fits! How much is it?', "It's thirty dollars.", "I'll take it, thanks.", 'Would you like a bag?', 'No, thank you.',
  ]],
  [/hotel|reservation|check[ -]?in|room/i, [
    'Welcome to the hotel.', 'I have a reservation.', 'May I have your name?', 'My name is Alex Lee.', 'How long are you staying?', 'Three nights.', 'Your room is on floor five.', 'Is breakfast included?', 'Yes, from seven to ten.', 'Where is the elevator?', 'Just around the corner.', 'Thanks for your help.',
  ]],
  [/routine|day in|morning|wake up|daily life|habit/i, [
    'What time do you wake up?', 'I wake up at seven.', 'What do you do first?', 'I make my bed.', 'Do you eat breakfast at home?', 'Yes, I have toast and fruit.', 'How do you get to work?', 'I take the bus.', 'When do you get back?', 'I get home around six.', 'What do you do in the evening?', 'I read before bed.',
  ]],
  [/business|office|meeting|work|client/i, [
    'Do you have a minute?', 'Sure. What do you need?', 'Can we move our meeting?', 'What time works for you?', 'How about two o’clock?', 'That works for me.', 'Should we invite the team?', 'Yes, good idea.', 'Can you send the agenda?', "I'll send it right away.", 'Thanks for being flexible.', 'No problem. See you at two!',
  ]],
  [/hello|introduc|greet|friend|small talk|meeting someone|everyday|daily conversation/i, [
    "Hi, I'm Sam. What's your name?", "I'm Taylor. Nice to meet you.", 'Where are you from?', "I'm from Toronto.", 'Is this your first class?', 'Yes. How about you?', 'I joined last week.', 'Do you like it so far?', 'Yes, everyone is friendly.', 'Want to practice together?', "I'd love to!", 'Great! Let’s get started.',
  ]],
  [/english|speaking|speak|motivat|confidence|learning|pronunciation|grammar|study/i, [
    'How do you practice English?', 'I listen to short stories.', 'Do you read out loud?', 'Yes, for ten minutes a day.', 'What if you make a mistake?', 'I try the sentence again.', 'Do you learn new words?', 'I write three down each day.', 'How do you remember them?', 'I use them in a conversation.', 'Can we practice together?', 'Of course! Let’s start now.',
  ]],
];

export function starterScript(input: WritingRequest) {
  const { style, level, length } = input;
  const subject = input.topic.replace(/[.?!]+$/, '').trim().split(/\s+/).slice(0, 9).join(' ');
  const simple = level === 'Beginner';
  const advanced = level === 'Advanced';
  const matched = conversations.find(([pattern]) => pattern.test(input.topic))?.[1];
  let lines: string[];
  if (style === '10 sentences + Hindi') {
    lines = [
      `आज का विषय: ${subject} | Today’s topic: ${subject}.`,
      'कृपया मेरी बात ध्यान से सुनो। | Please listen to me carefully.',
      'क्या आप इसे दोहरा सकते/सकती हैं? | Could you repeat that, please?',
      'मुझे थोड़ा समय चाहिए। | I need a little time.',
      'यह बहुत ज़रूरी है। | This is very important.',
      'आप बिल्कुल सही कह रहे हैं। | You are absolutely right.',
      'मुझे समझ नहीं आया। | I didn’t understand that.',
      'क्या मैं आपकी मदद कर सकता/सकती हूँ? | Can I help you with something?',
      'चलो इसे फिर से करते हैं। | Let’s do it again.',
      'बहुत बढ़िया काम किया! | Great job on that!',
    ];
  } else if (style === 'A:B conversation (10)') {
    lines = [
      `A: Excuse me, can we talk about ${subject}?`,
      'B: Sure! I have a few minutes right now.',
      'A: How should I start?',
      'B: Keep your sentences short and clear.',
      'A: What if I make a mistake?',
      'B: Don’t worry, mistakes help you learn.',
      'A: Should I practice every day?',
      'B: Yes, even five minutes makes a difference.',
      'A: Thank you so much for the advice!',
      'B: You’re welcome! Keep going.',
    ];
  } else if (style === 'Hindi → English story') {
    lines = [
      `रोहन को ${subject} से डर लगता था। | Rohan used to be afraid of ${subject}.`,
      'वह रोज़ बोलने से कतराता था। | He avoided speaking every day.',
      'एक दिन उसने छोटे वाक्य शुरू किए। | One day, he started with short sentences.',
      'वह आईने के सामने अभ्यास करता था। | He practiced in front of the mirror.',
      'धीरे-धीरे उसका डर कम हो गया। | Slowly, his fear disappeared.',
      'अब वह आत्मविश्वास से बोलता है। | Now he speaks with confidence.',
      'सीख: रोज़ थोड़ा अभ्यास बड़ी जीत दिलाता है। | Moral: Small daily practice brings big wins.',
    ];
  } else if (style === 'Grammar doubt: X vs Y') {
    lines = [
      `${subject} — फर्क समझो! | ${subject} — Understand the difference!`,
      'Rule 1: पहला रूप समय या अनुभव बताता है। | Rule 1: The first form shows experience or duration.',
      'Rule 2: दूसरा रूप अभी की स्थिति बताता है। | Rule 2: The second form shows current action.',
      'I have been here since morning. | मैं सुबह से यहाँ हूँ।',
      'He is being very helpful today. | वह आज बहुत मददगार बन रहा है।',
      'गलती से बचो, रोज़ अभ्यास करो। | Avoid mistakes, practice daily.',
    ];
  } else if (style === 'Hook ideas (5)') {
    lines = [
      `${subject} में 90% लोग ये गलती करते हैं — सही तरीका जानो!`,
      `${subject} बोलने में अटकते हो? ये 5 वाक्य रट लो!`,
      `Stop using basic English for ${subject} — say this instead!`,
      `${subject}: Hindi से English बोलना आज से आसान!`,
      `Sirf 30 seconds mein ${subject} ka confusion khatam!`,
    ];
  } else if (style === 'Speaking prompts') {
    lines = [
      `Today's topic: ${subject}.`, simple ? 'What do you know about it?' : 'How would you describe it to a friend?',
      'Name three related words.', 'Use one in a sentence.', 'Tell us about your experience.', 'What did you learn?',
      advanced ? 'What do people often misunderstand?' : 'What surprised you?', 'What was difficult?', 'How did you feel?',
      'What would you do differently?', 'What advice would you give?', 'Now ask your partner a question.',
    ];
  } else if (style === 'Mini story') {
    lines = [
      'Mia joined a new English class.', `The topic was ${subject}.`, simple ? 'She felt a little shy.' : 'At first, Mia hesitated to speak.',
      'Then she remembered a story.', 'She told it in her own words.', 'Her classmates smiled.', 'One student raised his hand.',
      '“Can you tell us more?”', 'Mia took a deep breath.', 'This time, the words came easily.', 'She had found her voice.',
      advanced ? 'Confidence grows through practice.' : 'Now she speaks every day.',
    ];
  } else if (style === 'Useful phrases') {
    lines = matched ? [
      ...matched.filter((_, index) => index % 2 === 0), ...matched.filter((_, index) => index % 2 === 1),
    ] : [
      `Let's talk about ${subject}.`, 'Can you explain that?', 'Could you give me an example?', 'Let me think for a moment.',
      "Here's what I think.", 'I agree with you.', 'I see your point.', 'May I add something?', 'That reminds me of a story.',
      'Could you say that again?', 'That makes sense now.', 'Thank you for explaining.',
    ];
  } else {
    lines = matched || [
      `Let's talk about ${subject}.`, 'Sure! What would you like to know?', 'When did you first hear about it?', 'A friend told me last week.',
      'What did you think?', 'I wanted to learn more.', 'Where did you look for information?', 'I found a book at the library.',
      'Did it answer your questions?', 'Yes, the examples were helpful.', 'Could you share it with me?', 'Of course! I’ll bring it tomorrow.',
    ];
  }
  if (!simple && (style === 'Useful phrases' || style === 'Conversation')) {
    const alternatives: Record<string, [string, string]> = {
      'Where are you flying today?': ['Where are you headed today?', 'What’s your final destination today?'],
      'May I see your passport?': ['Could I see your passport, please?', 'Would you mind showing me your passport?'],
      'Do you have a table for two?': ['Could we get a table for two?', 'Would you happen to have a table for two?'],
      'Tell me about yourself.': ['Could you tell me about yourself?', 'Could you walk me through your experience?'],
      'I love helping people.': ['I enjoy finding practical solutions.', 'I find resolving tricky issues rewarding.'],
      'Would you like milk?': ['Would you like some milk in that?', 'Do you have a preference for milk?'],
      'Can I help you?': ['Is there anything I can help with?', 'Are you looking for anything in particular?'],
      'I have a reservation.': ['I have a room booked for tonight.', 'I’d like to check in for a three-night stay.'],
      'What time do you wake up?': ['When do you usually wake up?', 'How early do you tend to wake up?'],
      'Do you have a minute?': ['Do you have a moment to talk?', 'Could I borrow a minute of your time?'],
      'Where are you from?': ['Where did you grow up?', 'Where did you spend your childhood?'],
      'How do you practice English?': ['How do you work on your English?', 'How do you keep your English skills sharp?'],
      'What did you think?': ['What was your first impression?', 'What struck you most about it?'],
      'Can you explain that?': ['Could you go over that again?', 'Could you elaborate on that point?'],
    };
    lines = lines.map((line) => alternatives[line]?.[advanced ? 1 : 0] ?? line);
  }
  return lines.slice(0, length).join('\n');
}
