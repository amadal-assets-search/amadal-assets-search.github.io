// Run by hand when the illustration list changes (after build-catalog.mjs --raw): measures each figure.
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
const files = JSON.parse(readFileSync(new URL('../public/data/peeps-raw.json', import.meta.url)));
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const p = await b.newPage(); const boxes = {};
for (const [id, svg] of Object.entries(files)) {
  await p.setContent(svg);
  const r = await p.evaluate(() => { const g = document.querySelector('svg').getBBox(); return [g.x, g.y, g.width, g.height]; });
  const pad = 40; boxes[id] = [r[0] - pad, r[1] - pad, r[2] + 2 * pad, r[3] + 2 * pad].map(Math.round);
}
await b.close();
writeFileSync(new URL('./peeps-boxes.json', import.meta.url), JSON.stringify(boxes, null, 1));
