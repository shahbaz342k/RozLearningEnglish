import { frameSize, hasDevanagari, type Lesson } from './studio';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function renderTopmateCover(title: string, ratio: '16:9' | '1:1', lesson: Lesson): Promise<Blob> {
  const { width, height } = frameSize(ratio, 1080);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#3e8682');
  grad.addColorStop(1, '#1d464a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle decorative card
  const pad = width * 0.08;
  ctx.fillStyle = 'rgba(251, 247, 240, 0.08)';
  ctx.beginPath();
  ctx.roundRect(pad, pad, width - pad * 2, height - pad * 2, 28);
  ctx.fill();
  ctx.strokeStyle = '#ffd9a8';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const badgeSize = Math.round(height * 0.042);
  ctx.font = `700 ${badgeSize}px "Inter", sans-serif`;
  ctx.fillStyle = '#ffd9a8';
  ctx.fillText('ROZ LEARNING ENGLISH · PRACTICE GUIDE', width / 2, height * 0.25);

  const cleanTitle = (title || 'English Speaking Practice').trim();
  let titleSize = Math.round(height * (ratio === '1:1' ? 0.095 : 0.11));
  ctx.font = `800 ${titleSize}px "${lesson.font}", "Inter", sans-serif`;
  const maxW = width * 0.74;
  while (ctx.measureText(cleanTitle).width > maxW && titleSize > 28) {
    titleSize -= 4;
    ctx.font = `800 ${titleSize}px "${lesson.font}", "Inter", sans-serif`;
  }
  ctx.fillStyle = '#fbf7f0';
  ctx.fillText(cleanTitle, width / 2, height * 0.48);

  const count = lesson.text.split(/\r?\n/).filter((l) => l.trim()).length;
  ctx.font = `600 ${Math.round(height * 0.048)}px "Inter", sans-serif`;
  ctx.fillStyle = '#ffd9a8';
  ctx.fillText(`${count} Daily Practice Sentences · Hindi + English`, width / 2, height * 0.65);

  ctx.font = `600 ${Math.round(height * 0.036)}px "Inter", sans-serif`;
  ctx.fillStyle = 'rgba(251, 247, 240, 0.88)';
  ctx.fillText('Roz Learning English', width / 2, height * 0.82);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not create cover image.'))), 'image/png');
  });
}

export function openPrintablePdf(title: string, lesson: Lesson): boolean {
  const rows = lesson.text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line, index) => {
      const pipe = line.indexOf('|');
      if (pipe > 0 && pipe < line.length - 1) {
        const left = line.slice(0, pipe).trim();
        const right = line.slice(pipe + 1).trim();
        const leftHi = hasDevanagari(left);
        return { num: index + 1, en: leftHi ? right : left, hi: leftHi ? left : right };
      }
      return { num: index + 1, en: line, hi: '' };
    });

  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) return false;

  const cleanTitle = escapeHtml(title.trim() || 'English Speaking Practice');
  const keyword = escapeHtml((lesson.ctaKeyword || 'PDF').trim().toUpperCase());

  const tableRows = rows
    .map(
      (r) => `<tr>
        <td class="num">${r.num}</td>
        <td class="en">${escapeHtml(r.en)}</td>
        <td class="hi">${escapeHtml(r.hi)}</td>
      </tr>`,
    )
    .join('');

  win.document.write(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${cleanTitle} — Roz Learning English</title>
<style>
  @page { size: A4; margin: 16mm; }
  body { font-family: "Inter", "Noto Sans Devanagari", system-ui, sans-serif; color: #1d262b; margin: 0; background: #fff; }
  .cover { background: #3e8682; color: #fbf7f0; padding: 36px 32px; border-radius: 16px; border: 3px solid #ffd9a8; margin-bottom: 24px; }
  .cover small { color: #ffd9a8; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; font-size: 12px; }
  .cover h1 { margin: 10px 0 8px; font-size: 28px; line-height: 1.2; }
  .cover p { margin: 0; opacity: .9; font-size: 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  th { background: #fbf7f0; color: #3e8682; text-align: left; padding: 10px 12px; border-bottom: 2px solid #3e8682; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; }
  td { padding: 9px 12px; border-bottom: 1px solid #e6eaec; vertical-align: top; }
  tr:nth-child(even) td { background: #fafcfb; }
  td.num { width: 38px; font-weight: 700; color: #c8664a; }
  td.en { font-weight: 600; }
  .cta { margin-top: 28px; padding: 24px; border-radius: 14px; background: #fbf7f0; border: 2px solid #c8664a; text-align: center; page-break-inside: avoid; }
  .cta h2 { margin: 0 0 8px; color: #3e8682; font-size: 20px; }
  .cta p { margin: 4px 0; font-size: 15px; font-weight: 600; }
  .footer { margin-top: 18px; text-align: center; font-size: 12px; color: #67747c; }
</style>
</head>
<body>
  <div class="cover">
    <small>Roz Learning English · Practice Sheet</small>
    <h1>${cleanTitle}</h1>
    <p>${rows.length} sentences · Read aloud daily for 5 minutes</p>
  </div>
  <table>
    <thead><tr><th>#</th><th>English</th><th>Hindi / Meaning</th></tr></thead>
    <tbody>${tableRows}</tbody>
  </table>
  <div class="cta">
    <h2>Keep Practicing Every Day!</h2>
    <p>1. Follow karo ✔ &nbsp;|&nbsp; 2. Comment: ${keyword} 📥</p>
  </div>
  <div class="footer">Roz Learning English</div>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
  win.document.close();
  return true;
}
