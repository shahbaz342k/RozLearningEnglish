import assert from 'node:assert/strict';
import test from 'node:test';
import { adjustAlignmentTiming, areTimingsValid, mergeAlignmentClipWithPrevious, normalizeAlignment, scriptLines, splitAlignmentClip } from './alignment';

const sampleScript = [
  'रात के बारह बज रहे थे। | It was twelve at night.',
  'सड़क बिल्कुल खाली थी। | The street was completely empty.',
  'मीरा घर लौट रही थी। | Meera was returning home.',
  'उसने एक आवाज़ सुनी। | She heard a sound.',
  'उसने पीछे मुड़कर देखा। | She looked back.',
  'वहाँ कोई नहीं था। | Nobody was there.',
  'वह तेज़ चलने लगी। | She started walking faster.',
  'उसका फोन बजा। | Her phone rang.',
  'उसकी दोस्त ने फोन किया था। | Her friend had called.',
  'मीरा ने राहत की साँस ली। | Meera felt relieved.',
  'वह सुरक्षित घर पहुँच गई। | She reached home safely.',
  'उसने दरवाज़ा बंद किया। | She closed the door.',
  'फिर उसने पानी पिया। | Then she drank some water.',
  'रात शांत हो गई। | The night became quiet.',
  'सुबह वह जल्दी उठी। | She woke up early.',
  'उसने अपनी कहानी लिखी। | She wrote her story.',
  'उसकी दोस्त हँसने लगी। | Her friend started laughing.',
  'दोनों ने चाय पी। | They had tea together.',
  'मीरा अब बिल्कुल ठीक थी। | Meera was completely fine now.',
  'और यह कहानी यादगार बन गई। | And the story became memorable.',
].join('\n');

test('preserves physical script line IDs when blank lines are skipped', () => {
  assert.deepEqual(scriptLines('First\n\nदूसरा | Second'), [
    { id: 1, lineId: 0, text: 'First' },
    { id: 3, lineId: 2, text: 'दूसरा | Second' },
  ]);
});

test('keeps correction labels out of the script sent to voice alignment', () => {
  assert.deepEqual(scriptLines('❌ Wrong: I am agree\n✅ Correct: I agree').map(({ id, text }) => [id, text]), [
    [1, 'I am agree'],
    [2, 'I agree'],
  ]);
});

test('fills a missing line in a 20-line, 60-second alignment without overlaps', () => {
  const requested = scriptLines(sampleScript);
  const response = {
    lines: requested.map(({ id }) => ({
      line_id: id,
      start: (id - 1) * 3,
      end: (id - 1) * 3 + 2.2,
      found: id !== 11,
      spoken_text: id === 11 ? '' : `spoken line ${id}`,
      confidence: id === 11 ? 0 : 0.96,
    })),
    unmatched_segments: [{ start: 0, end: 1, note: 'Opening intro' }],
  };
  const result = normalizeAlignment(requested, response, 60);
  assert.equal(result.length, 20);
  assert.equal(result.filter((line) => line.found).length, 19);
  assert.deepEqual(result.filter((line) => line.needsCheck).map((line) => line.lineId), [10]);
  assert.equal(result[10].start, 29.2);
  assert.equal(result[10].end, 33);
  assert.equal(areTimingsValid(result, 60), true);
});

test('falls back to a safe evenly distributed timeline for malformed model data', () => {
  const requested = scriptLines('One\nTwo\nThree');
  const result = normalizeAlignment(requested, { lines: 'unexpected' }, 60);
  assert.deepEqual(result.map(({ start, end, needsCheck }) => [start, end, needsCheck]), [
    [0, 20, true],
    [20, 40, true],
    [40, 60, true],
  ]);
  assert.equal(areTimingsValid(result, 60), true);
});

test('marks overlapping model timings for review and redistributes the gap', () => {
  const requested = scriptLines('One\nTwo\nThree\nFour');
  const result = normalizeAlignment(requested, {
    lines: [
      { line_id: 1, start: 0, end: 2, found: true, spoken_text: 'One', confidence: 0.9 },
      { line_id: 2, start: 1.5, end: 3, found: true, spoken_text: 'Two', confidence: 0.9 },
      { line_id: 3, start: 4, end: 5, found: true, spoken_text: 'Three', confidence: 0.9 },
      { line_id: 4, start: 9, end: 10, found: true, spoken_text: 'Four', confidence: 0.9 },
    ],
    unmatched_segments: [],
  }, 10);
  assert.deepEqual(result.filter((line) => line.needsCheck).map((line) => line.lineId), [1]);
  assert.deepEqual([result[1].start, result[1].end], [2, 4]);
  assert.equal(areTimingsValid(result, 10), true);
});

test('clamps timeline clip drags to adjacent lines and the audio bounds', () => {
  const clip = { start: 5.2, end: 7.1 };
  const moved = adjustAlignmentTiming(clip, 'move', 20, 4, 9, 12);
  assert.ok(Math.abs(moved.start - 7.1) < 1e-9);
  assert.equal(moved.end, 9);
  assert.deepEqual(adjustAlignmentTiming(clip, 'start', 10, 4, 9, 12), { start: 7, end: 7.1 });
  assert.deepEqual(adjustAlignmentTiming(clip, 'end', -10, 4, 9, 12), { start: 5.2, end: 5.3 });
});

test('splits a clip at an interior time into adjacent uniquely identified clips', () => {
  const original = normalizeAlignment(scriptLines('First'), { lines: [] }, 10);
  const split = splitAlignmentClip(original, 0, 4.25);
  assert.ok(split);
  assert.deepEqual(split.map(({ start, end }) => [start, end]), [[0, 4.25], [4.25, 10]]);
  assert.notEqual(split[0].clipId, split[1].clipId);
  assert.equal(areTimingsValid(split, 10), true);
  assert.equal(splitAlignmentClip(original, 0, 0.05), null);
});

test('merges adjacent clips only when they belong to the same script line', () => {
  const original = normalizeAlignment(scriptLines('First\nSecond'), { lines: [] }, 10);
  const split = splitAlignmentClip(original, 0, 2);
  assert.ok(split);
  const merged = mergeAlignmentClipWithPrevious(split, 1);
  assert.ok(merged);
  assert.equal(merged.length, 2);
  assert.deepEqual([merged[0].start, merged[0].end], [0, 5]);
  assert.equal(mergeAlignmentClipWithPrevious(original, 1), null);
});
