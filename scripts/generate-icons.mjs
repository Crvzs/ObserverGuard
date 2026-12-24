// Generates the Observer Guard extension icons from assets/icon.svg.
// The OG monogram is a sibling of the crvzs.xyz BB favicon: ink field, hairline
// bone frame, serif O in bone and G in sodium.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const svg = await readFile(path.join(root, 'assets/icon.svg'));
const outDir = path.join(root, 'public/icon');
const sizes = [16, 32, 48, 128];

// Render once at high resolution, then downsample with Lanczos for crisp small sizes.
const master = await sharp(svg, { density: 576 }).png().toBuffer();

for (const size of sizes) {
  const png = await sharp(master).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer();
  await writeFile(path.join(outDir, `${size}.png`), png);
  console.log(`icon/${size}.png`);
}
