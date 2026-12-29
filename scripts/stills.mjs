// Photographs the 3D stations for browsers that can't draw them (public/world/stills). Run after changing the world.
// Needs `npm run dev` running and Playwright. Usage: node scripts/stills.mjs [wide|tall] [station,station]
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
mkdirSync('public/world/stills', { recursive: true });
const sizes = { wide: [1920, 1080], tall: [900, 1700] };
await Promise.all(Object.entries(sizes).filter(([k]) => !process.argv[2] || process.argv[2] === k).map(async ([kind, [width, height]]) => {
  const p = await b.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  await p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, o) { if (o) { o = { ...o }; delete o.failIfMajorPerformanceCaveat; } return g.call(this, t, o); }; });
  await p.goto('http://localhost:5173/?nointro');
  await p.waitForFunction(() => window.__world, null, { timeout: 90000 });
  await p.evaluate(() => {
    const x = document.createElement('div'); x.id = 'shot'; x.style.cssText = 'position:fixed;inset:0;z-index:999'; document.body.append(x);
    document.head.insertAdjacentHTML('beforeend', '<style>.world{opacity:1!important;transition:none!important}</style>');
  });
  const only = process.argv[3]?.split(',');
  for (const id of ['car', 'home', 'social', 'case-studies', 'projects', 'art', 'contact'].filter((x) => !only || only.includes(x))) {
    await p.evaluate(async (n) => { const w = window.__world, x = document.getElementById('shot'); if (n === 'car') await w.sit(); else w.rest(); w.mount(x, n === 'car' ? 'home' : n); await w.ready(n === 'car' ? 'home' : n); }, id);
    await p.waitForTimeout(1800);
    await p.evaluate(() => window.dispatchEvent(new Event('resize')));
    await p.waitForTimeout(900);
    const png = (await p.screenshot({ timeout: 90000 })).toString('base64');
    const url = await p.evaluate(async (d) => {
      const i = new Image(); i.src = `data:image/png;base64,${d}`; await i.decode();
      const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0);
      return c.toDataURL('image/webp', 0.78);
    }, png);
    writeFileSync(`public/world/stills/${id}-${kind}.webp`, Buffer.from(url.split(',')[1], 'base64'));
  }
}));
await b.close();
