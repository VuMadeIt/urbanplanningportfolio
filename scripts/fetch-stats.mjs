// Writes public/stats.json, which the site starts from. Run: npm run stats   (add --soft to never fail, e.g. inside a build)
import { readFile, writeFile } from 'node:fs/promises';
import { collect, log } from './collect-stats.mjs';

const OUT = new URL('../public/stats.json', import.meta.url);
const SOFT = process.argv.includes('--soft');

async function main() {
  let prev = {};
  try { prev = JSON.parse(await readFile(OUT, 'utf8')); } catch {}
  const { next, fresh } = await collect(prev);
  await writeFile(OUT, JSON.stringify(next, null, 2) + '\n');
  log('wrote public/stats.json', JSON.stringify({ ok: next.ok, totals: next.totals }));
  if (!fresh && !SOFT) { log('no source answered; kept the last known numbers'); process.exitCode = 1; }
}

main().catch((e) => { log('error', e.message); if (!SOFT) process.exitCode = 1; });
