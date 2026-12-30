import { z } from 'zod';
import { stripCorrectionMarkers } from './corrections';
import { MAX_ALIGNMENT_AUDIO } from './studio';

export const alignmentResponseSchema = z.object({
  lines: z.array(z.object({
    line_id: z.number().int(),
    start: z.number().nullable(),
    end: z.number().nullable(),
    found: z.boolean(),
    spoken_text: z.string(),
    confidence: z.number(),
  })).max(100),
  unmatched_segments: z.array(z.object({
    start: z.number(),
    end: z.number(),
    note: z.string(),
  })).max(100),
});

export type AlignmentResultLine = {
  clipId?: string;
  lineId: number;
  start: number;
  end: number;
  captionText: string;
  needsCheck: boolean;
  found: boolean;
  spokenText: string;
  confidence: number;
};

export type AlignmentInputLine = { id: number; lineId: number; text: string };
export type TimelineDragMode = 'move' | 'start' | 'end';

export function adjustAlignmentTiming(
  line: Pick<AlignmentResultLine, 'start' | 'end'>,
  mode: TimelineDragMode,
  delta: number,
  previousEnd: number,
  nextStart: number,
  duration: number,
) {
  const minimumLength = 0.1;
  if (mode === 'move') {
    const length = line.end - line.start;
    const start = Math.max(previousEnd, Math.min(line.start + delta, Math.min(nextStart, duration) - length));
    return { start, end: start + length };
  }
  if (mode === 'start') {
    return { start: Math.max(previousEnd, Math.min(line.start + delta, line.end - minimumLength)), end: line.end };
  }
  return { start: line.start, end: Math.min(Math.min(nextStart, duration), Math.max(line.end + delta, line.start + minimumLength)) };
}

export function scriptLines(text: string): AlignmentInputLine[] {
  return text.split(/\r?\n/).flatMap((raw, lineId) => {
    const value = stripCorrectionMarkers(raw);
    return value ? [{ id: lineId + 1, lineId, text: value }] : [];
  });
}

export function normalizeAlignment(
  requested: AlignmentInputLine[],
  response: unknown,
  audioDuration: number,
): AlignmentResultLine[] {
  const parsed = alignmentResponseSchema.safeParse(response);
  const responseById = new Map<number, z.infer<typeof alignmentResponseSchema>['lines']>();
  if (parsed.success) {
    for (const result of parsed.data.lines) {
      responseById.set(result.line_id, [...(responseById.get(result.line_id) ?? []), result]);
    }
  }

  const items = requested.map((line) => {
    const matches = responseById.get(line.id) ?? [];
    const match = matches.length === 1 ? matches[0] : undefined;
    return {
      lineId: line.lineId,
      candidate: match,
      valid: Boolean(
        match?.found &&
        match.start !== null && match.end !== null &&
        Number.isFinite(match.start) && Number.isFinite(match.end) &&
        match.start >= 0 && match.end > match.start &&
        match.start < audioDuration && match.end <= audioDuration + 0.5,
      ),
    };
  });

  let previousEnd = 0;
  for (const item of items) {
    const { candidate } = item;
    if (!item.valid || !candidate || candidate.start === null || candidate.end === null || candidate.start < previousEnd) {
      item.valid = false;
      continue;
    }
    previousEnd = candidate.end;
  }

  // If a valid anchor leaves no room for one of its neighboring fallback lines,
  // discard that anchor so the missing run can be distributed without overlap.
  let changed = true;
  while (changed) {
    changed = false;
    let leftEnd = 0;
    for (let index = 0; index < items.length;) {
      if (items[index].valid) {
        leftEnd = items[index].candidate!.end!;
        index++;
        continue;
      }
      let next = index;
      while (next < items.length && !items[next].valid) next++;
      const rightStart = next < items.length ? items[next].candidate!.start! : audioDuration;
      if (rightStart <= leftEnd) {
        if (next < items.length) items[next].valid = false;
        else if (index > 0) items[index - 1].valid = false;
        changed = true;
        break;
      }
      index = next;
    }
  }

  const result: AlignmentResultLine[] = new Array(items.length);
  let index = 0;
  let leftEnd = 0;
  while (index < items.length) {
    if (items[index].valid) {
      const candidate = items[index].candidate!;
      result[index] = {
        clipId: `line-${items[index].lineId}`,
        lineId: items[index].lineId,
        start: candidate.start!,
        end: candidate.end!,
        captionText: '',
        needsCheck: false,
        found: true,
        spokenText: candidate.spoken_text,
        confidence: Math.min(1, Math.max(0, candidate.confidence)),
      };
      leftEnd = candidate.end!;
      index++;
      continue;
    }
    const first = index;
    while (index < items.length && !items[index].valid) index++;
    const rightStart = index < items.length ? items[index].candidate!.start! : audioDuration;
    const count = index - first;
    const step = (rightStart - leftEnd) / count;
    for (let offset = 0; offset < count; offset++) {
      result[first + offset] = {
        clipId: `line-${items[first + offset].lineId}`,
        lineId: items[first + offset].lineId,
        start: leftEnd + step * offset,
        end: leftEnd + step * (offset + 1),
        captionText: '',
        needsCheck: true,
        found: false,
        spokenText: items[first + offset].candidate?.spoken_text ?? '',
        confidence: 0,
      };
    }
    leftEnd = rightStart;
  }

  return result;
}

export function areTimingsValid(lines: AlignmentResultLine[], duration: number) {
  let previousEnd = 0;
  return lines.every((line) => {
    const valid = Number.isFinite(line.start) && Number.isFinite(line.end) &&
      line.start >= previousEnd && line.end > line.start && line.end <= duration + 0.5;
    previousEnd = line.end;
    return valid;
  });
}

export function splitAlignmentClip(lines: AlignmentResultLine[], index: number, at: number) {
  const line = lines[index];
  if (!line || at <= line.start + 0.1 || at >= line.end - 0.1) return null;
  const baseId = (line.clipId ?? `line-${line.lineId}`).slice(0, 40);
  const splitId = Math.round(at * 10);
  const first: AlignmentResultLine = {
    ...line,
    clipId: `${baseId}-${splitId}-a`,
    end: at,
  };
  const second: AlignmentResultLine = {
    ...line,
    clipId: `${baseId}-${splitId}-b`,
    start: at,
  };
  return [...lines.slice(0, index), first, second, ...lines.slice(index + 1)];
}

export function mergeAlignmentClipWithPrevious(lines: AlignmentResultLine[], index: number) {
  const previous = lines[index - 1];
  const current = lines[index];
  if (!previous || !current || previous.lineId !== current.lineId) return null;
  const merged: AlignmentResultLine = {
    ...previous,
    end: current.end,
    captionText: previous.captionText || current.captionText,
    needsCheck: previous.needsCheck || current.needsCheck,
    found: previous.found && current.found,
    confidence: Math.min(previous.confidence, current.confidence),
  };
  return [...lines.slice(0, index - 1), merged, ...lines.slice(index + 1)];
}

export function alignmentAudioError(duration: number) {
  return duration > MAX_ALIGNMENT_AUDIO
    ? 'Auto-sync currently supports recordings up to 2 minutes. Trim the voiceover and upload it again.'
    : undefined;
}
