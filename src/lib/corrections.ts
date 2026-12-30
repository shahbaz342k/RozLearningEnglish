export type CorrectionKind = 'wrong' | 'correct';

export function parseCorrectionMarker(value: string): { text: string; kind?: CorrectionKind } {
  let text = value.trim();
  let kind: CorrectionKind | undefined;
  const prefix = text.match(/^(?:❌\s*)?(?:\[wrong\]\s*[:\-]?\s*|(?:wrong|incorrect)\s*[:\-]\s*)/i);
  if (prefix) {
    kind = 'wrong';
    text = text.slice(prefix[0].length);
  } else {
    const correctPrefix = text.match(/^(?:✅\s*)?(?:\[correct\]\s*[:\-]?\s*|correct\s*[:\-]\s*)/i);
    if (correctPrefix) {
      kind = 'correct';
      text = text.slice(correctPrefix[0].length);
    } else if (/^(?:❌|✗|✘)\s*/u.test(text)) {
      kind = 'wrong';
      text = text.replace(/^(?:❌|✗|✘)\s*/u, '');
    } else if (/^✅\s*/u.test(text)) {
      kind = 'correct';
      text = text.replace(/^✅\s*/u, '');
    }
  }

  if (kind === 'wrong') text = text.replace(/\s*(?:❌|✗|✘)\s*$/u, '');
  if (kind === 'correct') text = text.replace(/\s*✅\s*$/u, '');
  return { text: text.trim(), kind };
}

export function stripCorrectionMarkers(value: string) {
  return value.split('|').map((part) => {
    const speaker = part.match(/^([AB]\s*:\s*)/i);
    const prefix = speaker?.[0] ?? '';
    return `${prefix}${parseCorrectionMarker(part.slice(prefix.length)).text}`;
  }).join(' | ').trim();
}
