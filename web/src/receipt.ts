// Rent receipt as a one-page A5 PDF. Drawn on a canvas (so ₹ and any name script render with the
// device's fonts) and embedded as a JPEG; no PDF library needed. Loaded on demand.
import { LOGO_S, TEMPLE } from './ui';
import { dayLabel, money, periodLabel } from './model';

export interface ReceiptData {
  no: string; org: string; name: string; period: string; amount: number; mode: string; date: Date; note: string;
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen',
  'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const two = (n: number) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ' ' + ONES[n % 10] : ''}`);
const three = (n: number) => [n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred` : '', two(n % 100)].filter(Boolean).join(' ');

/** Indian numbering: 2,50,000 -> "Rupees Two Lakh Fifty Thousand only". */
export function inWords(amount: number) {
  let n = Math.floor(amount);
  const paise = Math.round((amount - n) * 100);
  if (n === 0 && !paise) return 'Rupees Zero only';
  const parts: string[] = [];
  for (const [size, label] of [[1e7, 'Crore'], [1e5, 'Lakh'], [1e3, 'Thousand']] as const) {
    const q = Math.floor(n / size);
    if (q) { parts.push(`${q >= 100 ? three(q) : two(q)} ${label}`); n %= size; }
  }
  if (n) parts.push(three(n));
  return `Rupees ${parts.join(' ') || 'Zero'}${paise ? ` and ${two(paise)} Paise` : ''} only`;
}

const W = 1080, H = 1532; // A5 portrait at ~185 dpi
const PT_W = 419.53, PT_H = 595.28;
const FONT = '"Segoe UI", Roboto, "Noto Sans", Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';

function draw(r: ReceiptData) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);

  // Header band
  const hg = g.createLinearGradient(0, 0, W, 300);
  hg.addColorStop(0, '#2F7BF5'); hg.addColorStop(1, '#0A3A8C');
  g.fillStyle = hg; g.fillRect(0, 0, W, 300);
  g.fillStyle = '#F5A300'; g.fillRect(0, 300, W, 8);

  // Logo: S in a gold coin ring on a deep-blue tile
  g.save(); g.translate(64, 70); g.scale(150 / 512, 150 / 512);
  const tg = g.createLinearGradient(0, 0, 0, 512);
  tg.addColorStop(0, '#123A86'); tg.addColorStop(1, '#0A2457');
  g.fillStyle = tg; g.beginPath(); g.roundRect(0, 0, 512, 512, 116); g.fill();
  g.strokeStyle = '#F2B92B'; g.lineWidth = 16; g.beginPath(); g.arc(256, 256, 172, 0, Math.PI * 2); g.stroke();
  g.translate(256, 256); g.scale(0.62, 0.62); g.translate(-256, -256);
  g.strokeStyle = '#fff'; g.lineWidth = 58; g.lineCap = 'round'; g.stroke(new Path2D(LOGO_S));
  g.restore();

  g.fillStyle = '#FFE7A8'; g.font = `italic 600 40px ${SERIF}`; g.textBaseline = 'alphabetic';
  g.fillText('Hare Krishna', 250, 112);
  g.fillStyle = '#fff'; g.font = `700 54px ${FONT}`;
  fit(g, TEMPLE, 250, 176, W - 310);
  g.font = `400 32px ${FONT}`; g.fillStyle = 'rgba(255,255,255,.88)';
  fit(g, r.org, 250, 226, W - 310);
  g.font = `600 24px ${FONT}`; g.fillStyle = 'rgba(255,255,255,.75)';
  g.fillText('RENT RECEIPT', 250, 268);

  // Number + date
  let y = 392;
  g.textAlign = 'left'; g.fillStyle = '#5F6878'; g.font = `500 26px ${FONT}`;
  g.fillText('Receipt No.', 64, y);
  g.textAlign = 'right'; g.fillText('Date', W - 64, y);
  y += 46; g.fillStyle = '#1D2433'; g.font = `700 36px ${FONT}`;
  g.textAlign = 'left'; g.fillText(r.no, 64, y);
  g.textAlign = 'right'; g.fillText(dayLabel(r.date), W - 64, y);
  g.textAlign = 'left';
  y += 40; line(g, y);

  // Received from
  y += 70; label(g, 'Received with thanks from', y);
  y += 56; g.fillStyle = '#1D2433'; g.font = `700 44px ${FONT}`; fit(g, `${r.name} ji`, 64, y, W - 128);

  // Amount box
  y += 44;
  g.fillStyle = '#EAF6EF'; g.beginPath(); g.roundRect(64, y, W - 128, 220, 22); g.fill();
  g.fillStyle = '#1E7F4F'; g.font = `500 26px ${FONT}`; g.fillText('Amount', 100, y + 54);
  g.font = `800 72px ${FONT}`; g.fillText(money(r.amount), 100, y + 132);
  g.fillStyle = '#2F5D46'; g.font = `italic 400 25px ${FONT}`;
  wrap(g, inWords(r.amount), 100, y + 172, W - 200, 30, 2);
  y += 220;

  // Details
  const rows: [string, string][] = [['Towards', `Rent for ${periodLabel(r.period)}`], ['Paid by', r.mode || 'Cash']];
  if (r.note.trim()) rows.push(['Remarks', r.note.trim()]);
  y += 34;
  for (const [k, v] of rows) {
    y += 64;
    g.fillStyle = '#5F6878'; g.font = `500 28px ${FONT}`; g.fillText(k, 64, y);
    g.fillStyle = '#1D2433'; g.font = `600 30px ${FONT}`; g.textAlign = 'right'; fit(g, v, W - 64, y, W - 400); g.textAlign = 'left';
    line(g, y + 24, '#EEF0F4');
  }

  // PAID stamp
  g.save(); g.translate(W - 220, 712); g.rotate(-0.2);
  g.strokeStyle = 'rgba(30,127,79,.55)'; g.lineWidth = 6; g.beginPath(); g.roundRect(-120, -52, 240, 104, 16); g.stroke();
  g.fillStyle = 'rgba(30,127,79,.55)'; g.font = `800 64px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('PAID', 0, 4);
  g.restore(); g.textBaseline = 'alphabetic';

  // Blessing + signature
  y = H - 300;
  g.fillStyle = '#5F6878'; g.font = `italic 400 27px ${SERIF}`;
  wrap(g, 'Thank you for your kind cooperation and service. May Sri Sri Radha Krishna always shower Their mercy upon you.', 64, y, W - 128, 38, 2);
  y += 100;
  g.fillStyle = '#1D2433'; g.font = `500 28px ${FONT}`; g.fillText('Your servants,', 64, y);
  y += 42; g.font = `700 30px ${FONT}`; fit(g, r.org, 64, y, W - 128);

  // Footer
  g.fillStyle = '#0A3A8C'; g.fillRect(0, H - 110, W, 110);
  g.fillStyle = '#FFE7A8'; g.font = `italic 600 30px ${SERIF}`; g.textAlign = 'center';
  g.fillText('All glories to Srila Prabhupada!', W / 2, H - 58);
  g.fillStyle = 'rgba(255,255,255,.7)'; g.font = `400 20px ${FONT}`;
  g.fillText(`Computer-generated receipt · ${TEMPLE} · Sanchay`, W / 2, H - 24);
  return c;
}

const label = (g: CanvasRenderingContext2D, t: string, y: number) => { g.fillStyle = '#5F6878'; g.font = `500 26px ${FONT}`; g.fillText(t, 64, y); };
const line = (g: CanvasRenderingContext2D, y: number, color = '#DDE1E8') => { g.fillStyle = color; g.fillRect(64, y, W - 128, 2); };
/** Shrinks the font until the text fits the width. */
function fit(g: CanvasRenderingContext2D, t: string, x: number, y: number, max: number) {
  const m = g.font.match(/(\d+)px/);
  let size = m ? +m[1] : 30;
  while (size > 16 && g.measureText(t).width > max) { size -= 2; g.font = g.font.replace(/\d+px/, `${size}px`); }
  g.fillText(t, x, y);
}
function wrap(g: CanvasRenderingContext2D, t: string, x: number, y: number, max: number, lh: number, maxLines: number) {
  const words = t.split(' ');
  let ln = '', n = 0;
  for (const w of words) {
    const next = ln ? `${ln} ${w}` : w;
    if (g.measureText(next).width > max && ln) { g.fillText(ln, x, y + n * lh); n++; ln = w; if (n >= maxLines) return; }
    else ln = next;
  }
  if (ln && n < maxLines) g.fillText(ln, x, y + n * lh);
}

/** Single-image PDF: catalog, page, JPEG XObject, draw command. */
function pdfFromJpeg(jpeg: Uint8Array, title: string) {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let len = 0;
  const push = (b: Uint8Array | string) => { const u = typeof b === 'string' ? enc.encode(b) : b; parts.push(u); len += u.length; };
  const obj = (n: number, body: string) => { offsets[n] = len; push(`${n} 0 obj\n${body}\nendobj\n`); };
  const safeTitle = title.replace(/[^\x20-\x7E]/g, '').replace(/[()\\]/g, '');
  const cmd = `q ${PT_W} 0 0 ${PT_H} 0 0 cm /Im0 Do Q`;
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PT_W} ${PT_H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  offsets[4] = len;
  push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
  push(jpeg); push('\nendstream\nendobj\n');
  obj(5, `<< /Length ${cmd.length} >>\nstream\n${cmd}\nendstream`);
  obj(6, `<< /Title (${safeTitle}) /Producer (Sanchay) >>`);
  const xref = len;
  push(`xref\n0 7\n0000000000 65535 f \n${offsets.slice(1).map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  push(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}

/** Returns the PDF plus a preview image URL (revoke it when done). */
export async function receiptPdf(r: ReceiptData) {
  await document.fonts?.ready;
  const canvas = draw(r);
  const jpeg = await new Promise<Blob>((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('canvas'))), 'image/jpeg', 0.9));
  const pdf = pdfFromJpeg(new Uint8Array(await jpeg.arrayBuffer()), `Receipt ${r.no}`);
  return { pdf, preview: URL.createObjectURL(jpeg) };
}

export const receiptFileName = (r: ReceiptData) => `${r.no} ${r.name}.pdf`.replace(/[\\/:*?"<>|]/g, '');
