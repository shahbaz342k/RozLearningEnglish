import { clamp, hasDevanagari, isVertical, type Lesson } from './studio';
import { parseCorrectionMarker, type CorrectionKind } from './corrections';

export type SourceImage = CanvasImageSource & { width: number; height: number };
export type LessonRenderer = ReturnType<typeof makeRenderer>;

export function textFont(lesson: Lesson, size: number) {
  return `${lesson.italic ? 'italic ' : ''}${lesson.bold ? 700 : 400} ${size}px "${lesson.font}", "Noto Sans Devanagari", "Kohinoor Devanagari", sans-serif`;
}

export function hindiTextFont(lesson: Lesson, size: number) {
  const family = lesson.hindiFont || 'Noto Sans Devanagari';
  return `${lesson.italic ? 'italic ' : ''}${lesson.bold ? 700 : 400} ${size}px "${family}", "Kohinoor Devanagari", "Devanagari Sangam MN", sans-serif`;
}

function mix(a: string, b: string, fraction: number) {
  if (fraction === 0) return a;
  if (fraction === 1) return b;
  const channels = [1, 3, 5].map((i) => {
    const from = parseInt(a.slice(i, i + 2), 16);
    return Math.round(from + (parseInt(b.slice(i, i + 2), 16) - from) * fraction);
  });
  return `rgb(${channels.join(',')})`;
}

function drawBackground(canvas: HTMLCanvasElement, source: SourceImage | null, lesson: Lesson) {
  const { width, height } = canvas;
  const context = canvas.getContext('2d')!;
  const palettes: Partial<Record<Lesson['scene'], [string, string]>> = {
    twilight: ['#f29a70', '#20203d'],
    coast: ['#59d2d3', '#164f83'],
    cafe: ['#bd815c', '#38283d'],
    voyage: ['#8bbde8', '#55527f'],
    glade: ['#6baf81', '#173b43'],
    moonlight: ['#4959a0', '#10162f'],
    metropolis: ['#f07894', '#24244d'],
    bloom: ['#f6a4b9', '#633c69'],
  };
  const palette = !source && lesson.scene !== 'solid' && lesson.scene !== 'upload'
    ? palettes[lesson.scene]
    : undefined;
  if (palette) {
    const gradient = context.createLinearGradient(0, 0, width * 0.85, height);
    gradient.addColorStop(0, palette[0]);
    gradient.addColorStop(1, palette[1]);
    context.fillStyle = gradient;
  } else {
    context.fillStyle = lesson.background;
  }
  context.fillRect(0, 0, width, height);
  if (source && source.width && source.height) {
    const scale = Math.max(width / source.width, height / source.height);
    const w = source.width * scale;
    const h = source.height * scale;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, (width - w) / 2, (height - h) / 2, w, h);
    context.fillStyle = `rgba(6, 5, 29, ${lesson.dim / 100})`;
    context.fillRect(0, 0, width, height);
  }
  if (!lesson.watermark || !lesson.handle.trim()) return;
  context.save();
  const unit = Math.min(width / 1024, height / 576) * (width < height ? 1.48 : 1);
  const fontSize = 19 * unit;
  const text = lesson.handle.trim();
  context.font = `600 ${fontSize}px "Inter"`;
  const labelWidth = context.measureText(text).width;
  const x = (width - labelWidth - 36 * unit) / 2;
  const y = height * 0.92;
  context.shadowColor = 'rgba(0, 0, 0, 0.5)';
  context.shadowBlur = 6 * unit;
  context.shadowOffsetY = 1.5 * unit;
  context.fillStyle = context.strokeStyle = 'rgba(255,255,255,0.94)';
  context.lineWidth = unit * 3.1;
  context.lineCap = 'round';
  context.beginPath();
  [5, 14, 22, 11, 6].forEach((height, i) => {
    const lineX = x + unit * (i * 5.3 + 2);
    context.moveTo(lineX, y - height * unit / 2);
    context.lineTo(lineX, y + height * unit / 2);
  });
  context.stroke();
  context.fillText(text, x + 36 * unit, y + fontSize * 0.34);
  context.restore();
}

interface ParsedItem {
  text: string;
  line: number;
  lang: 'en' | 'hi';
  speaker?: 'A' | 'B';
  isPairHindi: boolean;
  correction?: CorrectionKind;
}

interface MeasuredRow {
  text: string;
  width: number;
  line: number;
  lang: 'en' | 'hi';
  font: string;
  size: number;
  speaker?: 'A' | 'B';
  isPairHindi: boolean;
  correction?: CorrectionKind;
}

function parseLines(text: string): ParsedItem[] {
  const items: ParsedItem[] = [];
  text.split(/\r?\n/).forEach((raw, line) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const pipe = trimmed.indexOf('|');
    if (pipe > 0 && pipe < trimmed.length - 1) {
      let left = trimmed.slice(0, pipe).trim();
      let right = trimmed.slice(pipe + 1).trim();
      const spkMatch = left.match(/^([AB])\s*:\s*(.*)$/);
      const speaker = spkMatch ? (spkMatch[1] as 'A' | 'B') : undefined;
      if (spkMatch) left = spkMatch[2].trim();
      const rightSpk = right.match(/^([AB])\s*:\s*(.*)$/);
      if (rightSpk) right = rightSpk[2].trim();
      const parsedLeft = parseCorrectionMarker(left);
      const parsedRight = parseCorrectionMarker(right);
      if (parsedLeft.text) {
        items.push({
          text: speaker ? `${speaker}: ${parsedLeft.text}` : parsedLeft.text,
          line,
          lang: hasDevanagari(parsedLeft.text) ? 'hi' : 'en',
          speaker,
          isPairHindi: true,
          correction: parsedLeft.kind,
        });
      }
      if (parsedRight.text) {
        items.push({
          text: speaker ? `${speaker}: ${parsedRight.text}` : parsedRight.text,
          line,
          lang: hasDevanagari(parsedRight.text) ? 'hi' : 'en',
          speaker,
          isPairHindi: false,
          correction: parsedRight.kind,
        });
      }
      return;
    }
    const spkMatch = trimmed.match(/^([AB])\s*:\s*(.+)$/);
    const speaker = spkMatch ? (spkMatch[1] as 'A' | 'B') : undefined;
    const parsed = parseCorrectionMarker(speaker ? spkMatch![2] : trimmed);
    items.push({
      text: speaker ? `${speaker}: ${parsed.text}` : parsed.text,
      line,
      lang: hasDevanagari(parsed.text) ? 'hi' : 'en',
      speaker,
      isPairHindi: false,
      correction: parsed.kind,
    });
  });
  return items;
}

// Explicit line breaks take priority; wrap longer lines at words.
// Never split slash-joined gender tokens (e.g. सकता/सकती) or Devanagari clusters mid-word.
function measureRows(context: CanvasRenderingContext2D, lesson: Lesson, enSize: number, hiSize: number, maxWidth: number): MeasuredRow[] {
  const rows: MeasuredRow[] = [];
  for (const item of parseLines(lesson.text)) {
    const baseSize = item.lang === 'hi' ? hiSize : enSize;
    const baseFont = item.lang === 'hi' ? hindiTextFont(lesson, baseSize) : textFont(lesson, baseSize);
    context.font = baseFont;
    const fullWidth = context.measureText(item.text).width;
    if (lesson.autoFit && fullWidth > maxWidth && fullWidth * 0.62 <= maxWidth) {
      const fitSize = Math.max(12, Math.floor(baseSize * (maxWidth / fullWidth)));
      const fitFont = item.lang === 'hi' ? hindiTextFont(lesson, fitSize) : textFont(lesson, fitSize);
      context.font = fitFont;
      rows.push({
        text: item.text,
        width: context.measureText(item.text).width,
        line: item.line,
        lang: item.lang,
        font: fitFont,
        size: fitSize,
        speaker: item.speaker,
        isPairHindi: item.isPairHindi,
        correction: item.correction,
      });
      continue;
    }
    let row = '';
    const commit = (text: string, font: string, size: number, width: number, isFirstOfItem: boolean, isLastOfItem: boolean) => {
      if (!text) return;
      rows.push({
        text,
        width,
        line: item.line,
        lang: item.lang,
        font,
        size,
        speaker: item.speaker,
        isPairHindi: item.isPairHindi && isLastOfItem,
        correction: isFirstOfItem ? item.correction : undefined,
      });
    };
    const words = item.text.split(/\s+/);
    const pending: { text: string; font: string; size: number; width: number }[] = [];
    for (const word of words) {
      context.font = baseFont;
      const next = row ? `${row} ${word}` : word;
      const nextWidth = context.measureText(next).width;
      if (nextWidth <= maxWidth) {
        row = next;
        continue;
      }
      if (row) {
        pending.push({ text: row, font: baseFont, size: baseSize, width: context.measureText(row).width });
        row = '';
      }
      const wordWidth = context.measureText(word).width;
      if (wordWidth <= maxWidth) {
        row = word;
      } else if (word.includes('/') || hasDevanagari(word)) {
        // Keep gender-slash words (सकता/सकती) & Devanagari words intact by scaling down slightly.
        const scale = clamp(maxWidth / wordWidth, 0.65, 1);
        const fitSize = Math.max(12, Math.floor(baseSize * scale));
        const fitFont = item.lang === 'hi' ? hindiTextFont(lesson, fitSize) : textFont(lesson, fitSize);
        context.font = fitFont;
        pending.push({ text: word, font: fitFont, size: fitSize, width: context.measureText(word).width });
      } else {
        for (const letter of word) {
          if (context.measureText(row + letter).width > maxWidth) {
            pending.push({ text: row, font: baseFont, size: baseSize, width: context.measureText(row).width });
            row = '';
          }
          row += letter;
        }
      }
    }
    if (row) {
      context.font = baseFont;
      pending.push({ text: row, font: baseFont, size: baseSize, width: context.measureText(row).width });
    }
    pending.forEach((p, idx) => commit(p.text, p.font, p.size, p.width, idx === 0, idx === pending.length - 1));
  }
  return rows;
}

interface ListCard {
  line: number;
  primary: string;
  secondary?: string;
  primaryLang: 'en' | 'hi';
  secondaryLang?: 'en' | 'hi';
  correction?: CorrectionKind;
}

function parseListCards(text: string): ListCard[] {
  const cards: ListCard[] = [];
  text.split(/\r?\n/).forEach((raw, line) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const pipe = trimmed.indexOf('|');
    if (pipe > 0 && pipe < trimmed.length - 1) {
      const left = trimmed.slice(0, pipe).trim();
      const right = trimmed.slice(pipe + 1).trim();
      const parsedLeft = parseCorrectionMarker(left);
      const parsedRight = parseCorrectionMarker(right);
      // In list cards, show English first (primary) and Hindi below (secondary) when Hindi | English is used.
      const leftHi = hasDevanagari(parsedLeft.text);
      const rightHi = hasDevanagari(parsedRight.text);
      if (leftHi && !rightHi) {
        cards.push({ line, primary: parsedRight.text, secondary: parsedLeft.text, primaryLang: 'en', secondaryLang: 'hi', correction: parsedRight.kind ?? parsedLeft.kind });
      } else {
        cards.push({ line, primary: parsedLeft.text, secondary: parsedRight.text, primaryLang: leftHi ? 'hi' : 'en', secondaryLang: rightHi ? 'hi' : 'en', correction: parsedLeft.kind ?? parsedRight.kind });
      }
      return;
    }
    const parsed = parseCorrectionMarker(trimmed);
    cards.push({ line, primary: parsed.text, primaryLang: hasDevanagari(parsed.text) ? 'hi' : 'en', correction: parsed.kind });
  });
  return cards;
}

/** A time-based renderer shared by browser Canvas2D and the server's Skia canvas. */
export function makeRenderer(context: CanvasRenderingContext2D, layer: HTMLCanvasElement, source: SourceImage | null, lesson: Lesson) {
  const { width, height } = layer;
  drawBackground(layer, source, lesson);
  const vertical = isVertical(lesson);
  const designWidth = { '16:9': 1024, '9:16': 600, '1:1': 800, '4:5': 720 }[lesson.ratio];
  const size = lesson.size * width / designWidth;
  const hiSize = (lesson.hindiSize ?? lesson.size) * width / designWidth;
  const gap = Math.max(size, hiSize) * lesson.spacing;
  const center = height * (lesson.watermark ? 0.485 : 0.5);
  const lineTime = 4 / lesson.speed;
  const font = textFont(lesson, size);
  context.font = font;
  const rows = measureRows(context, lesson, size, hiSize, width * (lesson.conversationMode ? 0.76 : 0.89));
  const count = rows.length;
  const offsets: number[] = [];
  let totalWidth = 0;
  for (const row of rows) {
    offsets.push(totalWidth);
    totalWidth += row.width + gap * 1.35;
  }
  totalWidth = Math.max(totalWidth, width + gap);
  const repeatPause = lesson.repeatPause ?? 0;
  const rowDur = rows.map((row) => lineTime + (row.isPairHindi ? repeatPause : 0));
  const rowStart: number[] = [];
  let verticalTotal = 0;
  for (const d of rowDur) {
    rowStart.push(verticalTotal);
    verticalTotal += d;
  }
  const isList = lesson.layoutMode === 'list';
  const listCards = isList ? parseListCards(lesson.text) : [];
  const perSlide = lesson.itemsPerSlide ?? 10;
  const slideCount = isList ? Math.max(1, Math.ceil(listCards.length / perSlide)) : 1;
  const listDuration = listCards.length ? listCards.length * lineTime : 0;
  const sign = lesson.direction === 'up' || lesson.direction === 'left' ? 1 : -1;
  const synced = lesson.useSyncedTimings && lesson.syncedLines.length > 0 && lesson.syncedAudioDuration > 0;
  const syncedLines = synced ? [...lesson.syncedLines].sort((a, b) => a.start - b.start) : [];
  const contentDuration = synced ? lesson.syncedAudioDuration : isList ? listDuration : !count ? 0 : vertical ? (count === 1 ? lineTime * 2 : verticalTotal) : Math.max(4, totalWidth / (size * 2.65)) / lesson.speed;
  const ctaDur = lesson.ctaEnabled && lesson.ctaKeyword?.trim() && contentDuration > 0 ? (lesson.ctaDuration ?? 3) : 0;
  const duration = contentDuration + ctaDur;
  const poster = isList ? 0 : vertical && count >= 3 ? (rowStart[1] ?? lineTime) : 0;
  const band = Math.min(height * 0.365, Math.max(height * 0.31, gap * 1.92));
  const fade = Math.min(height * 0.105, gap * 0.84);
  const x = lesson.align === 'center' ? width / 2 : width * (lesson.align === 'left' ? 0.06 : 0.94);
  const align = vertical ? lesson.align : 'center';

  function timingAt(time: number) {
    if (!synced) return undefined;
    let index = -1;
    for (let i = 0; i < syncedLines.length; i++) {
      if (time >= syncedLines[i].start) index = i;
      else break;
    }
    if (index < 0) return undefined;
    const line = syncedLines[index];
    const end = index + 1 < syncedLines.length ? syncedLines[index + 1].start : line.end + 0.5;
    if (time >= end) return undefined;
    return { line, index, progress: clamp((time - line.start) / Math.max(0.01, end - line.start), 0, 1) };
  }

  function positionAt(time: number) {
    if (count <= 1) return 0;
    const clamped = clamp(time, 0, Math.max(0, verticalTotal - 0.0001));
    let idx = 0;
    for (let i = 0; i < count; i++) {
      if (clamped >= rowStart[i]) idx = i;
      else break;
    }
    const localT = clamped - rowStart[idx];
    const pause = rows[idx].isPairHindi ? repeatPause : 0;
    let frac = localT <= pause ? 0 : (localT - pause) / lineTime;
    frac = clamp(frac, 0, 1);
    if (lesson.steps) {
      const t = clamp((frac - 0.7) / 0.3, 0, 1);
      frac = t * t * (3 - 2 * t);
    }
    return idx + frac;
  }

  function drawBubble(bx: number, by: number, bw: number, bh: number, radius: number, fill: string) {
    context.beginPath();
    context.roundRect(bx, by, bw, bh, radius);
    context.fillStyle = fill;
    context.fill();
  }

  function drawCorrectionBadge(kind: CorrectionKind, x: number, y: number, fontSize: number) {
    const label = kind === 'wrong' ? 'WRONG' : 'CORRECT';
    const textSize = Math.max(9, fontSize * 0.42);
    context.save();
    context.font = `700 ${textSize}px "Inter", sans-serif`;
    const iconSize = textSize * 0.8;
    const padX = textSize * 0.55;
    const gap = textSize * 0.35;
    const badgeHeight = textSize * 1.7;
    const badgeWidth = padX * 2 + iconSize + gap + context.measureText(label).width;
    context.fillStyle = kind === 'wrong' ? '#b83b48' : '#23845b';
    context.beginPath();
    context.roundRect(x, y, badgeWidth, badgeHeight, badgeHeight * 0.38);
    context.fill();
    const iconX = x + padX;
    const iconY = y + badgeHeight / 2;
    context.strokeStyle = '#ffffff';
    context.lineWidth = Math.max(1.4, textSize * 0.13);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    if (kind === 'wrong') {
      context.moveTo(iconX, iconY - iconSize * 0.35);
      context.lineTo(iconX + iconSize * 0.7, iconY + iconSize * 0.35);
      context.moveTo(iconX + iconSize * 0.7, iconY - iconSize * 0.35);
      context.lineTo(iconX, iconY + iconSize * 0.35);
    } else {
      context.moveTo(iconX, iconY);
      context.lineTo(iconX + iconSize * 0.27, iconY + iconSize * 0.3);
      context.lineTo(iconX + iconSize * 0.78, iconY - iconSize * 0.35);
    }
    context.stroke();
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    context.fillStyle = '#ffffff';
    context.fillText(label, iconX + iconSize + gap, iconY);
    context.restore();
  }

  function drawText(index: number, px: number, py: number, emphasis: number, alpha: number, wordProgress?: number) {
    if (alpha <= 0) return;
    const row = rows[index];
    const weight = lesson.highlight && count > 1 ? clamp(emphasis, 0, 1) : 0;
    const scale = 1 + weight * 0.045;
    const isBubble = vertical && lesson.conversationMode && !!row.speaker;
    const drawAlign = isBubble ? (row.speaker === 'A' ? 'left' : 'right') : align;
    const drawX = isBubble ? (row.speaker === 'A' ? width * 0.07 : width * 0.93) : px;
    context.save();
    context.font = row.font;
    context.textAlign = drawAlign;
    context.translate(drawX, py);
    context.scale(scale, scale);
    context.globalAlpha = Math.min(alpha, 1);
    if (row.correction) {
      const textStart = drawAlign === 'center' ? -row.width / 2 : drawAlign === 'left' ? 0 : -row.width;
      drawCorrectionBadge(row.correction, textStart, -row.size * 1.02, row.size * 0.58);
    }
    if (isBubble) {
      const padX = row.size * 0.5;
      const padY = row.size * 0.34;
      const boxW = row.width + padX * 2;
      const boxH = row.size * 1.2 + padY * 1.4;
      const boxX = drawAlign === 'left' ? -padX : -row.width - padX;
      const boxY = -row.size * 0.68 - padY * 0.55;
      const bubbleColor = row.speaker === 'A'
        ? (weight > 0.5 ? 'rgba(62, 134, 130, 0.95)' : 'rgba(62, 134, 130, 0.58)')
        : (weight > 0.5 ? 'rgba(200, 102, 74, 0.95)' : 'rgba(200, 102, 74, 0.58)');
      drawBubble(boxX, boxY, boxW, boxH, row.size * 0.38, bubbleColor);
      context.fillStyle = weight > 0.5 ? '#ffffff' : 'rgba(255, 255, 255, 0.85)';
      context.fillText(row.text, 0, row.size * 0.34);
    } else if (lesson.karaoke && wordProgress !== undefined && weight > 0.55) {
      const words = row.text.split(/\s+/);
      const activeWord = Math.min(words.length - 1, Math.floor(clamp(wordProgress, 0, 0.999) * words.length));
      const startX = drawAlign === 'center' ? -row.width / 2 : drawAlign === 'left' ? 0 : -row.width;
      context.textAlign = 'left';
      let cursorX = startX;
      const spaceW = context.measureText(' ').width;
      words.forEach((w, wi) => {
        context.fillStyle = wi <= activeWord ? lesson.accent : lesson.color;
        context.fillText(w, cursorX, row.size * 0.34);
        cursorX += context.measureText(w).width + spaceW;
      });
    } else {
      context.fillStyle = mix(lesson.color, lesson.accent, weight);
      context.fillText(row.text, 0, row.size * 0.34);
    }
    if (lesson.underline) {
      const start = drawAlign === 'center' ? -row.width / 2 : drawAlign === 'left' ? 0 : -row.width;
      context.fillRect(start, row.size * 0.45, row.width, row.size * 0.052);
    }
    context.restore();
  }

  function verticalFrame(time: number) {
    if (synced) {
      const active = timingAt(time);
      if (!active) return;
      const activeRow = rows.findIndex((row) => row.line === active.line.lineId);
      if (activeRow < 0) return;
      let nextRow = rows.findIndex((row) => row.line > active.line.lineId);
      if (nextRow < 0) nextRow = Math.min(count, activeRow + rows.filter((row) => row.line === active.line.lineId).length);
      const position = activeRow + active.progress * Math.max(1, nextRow - activeRow);
      const depth = Math.ceil(band / gap);
      for (let n = Math.max(0, Math.floor(position) - depth); n <= Math.min(count - 1, Math.ceil(position) + depth); n++) {
        const distance = (n - position) * sign;
        const offset = distance * gap;
        const edge = clamp((band - Math.abs(offset)) / fade, 0, 1);
        const row = rows[n];
        drawText(n, x, center + offset, row.line === active.line.lineId ? 1 : 1.5 - Math.abs(distance) * 2, edge,
          row.line === active.line.lineId ? active.progress : undefined);
      }
      return;
    }
    if (count === 1) {
      // A single message still scrolls across the whole frame, starting centered.
      const phase = (time / duration + 0.5) % 1 - 0.5;
      const offset = -sign * phase * height * 1.1;
      drawText(0, x, center + offset, 1, (height * 0.42 - Math.abs(offset)) / fade, lesson.karaoke ? (time % lineTime) / lineTime : undefined);
      return;
    }
    let position = positionAt(time);
    if (!lesson.loop) position = Math.min(count - 1, position);
    const activeIdx = Math.floor(position) % count;
    const rowElapsed = clamp(time - (rowStart[activeIdx] ?? 0), 0, rowDur[activeIdx] ?? lineTime);
    const wordProg = rowElapsed / (rowDur[activeIdx] || lineTime);
    // Keep the final sentence out of the opening frame. The new pass slides
    // in as the old one fades only during the very last line's interval.
    const transition = clamp(position - count + 1, 0, 1);
    const depth = Math.ceil(band / gap);
    for (let n = Math.max(0, Math.floor(position) - depth); n <= Math.ceil(position) + depth; n++) {
      if (n >= count && (!transition || n >= 2 * count)) continue;
      const opacity = Math.min(1, (n < count ? 1 - transition : transition) * 1.65);
      const distance = (n - position) * sign;
      const offset = distance * gap;
      const edge = clamp((band - Math.abs(offset)) / fade, 0, 1);
      drawText(n % count, x, center + offset, 1.5 - Math.abs(distance) * 2, opacity * edge, n % count === activeIdx ? wordProg : undefined);
    }
  }

  function horizontalFrame(time: number) {
    const active = timingAt(time);
    const progress = active
      ? (active.index + active.progress) / Math.max(1, syncedLines.length)
      : contentDuration ? time / contentDuration : 0;
    const start = offsets[0] + rows[0].width / 2;
    const end = offsets[count - 1] + rows[count - 1].width / 2;
    const distance = start + progress * (lesson.loop || count === 1 ? totalWidth : end - start);
    const copies = lesson.loop || count === 1 ? [-1, 0, 1] : [0];
    for (const copy of copies) {
      for (let i = 0; i < count; i++) {
        const delta = (offsets[i] + rows[i].width / 2 - distance + copy * totalWidth) * sign;
        if (Math.abs(delta) > (width + rows[i].width) * 0.52) continue;
        const emphasis = active && rows[i].line === active.line.lineId
          ? 1
          : 1.45 - Math.abs(delta) / (rows[i].width / 2 + gap * 0.55);
        drawText(i, width / 2 + delta, center, emphasis, 1, active && rows[i].line === active.line.lineId ? active.progress : undefined);
      }
    }
  }

  function listFrame(time: number) {
    if (!listCards.length) return;
    const timing = timingAt(time);
    const syncedIndex = timing ? listCards.findIndex((card) => card.line === timing.line.lineId) : -1;
    if (synced && syncedIndex < 0) return;
    const activeIdx = synced ? syncedIndex : clamp(Math.floor(time / lineTime), 0, listCards.length - 1);
    const slideIdx = Math.floor(activeIdx / perSlide);
    const startIdx = slideIdx * perSlide;
    const slideCards = listCards.slice(startIdx, startIdx + perSlide);
    const topY = height * 0.135;
    const bottomY = height * (lesson.watermark ? 0.835 : 0.88);
    const availH = bottomY - topY;
    const slotH = availH / slideCards.length;
    const hasSec = slideCards.some((c) => !!c.secondary);
    const basePrimary = Math.min(size * 0.72, slotH * (hasSec ? 0.36 : 0.52));
    const baseSecondary = Math.min(hiSize * 0.64, slotH * 0.28);
    const leftPad = width * 0.08;
    const badgeW = basePrimary * 1.65;
    const textMaxW = width * 0.84 - badgeW;

    slideCards.forEach((card, i) => {
      const globalIdx = startIdx + i;
      const isActive = lesson.highlight && globalIdx === activeIdx;
      const cy = topY + slotH * (i + 0.5);
      const cardTop = topY + slotH * i + slotH * 0.06;
      const cardH = slotH * 0.88;

      context.save();
      context.fillStyle = isActive ? 'rgba(255, 255, 255, 0.18)' : 'rgba(15, 14, 32, 0.34)';
      context.beginPath();
      context.roundRect(leftPad - width * 0.02, cardTop, width * 0.88, cardH, Math.min(14, cardH * 0.24));
      context.fill();
      if (isActive) {
        context.strokeStyle = lesson.accent;
        context.lineWidth = Math.max(1.5, width * 0.003);
        context.stroke();
      }

      // Number badge
      context.font = `700 ${Math.round(basePrimary * 0.86)}px "${lesson.font}", sans-serif`;
      context.textAlign = 'left';
      context.textBaseline = 'middle';
      context.fillStyle = isActive ? lesson.accent : 'rgba(255, 255, 255, 0.65)';
      context.fillText(`${globalIdx + 1}.`, leftPad, cy);

      if (card.correction) {
        drawCorrectionBadge(card.correction, leftPad + badgeW, cardTop + cardH * 0.07, Math.min(basePrimary * 0.55, slotH * 0.13));
      }

      // Primary line
      let pSize = basePrimary;
      let pFont = card.primaryLang === 'hi' ? hindiTextFont(lesson, pSize) : textFont(lesson, pSize);
      context.font = pFont;
      const pw = context.measureText(card.primary).width;
      if (pw > textMaxW) {
        pSize = Math.max(11, Math.floor(pSize * (textMaxW / pw)));
        pFont = card.primaryLang === 'hi' ? hindiTextFont(lesson, pSize) : textFont(lesson, pSize);
        context.font = pFont;
      }
      context.fillStyle = isActive ? lesson.accent : lesson.color;
      context.fillText(card.primary, leftPad + badgeW, card.secondary ? cy - slotH * 0.16 : cy);

      // Secondary line (Hindi / translation)
      if (card.secondary) {
        let sSize = baseSecondary;
        let sFont = card.secondaryLang === 'hi' ? hindiTextFont(lesson, sSize) : textFont(lesson, sSize);
        context.font = sFont;
        const sw = context.measureText(card.secondary).width;
        if (sw > textMaxW) {
          sSize = Math.max(10, Math.floor(sSize * (textMaxW / sw)));
          sFont = card.secondaryLang === 'hi' ? hindiTextFont(lesson, sSize) : textFont(lesson, sSize);
          context.font = sFont;
        }
        context.fillStyle = isActive ? '#ffffff' : 'rgba(255, 255, 255, 0.78)';
        context.fillText(card.secondary, leftPad + badgeW, cy + slotH * 0.19);
      }
      context.restore();
    });
  }

  function drawCtaCard() {
    const keyword = (lesson.ctaKeyword || 'PDF').trim().toUpperCase();
    const cardW = Math.min(width * 0.84, height * 0.72);
    const cardH = Math.min(height * 0.44, cardW * 0.75);
    const cx = width / 2;
    const cy = height * 0.48;
    const rx = cx - cardW / 2;
    const ry = cy - cardH / 2;

    context.save();
    context.fillStyle = 'rgba(14, 24, 32, 0.76)';
    context.fillRect(0, 0, width, height);

    context.fillStyle = '#3e8682';
    context.beginPath();
    context.roundRect(rx, ry, cardW, cardH, Math.min(28, cardH * 0.1));
    context.fill();

    context.strokeStyle = '#ffd9a8';
    context.lineWidth = Math.max(3, width * 0.005);
    context.stroke();

    const titleSize = Math.round(cardH * 0.125);
    const stepSize = Math.round(cardH * 0.135);
    const keySize = Math.round(cardH * 0.185);
    context.textAlign = 'center';
    context.textBaseline = 'middle';

    context.font = `700 ${titleSize}px "${lesson.font}", "Inter", sans-serif`;
    context.fillStyle = '#ffd9a8';
    context.fillText('FREE PRACTICE GUIDE', cx, ry + cardH * 0.2);

    context.font = `700 ${stepSize}px "${lesson.font}", "Inter", sans-serif`;
    context.fillStyle = '#fbf7f0';
    context.fillText('1. Follow karo ✔', cx, ry + cardH * 0.43);

    context.font = `800 ${keySize}px "${lesson.font}", "Inter", sans-serif`;
    context.fillStyle = '#ffde45';
    context.fillText(`2. Comment: ${keyword} 📥`, cx, ry + cardH * 0.72);
    context.restore();
  }

  function drawHookBanner(time: number) {
    const hook = lesson.hookText?.trim();
    if (!hook || time >= 3) return;
    const fadeAlpha = time > 2.4 ? clamp((3 - time) / 0.6, 0, 1) : 1;
    const hSize = Math.round(size * 0.78);
    context.save();
    context.font = `800 ${hSize}px "${lesson.font}", "Noto Sans Devanagari", sans-serif`;
    const tw = Math.min(width * 0.82, context.measureText(hook).width);
    const padX = hSize * 0.7;
    const padY = hSize * 0.42;
    const boxW = tw + padX * 2;
    const boxH = hSize * 1.3 + padY;
    const bx = (width - boxW) / 2;
    const by = height * 0.14;
    context.globalAlpha = fadeAlpha;
    context.fillStyle = '#c8664a';
    context.beginPath();
    context.roundRect(bx, by, boxW, boxH, boxH * 0.35);
    context.fill();
    context.strokeStyle = '#ffd9a8';
    context.lineWidth = Math.max(2, width * 0.003);
    context.stroke();
    context.fillStyle = '#fbf7f0';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(hook, width / 2, by + boxH / 2, width * 0.8);
    context.restore();
  }

  function drawCaption(time: number) {
    if (!lesson.captionsEnabled) return;
    const active = timingAt(time);
    if (!active) return;
    const sourceText = rows.filter((row) => row.line === active.line.lineId).map((row) => row.text).join(' · ');
    const caption = (active.line.captionText.trim() || sourceText).replace(/\s*\|\s*/g, ' · ').trim();
    if (!caption) return;

    const captionSize = Math.max(16, Math.min(size * 0.56, height * 0.052));
    const lineHeight = captionSize * 1.24;
    const maxTextWidth = width * 0.84;
    const paddingX = captionSize * 0.7;
    const paddingY = captionSize * 0.42;
    const lines: string[] = [];
    context.save();
    context.font = textFont(lesson, captionSize);
    for (const word of caption.split(/\s+/)) {
      const currentLine = lines[lines.length - 1];
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (currentLine && context.measureText(candidate).width > maxTextWidth && lines.length < 2) {
        lines.push(word);
      } else if (currentLine) {
        lines[lines.length - 1] = candidate;
      } else {
        lines.push(word);
      }
    }
    if (lines.length > 2) lines.length = 2;
    let finalLine = lines[1] ?? '';
    while (finalLine && context.measureText(`${finalLine}…`).width > maxTextWidth) {
      finalLine = finalLine.slice(0, -1).trimEnd();
    }
    if (finalLine && lines.length === 2) lines[1] = `${finalLine}…`;
    const boxWidth = Math.min(width * 0.92, Math.max(...lines.map((line) => context.measureText(line).width)) + paddingX * 2);
    const boxHeight = lines.length * lineHeight + paddingY * 2;
    const centerY = height * (lesson.watermark ? 0.78 : 0.89);
    context.fillStyle = 'rgba(8, 8, 20, 0.76)';
    context.beginPath();
    context.roundRect((width - boxWidth) / 2, centerY - boxHeight / 2, boxWidth, boxHeight, captionSize * 0.28);
    context.fill();
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = '#ffffff';
    lines.forEach((line, index) => {
      context.fillText(line, width / 2, centerY + (index - (lines.length - 1) / 2) * lineHeight, maxTextWidth);
    });
    context.restore();
  }

  function draw(time: number) {
    context.drawImage(layer, 0, 0);
    if (ctaDur > 0 && time >= contentDuration) {
      drawCtaCard();
      return;
    }
    if (isList) {
      listFrame(time);
      drawHookBanner(time);
      drawCaption(time);
      return;
    }
    if (!count) return;
    context.save();
    context.font = font;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    if (lesson.shadow) {
      context.shadowColor = 'rgba(9, 5, 25, 0.6)';
      context.shadowBlur = size * 0.14;
      context.shadowOffsetY = size * 0.062;
    }
    if (vertical) verticalFrame(time);
    else horizontalFrame(time);
    context.restore();
    drawHookBanner(time);
    drawCaption(time);
  }

  function timeForLine(line: number) {
    if (synced) return syncedLines.find((item) => item.lineId === line)?.start ?? 0;
    if (isList) {
      const idx = listCards.findIndex((c) => c.line >= line);
      return (idx < 0 ? 0 : idx) * lineTime;
    }
    if (count <= 1) return 0;
    const first = rows.findIndex((row) => row.line >= line);
    const index = first < 0 ? count - 1 : first;
    if (vertical) return rowStart[index] ?? 0;
    const from = rows[0].width / 2;
    const to = lesson.loop ? totalWidth : offsets[count - 1] + rows[count - 1].width / 2 - from;
    return contentDuration * (offsets[index] + rows[index].width / 2 - from) / to;
  }

  function timeForSlide(slideIdx: number) {
    if (!isList) return 0;
    if (synced) {
      const card = listCards[clamp(slideIdx, 0, slideCount - 1) * perSlide];
      return card ? syncedLines.find((item) => item.lineId === card.line)?.start ?? 0 : 0;
    }
    return clamp(slideIdx, 0, slideCount - 1) * perSlide * lineTime;
  }

  return { draw, duration, poster, timeForLine, slideCount, timeForSlide };
}
