import sharp from 'sharp';
import { readFileSync, writeFileSync } from 'node:fs';

const svg = readFileSync('tools/icon.svg');
const png = await sharp(svg, { density: 300 })
  .resize(1024, 1024)
  .png()
  .toBuffer();
writeFileSync('public/icon.png', png);
console.log('wrote public/icon.png', png.length, 'bytes');