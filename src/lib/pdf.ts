import { dayKey } from './date';

/**
 * A small PDF writer with no outside library.
 * It makes a clean, text-based A4 report with simple bars and tables.
 */

const W = 595.28;
const H = 841.89;
const MARGIN = 48;
const FOOTER = 26;

const INDIGO: [number, number, number] = [0.31, 0.275, 0.898];
const GREEN: [number, number, number] = [0.063, 0.725, 0.506];

/** Turn text into plain ASCII so every PDF reader shows it the same way. */
function ascii(input: string): string {
  return String(input)
    .replace(/₦/g, 'NGN ')
    .replace(/[—–]/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7E]/g, '?');
}

function esc(input: string): string {
  return ascii(input).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function widthOf(text: string, size: number, bold: boolean): number {
  return ascii(text).length * size * (bold ? 0.55 : 0.5);
}

function wrap(text: string, size: number, bold: boolean, maxWidth: number, maxLines = 99): string[] {
  const clean = ascii(text).replace(/\s+/g, ' ').trim();
  if (!clean) return [''];
  const maxChars = Math.max(6, Math.floor(maxWidth / (size * (bold ? 0.55 : 0.5))));
  const lines: string[] = [];
  let line = '';
  for (const word of clean.split(' ')) {
    if (!line.length) {
      line = word.slice(0, maxChars);
      // Very long word without spaces: cut it into parts.
      let rest = word.slice(maxChars);
      while (rest.length) {
        lines.push(line);
        line = rest.slice(0, maxChars);
        rest = rest.slice(maxChars);
      }
    } else if (line.length + 1 + word.length <= maxChars) {
      line += ' ' + word;
    } else {
      lines.push(line);
      line = word.slice(0, maxChars);
      let rest = word.slice(maxChars);
      while (rest.length) {
        lines.push(line);
        line = rest.slice(0, maxChars);
        rest = rest.slice(maxChars);
      }
    }
  }
  if (line.length) lines.push(line);
  return lines.slice(0, maxLines);
}

interface TextOpts {
  x?: number;
  y?: number;
  size?: number;
  bold?: boolean;
  gray?: number;
  color?: [number, number, number];
  width?: number;
  align?: 'left' | 'right' | 'center';
  maxLines?: number;
}

class Writer {
  pages: string[][] = [[]];
  y = MARGIN + 30;

  private get ops(): string[] {
    return this.pages[this.pages.length - 1];
  }

  newPage(): void {
    this.pages.push([]);
    this.y = MARGIN + 10;
  }

  ensure(height: number): void {
    if (this.y + height > H - MARGIN - FOOTER) this.newPage();
  }

  private fillOp(opts: TextOpts): string {
    if (opts.color) return `${opts.color[0]} ${opts.color[1]} ${opts.color[2]} rg`;
    return `${opts.gray ?? 0.1} g`;
  }

  /** Draw text and return the height it used. Does not move the cursor unless useCursor is true. */
  private draw(str: string, opts: TextOpts, useCursor: boolean): number {
    const size = opts.size ?? 11;
    const bold = !!opts.bold;
    const x = opts.x ?? MARGIN;
    const maxWidth = opts.width ?? W - MARGIN - x;
    const lineH = size * 1.38;
    const lines = wrap(str, size, bold, maxWidth, opts.maxLines);
    if (useCursor) this.ensure(lineH);
    let startY = useCursor ? this.y : opts.y ?? this.y;
    for (const line of lines) {
      if (useCursor && startY + lineH > H - MARGIN - FOOTER) {
        this.newPage();
        startY = this.y;
      }
      const w = widthOf(line, size, bold);
      let tx = x;
      if (opts.align === 'right') tx = x + maxWidth - w;
      else if (opts.align === 'center') tx = x + (maxWidth - w) / 2;
      tx = Math.max(MARGIN - 8, tx);
      const pdfY = H - startY - size * 0.85;
      this.ops.push(
        `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${this.fillOp(opts)} 1 0 0 1 ${tx.toFixed(2)} ${pdfY.toFixed(2)} Tm (${esc(line)}) Tj ET`
      );
      startY += lineH;
    }
    if (useCursor) this.y = startY;
    return startY - (useCursor ? this.y - (startY - this.y) : startY);
  }

  /** Write text at the cursor and move the cursor down. */
  text(str: string, opts: TextOpts = {}): void {
    this.draw(str, opts, true);
  }

  /** Write text at a fixed place. Returns the y after the text. Does not move the cursor. */
  label(str: string, x: number, yTop: number, opts: TextOpts = {}): number {
    const size = opts.size ?? 10;
    const lineH = size * 1.38;
    const lines = wrap(str, size, !!opts.bold, opts.width ?? W - MARGIN - x, opts.maxLines);
    const w = opts.width ?? W - MARGIN - x;
    let cy = yTop;
    for (const line of lines) {
      const lw = widthOf(line, size, !!opts.bold);
      let tx = x;
      if (opts.align === 'right') tx = x + w - lw;
      else if (opts.align === 'center') tx = x + (w - lw) / 2;
      const pdfY = H - cy - size * 0.85;
      this.ops.push(
        `BT /${opts.bold ? 'F2' : 'F1'} ${size} Tf ${this.fillOp(opts)} 1 0 0 1 ${tx.toFixed(2)} ${pdfY.toFixed(2)} Tm (${esc(line)}) Tj ET`
      );
      cy += lineH;
    }
    return cy;
  }

  space(n: number): void {
    this.y += n;
  }

  rect(x: number, yTop: number, w: number, h: number, color: [number, number, number]): void {
    this.ops.push(`${color[0]} ${color[1]} ${color[2]} rg ${x.toFixed(2)} ${(H - yTop - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }

  line(x1: number, yTop1: number, x2: number, yTop2: number, gray = 0.8, weight = 0.6): void {
    this.ops.push(`${weight} w ${gray} G ${x1.toFixed(2)} ${(H - yTop1).toFixed(2)} m ${x2.toFixed(2)} ${(H - yTop2).toFixed(2)} l S`);
  }
}

export interface ReportPdfData {
  name: string;
  generatedAt: Date;
  rangeLabel: string;
  total: number;
  activeDays: number;
  topGoal: string;
  topGoalCount: number;
  currentStreak: number;
  bestStreak: number;
  weekCount: number;
  activeCount: number;
  doneToday: number;
  totalToday: number;
  buckets: { key?: string; label: string; count: number; isNow: boolean }[];
  goals: { title: string; percent: number }[];
  today: { title: string; done: boolean }[];
}

function longDate(d: Date): string {
  return d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** Make the PDF bytes for a progress report. */
export function buildReportPdf(data: ReportPdfData): Uint8Array<ArrayBuffer> {
  const w = new Writer();
  const contentW = W - MARGIN * 2;

  // Top color bar.
  w.rect(0, 0, W, 8, INDIGO);

  // Head.
  w.space(14);
  w.label('AI REMINDER', MARGIN, w.y, { size: 10, bold: true, color: INDIGO });
  w.space(16);
  w.text('Progress Report', { size: 26, bold: true });
  w.space(2);
  w.text(`Prepared for ${data.name || 'Friend'}`, { size: 11.5, gray: 0.4 });
  w.space(3);
  w.text(`Time range: ${data.rangeLabel}`, { size: 11, gray: 0.4 });
  w.space(3);
  w.text(`Generated: ${longDate(data.generatedAt)}`, { size: 11, gray: 0.4 });
  w.space(12);
  w.line(MARGIN, w.y, W - MARGIN, w.y);
  w.space(18);

  // Headline numbers in four boxes.
  const boxGap = 10;
  const boxW = (contentW - boxGap * 3) / 4;
  const boxH = 58;
  const boxes: { label: string; value: string }[] = [
    { label: 'Check-ins', value: String(data.total) },
    { label: 'Active days', value: String(data.activeDays) },
    { label: 'Current streak', value: plural(data.currentStreak, 'day') },
    { label: 'Done today', value: `${data.doneToday} of ${data.totalToday}` },
  ];
  const boxTop = w.y;
  boxes.forEach((b, i) => {
    const x = MARGIN + i * (boxW + boxGap);
    w.rect(x, boxTop, boxW, boxH, [0.96, 0.965, 0.99]);
    w.label(b.label, x + 9, boxTop + 10, { size: 8.5, gray: 0.45, width: boxW - 18, maxLines: 1 });
    // Long values such as "3 of 12" use a smaller font to fit.
    const valueSize = widthOf(b.value, 17, true) > boxW - 18 ? 13 : 17;
    w.label(b.value, x + 9, boxTop + 26, { size: valueSize, bold: true, width: boxW - 18, maxLines: 1 });
  });
  w.space(boxH + 18);

  // More summary facts.
  const facts: [string, string][] = [
    ['Top goal', data.topGoalCount > 0 ? `${data.topGoal} (${plural(data.topGoalCount, 'check-in')})` : 'None yet'],
    ['Best streak', plural(data.bestStreak, 'day')],
    ['This week', plural(data.weekCount, 'check-in')],
    ['Active goals', String(data.activeCount)],
  ];
  for (const [k, v] of facts) {
    w.ensure(18);
    w.label(k, MARGIN, w.y, { size: 10.5, gray: 0.45, width: 110 });
    w.label(v, MARGIN + 118, w.y, { size: 10.5, bold: true, width: contentW - 118, maxLines: 2 });
    w.space(17);
  }
  w.space(6);

  // Activity chart.
  w.ensure(170);
  w.text('Activity over the range', { size: 14, bold: true });
  w.space(2);
  w.text('Check-ins in each time block', { size: 9.5, gray: 0.5 });
  w.space(12);
  if (!data.buckets.length) {
    w.text('No data for this range.', { size: 10.5, gray: 0.5 });
    w.space(12);
  } else {
    const chartH = 108;
    const n = data.buckets.length;
    const slot = contentW / n;
    const barW = Math.max(1.5, Math.min(20, slot - 2));
    const maxCount = Math.max(1, ...data.buckets.map((b) => b.count));
    const baseY = w.y + chartH;
    w.line(MARGIN, baseY, W - MARGIN, baseY, 0.7);
    data.buckets.forEach((b, i) => {
      const h = b.count > 0 ? Math.max(5, (b.count / maxCount) * chartH) : 1.5;
      const x = MARGIN + i * slot + (slot - barW) / 2;
      const color: [number, number, number] = b.isNow ? GREEN : b.count > 0 ? INDIGO : [0.85, 0.86, 0.91];
      w.rect(x, baseY - h, barW, h, color);
    });
    w.space(chartH + 6);
    // Labels: show a share of them when there are many bars.
    const every = Math.max(1, Math.ceil(n / 18));
    const labelW = Math.max(18, slot * every);
    for (let i = 0; i < n; i += every) {
      const text = data.buckets[i].label || data.buckets[i].key || '';
      if (!text) continue;
      const cx = MARGIN + i * slot + slot / 2;
      w.label(text, cx - labelW / 2, w.y, {
        size: n > 24 ? 6.5 : 8,
        gray: 0.45,
        align: 'center',
        width: labelW,
        maxLines: 1,
      });
    }
    // Count line under the chart.
    w.space(10);
    let top = data.buckets[0];
    for (const b of data.buckets) if (b.count > top.count) top = b;
    w.text(`Highest block: ${top.label || top.key || '-'} with ${plural(top.count, 'check-in')}.`, { size: 9.5, gray: 0.5 });
    w.space(8);
  }

  // Progress by goal.
  w.ensure(60);
  w.space(8);
  w.text('Progress by goal', { size: 14, bold: true });
  w.space(10);
  if (!data.goals.length) {
    w.text('No active goals yet.', { size: 10.5, gray: 0.5 });
    w.space(10);
  } else {
    for (const g of data.goals) {
      w.ensure(40);
      const top = w.y;
      const pct = Math.max(0, Math.min(100, Math.round(g.percent)));
      const used = w.label(g.title, MARGIN, top, { size: 10.5, width: contentW - 54, maxLines: 2 });
      w.label(`${pct}%`, MARGIN, top, { size: 10.5, bold: true, align: 'right', width: contentW });
      const barTop = Math.max(used, top + 14) + 2;
      w.y = barTop;
      w.rect(MARGIN, barTop, contentW, 5, [0.93, 0.935, 0.96]);
      if (pct > 0) w.rect(MARGIN, barTop, (contentW * pct) / 100, 5, INDIGO);
      w.y = barTop + 5 + 12;
    }
  }

  // Today's goals.
  w.ensure(60);
  w.space(8);
  w.text("Today's goals", { size: 14, bold: true });
  w.space(10);
  if (!data.today.length) {
    w.text('Nothing planned for today.', { size: 10.5, gray: 0.5 });
  } else {
    for (const t of data.today) {
      w.ensure(24);
      const top = w.y;
      w.rect(MARGIN, top + 2, 10, 10, t.done ? GREEN : [0.86, 0.87, 0.92]);
      const used = w.label(t.title, MARGIN + 18, top, {
        size: 10.5,
        width: contentW - 100,
        maxLines: 2,
        gray: t.done ? 0.35 : 0.1,
        bold: !t.done,
      });
      w.label(t.done ? 'Done' : 'Not done', MARGIN, top, {
        size: 9.5,
        gray: t.done ? 0.3 : 0.55,
        align: 'right',
        width: contentW,
      });
      w.y = Math.max(used, top + 16) + 6;
    }
  }

  // Footer on every page.
  const pages = w.pages;
  const totalPages = pages.length;
  pages.forEach((ops, i) => {
    const label = `AI Reminder  -  Progress report  -  Page ${i + 1} of ${totalPages}`;
    const size = 8.5;
    const tw = widthOf(label, size, false);
    const tx = (W - tw) / 2;
    const pdfY = H - 34;
    ops.push(`BT /F1 ${size} Tf 0.55 g 1 0 0 1 ${tx.toFixed(2)} ${pdfY.toFixed(2)} Tm (${esc(label)}) Tj ET`);
  });

  return assemble(pages);
}

function assemble(pages: string[][]): Uint8Array<ArrayBuffer> {
  const objects: string[] = [];
  const pageCount = pages.length;
  const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ');
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pageCount} >>`);
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  for (let i = 0; i < pageCount; i++) {
    const content = pages[i].join('\n');
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W.toFixed(2)} ${H.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`
    );
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefAt = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;

  // Every character is plain ASCII, so string length equals byte length.
  const out = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) out[i] = pdf.charCodeAt(i) & 0xff;
  return out;
}

/** Make the PDF and download it as a file. Works for every user. */
export function downloadReportPdf(data: ReportPdfData): void {
  const bytes = buildReportPdf(data);
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ai-reminder-progress-report-${dayKey(data.generatedAt)}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
