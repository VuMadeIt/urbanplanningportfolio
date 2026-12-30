// Photographs the 3D stations for browsers that can't draw them (public/world/stills). Run after changing the world.
// Needs `npm run dev` running and Playwright. Usage: node scripts/stills.mjs [wide,tall,open-wide,open-tall] [station,station]
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
mkdirSync('public/world/stills', { recursive: true });
// headers, and the opening: the same view with more floor, before the name is on the wall
const sizes = { wide: [1440, 600], tall: [900, 1286], 'open-wide': [1440, 810], 'open-tall': [900, 1948] };
await Promise.all(Object.entries(sizes).filter(([k]) => !process.argv[2] || process.argv[2].split(',').includes(k)).map(async ([kind, [width, height]]) => {
  const open = kind.startsWith('open');
  const p = await b.newPage({ viewport: { width, height }, deviceScaleFactor: width > 1000 ? 4 / 3 : 1, reducedMotion: 'reduce' });
  await p.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, o) { if (o) { o = { ...o }; delete o.failIfMajorPerformanceCaveat; } return g.call(this, t, o); }; });
  await p.goto('http://localhost:5173/?nointro');
  await p.waitForFunction(() => window.__world, null, { timeout: 90000 });
  if (!open) await p.addStyleTag({ content: '.hero-view{height:100vh!important}' });
  await p.evaluate(() => {
    const x = document.createElement('div'); x.id = 'shot'; x.style.cssText = 'position:fixed;inset:0;z-index:999'; document.body.append(x);
    document.head.insertAdjacentHTML('beforeend', '<style>.world{opacity:1!important;transition:none!important}</style>');
  });
  const only = process.argv[3]?.split(',');
  for (const id of ['home', 'social', 'case-studies', 'projects', 'art', 'contact'].filter((x) => (open ? x === 'home' : !only || only.includes(x)))) {
    await p.evaluate(async ([n, blank]) => { const w = window.__world, x = document.getElementById('shot'); w.rest(); w.mount(x, n); await w.ready(n); if (blank) w.paint(false); }, [id, open]);
    await p.waitForTimeout(1800);
    await p.evaluate(() => window.dispatchEvent(new Event('resize')));
    await p.waitForTimeout(900);
    const png = (await p.screenshot({ timeout: 90000 })).toString('base64');
    const url = await p.evaluate(async (d) => {
      const i = new Image(); i.src = `data:image/png;base64,${d}`; await i.decode();
      const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0);
      return c.toDataURL('image/webp', 0.78);
    }, png);
    writeFileSync(`public/world/stills/${open ? kind : `${id}-${kind}`}.webp`, Buffer.from(url.split(',')[1], 'base64'));
  }
}));
await b.close();
