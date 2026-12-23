// Draws the new AI Reminder logo (same shape as the animated SVG) into public/icon.png.
// Run: node scripts/make-icon.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

// node scripts/make-icon.mjs [size] [outFile]
const OUT = Number(process.argv[2]) || 1024;
const OUTFILE = process.argv[3] || 'public/icon.png';
const SS = OUT <= 256 ? 4 : 2; // supersample factor for smooth edges
const W = OUT * SS;

function crc32(buf) {
 let c = ~0;
 for (let i = 0; i < buf.length; i++) {
 c ^= buf[i];
 for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
 }
 return ~c >>> 0;
}

function chunk(type, data) {
 const len = Buffer.alloc(4);
 len.writeUInt32BE(data.length);
 const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
 const crc = Buffer.alloc(4);
 crc.writeUInt32BE(crc32(body));
 return Buffer.concat([len, body, crc]);
}

// --- shape math ---
const lerp = (a, b, t) => a + (b - a) * t;
const GRAD = [
 [0x4f, 0x46, 0xe5],
 [0x6d, 0x5c, 0xe7],
 [0x8b, 0x5c, 0xf6],
];
function gradColor(t) {
 const x = Math.min(0.999, Math.max(0, t)) * 2;
 const i = Math.floor(x);
 const f = x - i;
 const a = GRAD[i];
 const b = GRAD[i + 1];
 return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
}

const scale = W / 64; // logo is drawn on a 64 unit grid, like the SVG
const px = (v) => v * scale;

function roundedRectAlpha(x, y) {
 // square from 2..62 units, corner radius 17 units
 const minX = px(2), maxX = px(62), minY = px(2), maxY = px(62), r = px(17);
 if (x < minX || x > maxX || y < minY || y > maxY) return 0;
 const cx = Math.min(Math.max(x, minX + r), maxX - r);
 const cy = Math.min(Math.max(y, minY + r), maxY - r);
 const d = Math.hypot(x - cx, y - cy);
 return Math.min(1, Math.max(0, r + 0.5 - d));
}

// 4 point sparkle, same outline as the SVG star
function sparkleAlpha(x, y) {
 const cx = px(32), cy = px(32);
 const R = px(19); // tip distance
 const k = 0.34; // how far the sides pull in
 // rotate 45deg so tips point up/down/left/right like the SVG
 const dx = (x - cx) / R;
 const dy = (y - cy) / R;
 const a = Math.abs(dx) + Math.abs(dy);
 const b = Math.max(Math.abs(dx), Math.abs(dy));
 const edge = 1 - k * (a - b) * 2.1;
 return Math.min(1, Math.max(0, (edge - b) * R * 1.6 + 0.5));
}

function ringAlpha(x, y) {
 // dashed orbit ring, radius 21.5 units, stroke 1.8 units
 const cx = px(32), cy = px(32);
 const r = px(21.5);
 const d = Math.hypot(x - cx, y - cy);
 const band = Math.min(1, Math.max(0, px(0.9) + 0.5 - Math.abs(d - r)));
 const ang = Math.atan2(y - cy, x - cx);
 const dash = Math.sin(ang * 3) > -0.15 ? 1 : 0; // broken ring, like stroke-dasharray
 return band * dash;
}

const buf = Buffer.alloc(W * W * 4);
for (let y = 0; y < W; y++) {
 for (let x = 0; x < W; x++) {
 const bg = roundedRectAlpha(x + 0.5, y + 0.5);
 if (!bg) continue;
 const t = (x + y) / (2 * W);
 let [r, g, b] = gradColor(t);
 // soft white shine in the top left, like the SVG radial gradient
 const shine = Math.max(0, 1 - Math.hypot(x - px(20), y - px(16)) / px(30)) * 0.28;
 r = lerp(r, 255, shine); g = lerp(g, 255, shine); b = lerp(b, 255, shine);

 const ring = ringAlpha(x + 0.5, y + 0.5) * 0.45;
 r = lerp(r, 255, ring); g = lerp(g, 255, ring); b = lerp(b, 255, ring);

 const sp = sparkleAlpha(x + 0.5, y + 0.5);
 r = lerp(r, 255, sp); g = lerp(g, 255, sp); b = lerp(b, 255, sp);

 const i = (y * W + x) * 4;
 buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = 255;
 }
}

// --- downsample ---
const out = Buffer.alloc(OUT * OUT * 4);
for (let y = 0; y < OUT; y++) {
 for (let x = 0; x < OUT; x++) {
 let r = 0, g = 0, b = 0, a = 0;
 for (let sy = 0; sy < SS; sy++) {
 for (let sx = 0; sx < SS; sx++) {
 const i = ((y * SS + sy) * W + (x * SS + sx)) * 4;
 r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; a += buf[i + 3];
 }
 }
 const n = SS * SS;
 const o = (y * OUT + x) * 4;
 out[o] = Math.round(r / n);
 out[o + 1] = Math.round(g / n);
 out[o + 2] = Math.round(b / n);
 out[o + 3] = Math.round(a / n);
 }
}

// --- write PNG ---
const raw = Buffer.alloc((OUT * 4 + 1) * OUT);
for (let y = 0; y < OUT; y++) {
 raw[y * (OUT * 4 + 1)] = 0; // filter: none
 out.copy(raw, y * (OUT * 4 + 1) + 1, y * OUT * 4, (y + 1) * OUT * 4);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(OUT, 0);
ihdr.writeUInt32BE(OUT, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // colour type: RGBA
const png = Buffer.concat([
 Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
 chunk('IHDR', ihdr),
 chunk('IDAT', deflateSync(raw, { level: 9 })),
 chunk('IEND', Buffer.alloc(0)),
]);
writeFileSync(OUTFILE, png);
console.log('wrote', OUTFILE, png.length, 'bytes');