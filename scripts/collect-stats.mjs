// Reads Liam's public counts. Used by scripts/fetch-stats.mjs (the scheduled bot) and api/stats.js (live, on the site).
// Zero dependencies (Node 22+). All public pages:
//   Instagram  profile followers (both accounts) and likes on each reel, from the pages' share tags
//   TikTok     total likes, followers and number of videos, from the profile page
//   YouTube    subscribers and views per video (RSS + channel page, or the Data API if YOUTUBE_API_KEY is set)
//   LinkedIn refuses automated reads, so that number is kept by hand below.
// A source that fails keeps its last good number: nothing ever goes back to blank.
import { reels } from '../src/data.js';

const IG_ACCOUNTS = ['liamvutoronto', 'liamvuart'];
const YT_CHANNEL = 'UC2zFXyT0n7vDkD6TU9iSDEQ';
const YT_HANDLE = 'liamvutoronto';
const TT_HANDLE = 'liamvutoronto';
const EXTRA_POSTS = ['De97BNQyUl3']; // his most-liked reel, quoted on the Social station
const MANUAL = {
  linkedin: { followers: 1250, source: 'manual', note: 'LinkedIn blocks automated reads; update by hand' },
  monumentalViews: { value: 50000, source: 'manual', note: 'From his Monumental role on LinkedIn' },
};

const UA_SHARE = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';
const UA_BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
export const log = (...a) => console.log('[stats]', ...a);
const num = (s) => {
  if (s == null) return null;
  const m = String(s).replace(/,/g, '').match(/([\d.]+)\s*([KkMm])?/);
  if (!m) return null;
  return Math.round(parseFloat(m[1]) * (m[2] ? (/k/i.test(m[2]) ? 1e3 : 1e6) : 1));
};

async function get(url, ua = UA_BROWSER, tries = 2) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': ua, 'accept-language': 'en' }, signal: AbortSignal.timeout(15000), redirect: 'follow' });
      if (res.ok) return await res.text();
      log('HTTP', res.status, url);
    } catch (e) { log('fetch failed', url, e.message); }
    await new Promise((r) => setTimeout(r, 800 * (i + 1)));
  }
  return null;
}
const ogDescription = (html) => html?.match(/<meta property="og:description" content="([^"]*)"/)?.[1]?.replace(/&#064;/g, '@') || null;

async function instagramProfile(user) {
  const d = ogDescription(await get(`https://www.instagram.com/${user}/`, UA_SHARE));
  const m = d?.match(/([\d.,]+[KkMm]?) Followers, ([\d.,]+[KkMm]?) Following, ([\d.,]+[KkMm]?) Posts/);
  return m ? { followers: num(m[1]), following: num(m[2]), posts: num(m[3]) } : null;
}
async function instagramPost(code) {
  const d = ogDescription(await get(`https://www.instagram.com/p/${code}/`, UA_SHARE));
  const m = d?.match(/([\d.,]+[KkMm]?) likes?, ([\d.,]+[KkMm]?) comments?/);
  return m ? { likes: num(m[1]), comments: num(m[2]) } : null;
}

/** TikTok puts the profile's public counts in the page as JSON */
async function tiktok() {
  const page = await get(`https://www.tiktok.com/@${TT_HANDLE}`);
  const n = (k) => { const m = page?.match(new RegExp(`"${k}":"?(\\d+)`)); return m ? Number(m[1]) : null; };
  // statsV2 is exact; stats is rounded to the hundred
  const exact = page?.match(/"statsV2":\{[^}]*"heartCount":"(\d+)"/)?.[1];
  const likes = exact ? Number(exact) : n('heartCount');
  return likes ? { likes, followers: n('followerCount'), videos: n('videoCount') } : null;
}

async function youtube() {
  const key = process.env.YOUTUBE_API_KEY;
  if (key) {
    const ch = await get(`https://www.googleapis.com/youtube/v3/channels?part=statistics,contentDetails&id=${YT_CHANNEL}&key=${key}`);
    const c = ch && JSON.parse(ch).items?.[0];
    if (c) {
      const up = c.contentDetails.relatedPlaylists.uploads;
      const pl = JSON.parse((await get(`https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId=${up}&key=${key}`)) || '{}');
      const ids = (pl.items || []).map((i) => i.contentDetails.videoId).join(',');
      const vs = ids ? JSON.parse((await get(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${ids}&key=${key}`)) || '{}') : {};
      const videos = Object.fromEntries((vs.items || []).map((v) => [v.id, Number(v.statistics.viewCount)]));
      return { subscribers: Number(c.statistics.subscriberCount), totalViews: Number(c.statistics.viewCount), videos, source: 'api' };
    }
  }
  const rss = await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${YT_CHANNEL}`);
  const videos = {};
  if (rss) for (const entry of rss.split('<entry>').slice(1)) {
    const id = entry.match(/<yt:videoId>([^<]+)/)?.[1];
    const views = entry.match(/<media:statistics views="(\d+)"/)?.[1];
    if (id && views) videos[id] = Number(views);
  }
  const about = await get(`https://www.youtube.com/@${YT_HANDLE}/about`);
  const subscribers = num(about?.match(/([\d.,]+[KkMm]?) subscribers/)?.[1]);
  if (!rss && subscribers == null) return null;
  return { subscribers, totalViews: Object.values(videos).reduce((a, b) => a + b, 0) || null, videos, source: 'public' };
}

/** Prefer new values, but never replace a number with nothing */
function merge(prev, next) {
  if (next == null) return prev ?? null;
  if (typeof next !== 'object' || Array.isArray(next)) return next;
  const out = { ...(prev && typeof prev === 'object' ? prev : {}) };
  for (const [k, v] of Object.entries(next)) out[k] = merge(out[k], v);
  return out;
}

/** Read every source at once and lay the new numbers over `prev`. Never throws for a source that fails. */
export async function collect(prev = {}) {
  const codes = [...new Set([...reels.map((r) => r.code), ...EXTRA_POSTS])];
  const safe = (p) => p.catch((e) => { log('source failed', e.message); return null; });
  const [profiles, likes, yt, tt] = await Promise.all([
    Promise.all(IG_ACCOUNTS.map((u) => safe(instagramProfile(u)))),
    // a few at a time: Instagram stops answering a crowd
    (async () => { const out = []; for (let i = 0; i < codes.length; i += 3) out.push(...await Promise.all(codes.slice(i, i + 3).map((c) => safe(instagramPost(c))))); return out; })(),
    safe(youtube()), safe(tiktok()),
  ]);
  const ok = { reels: likes.filter(Boolean).length, youtube: !!yt, tiktok: !!tt };
  IG_ACCOUNTS.forEach((u, i) => { ok[`instagram:${u}`] = !!profiles[i]; });
  const next = merge(prev, {
    instagram: Object.fromEntries(IG_ACCOUNTS.map((u, i) => [u, profiles[i]])),
    reels: Object.fromEntries(codes.map((c, i) => [c, likes[i]])),
    youtube: yt, tiktok: tt, ...MANUAL,
  });
  const ig = next.instagram;
  ig.likes = codes.reduce((a, c) => a + (next.reels[c]?.likes || 0), 0);
  next.totals = {
    likes: ig.likes + (next.tiktok?.likes || 0),
    followers: [ig.liamvutoronto?.followers, ig.liamvuart?.followers, next.linkedin?.followers, next.youtube?.subscribers].reduce((a, b) => a + (Number(b) || 0), 0),
  };
  const fresh = Object.values(ok).some(Boolean);
  next.updated = fresh ? new Date().toISOString() : prev.updated || null;
  next.ok = ok;
  return { next, fresh };
}
