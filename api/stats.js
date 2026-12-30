// Live counts, read when someone visits. Vercel keeps each answer for ten minutes and refreshes it in the background,
// so the sources see at most a few requests an hour however many people come.
import { collect } from '../scripts/collect-stats.mjs';

const SAVED = 'https://raw.githubusercontent.com/VuMadeIt/urbanplanningportfolio/main/public/stats.json';
export const config = { maxDuration: 30 };

export default async function handler(req, res) {
  let prev = {};
  try { prev = await (await fetch(SAVED, { signal: AbortSignal.timeout(5000) })).json(); } catch { /* start from nothing */ }
  const { next, fresh } = await collect(prev);
  if (!next.totals.likes) { res.setHeader('Cache-Control', 'no-store'); res.status(503).json({ error: 'No source answered' }); return; }
  res.setHeader('Cache-Control', `s-maxage=${fresh ? 600 : 60}, stale-while-revalidate=86400`);
  res.status(200).json(next);
}
