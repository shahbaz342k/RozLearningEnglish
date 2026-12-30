import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCorrectionMarker, stripCorrectionMarkers } from './corrections';

test('parses incorrect and correct script prefixes while removing them from spoken text', () => {
  assert.deepEqual(parseCorrectionMarker('❌ Wrong: I am agree'), {
    text: 'I am agree',
    kind: 'wrong',
  });
  assert.deepEqual(parseCorrectionMarker('[correct] I agree ✅'), {
    text: 'I agree',
    kind: 'correct',
  });
});

test('leaves unmarked lines unchanged', () => {
  assert.deepEqual(parseCorrectionMarker('I agree with you.'), {
    text: 'I agree with you.',
    kind: undefined,
  });
});

test('strips markers from the text sent for voiceover alignment, including paired lines', () => {
  assert.equal(stripCorrectionMarkers('❌ Wrong: I am agree'), 'I am agree');
  assert.equal(stripCorrectionMarkers('Wrong: I am agree | Correct: I agree'), 'I am agree | I agree');
});
