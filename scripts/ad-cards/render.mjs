// Draws the car cards in Chromium (Playwright) and saves them as one picture. Needs `npm run dev` running.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 2048, height: 1280 } });
await p.goto('http://localhost:5173/scripts/ad-cards/cards.html', { waitUntil: 'networkidle' });
const png = await p.screenshot();
const q = await b.newPage();
const url = await q.evaluate(async (d) => {
  const i = new Image(); i.src = d; await i.decode();
  const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0);
  return c.toDataURL('image/webp', 0.84);
}, `data:image/png;base64,${png.toString('base64')}`);
writeFileSync('public/world/cards.webp', Buffer.from(url.split(',')[1], 'base64'));
await b.close();
