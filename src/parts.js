import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { reels, FEED_URL } from './data.js';
import { reduced, loadIgScript } from './content.js';

gsap.registerPlugin(ScrollTrigger);

/* ---------------- Reel cards and the player ---------------- */
function reelCard(r) {
  const likes = r.likes ? ` · <span class="nowrap"><span data-stat="reels.${r.code}.likes">${r.likes.toLocaleString('en-CA')}</span> likes</span>` : '';
  const cover = r.cover || `/media/reels/${r.code}.jpg`;
  return `<figure class="reel-card">
    <button class="reel-btn" type="button" data-play="${r.code}" data-title="${r.title.replace(/"/g, '&quot;')}" data-by="${r.by} · ${r.when}" aria-label="Play reel: ${r.title.replace(/"/g, '&quot;')}">
      <img src="${cover}" width="540" height="960" alt="" loading="lazy" decoding="async">
      <span class="play" aria-hidden="true"><svg class="i"><use href="#i-play"/></svg></span>
    </button>
    <figcaption><strong>${r.title}</strong>${r.by}<br>${r.when}${likes}</figcaption>
  </figure>`;
}

async function liveReels() {
  if (!FEED_URL) return null;
  try {
    const data = await (await fetch(FEED_URL)).json();
    const posts = Array.isArray(data) ? data : data.posts || [];
    return posts.slice(0, 10).map((p) => {
      const m = String(p.permalink || '').match(/instagram\.com\/(?:p|reel|tv)\/([^/?#]+)/);
      if (!m) return null;
      return { code: m[1], cover: p.thumbnailUrl || p.mediaUrl, title: (p.caption || 'New reel').split('\n')[0].slice(0, 60), by: '@liamvutoronto', when: p.timestamp ? new Date(p.timestamp).toLocaleDateString('en-CA', { month: 'long', year: 'numeric' }) : '' };
    }).filter(Boolean);
  } catch { return null; }
}

export function keepFocusedInView() {
  document.addEventListener('focusin', (e) => {
    const card = e.target.closest?.('.reel-card');
    const track = card?.closest('.reel-track');
    if (!track) return;
    const t = track.getBoundingClientRect(), c = card.getBoundingClientRect();
    if (c.left < t.left || c.right > t.right) track.scrollBy({ left: c.left < t.left ? c.left - t.left - 8 : c.right - t.right + 8, behavior: reduced.matches ? 'auto' : 'smooth' });
  });
}

export function renderReels() {
  const track = document.querySelector('.reel-track');
  if (track) {
    track.innerHTML = reels.map(reelCard).join('');
    liveReels().then((live) => { if (live?.length) track.innerHTML = live.map(reelCard).join(''); });
  }
  document.querySelectorAll('[data-reel]').forEach((slot) => {
    const r = reels.find((x) => x.code === slot.dataset.reel);
    if (r) slot.innerHTML = reelCard(r);
  });
}

let dlg = null;
let pushed = false;
let getLenisRef = () => null;
/** Close the reel player. silent: the caller is already changing history, so leave it alone */
export function closePlayer({ silent = false } = {}) {
  if (!dlg?.open) return;
  if (silent) pushed = false;
  dlg.close();
}
export function enablePlayer(getLenis) {
  getLenisRef = getLenis;
  dlg = document.getElementById('player');
  const slot = dlg.querySelector('.player-slot');
  const meta = dlg.querySelector('.player-meta');
  let opener = null;
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-play]');
    if (!b || dlg.open || document.querySelector('#ride.is-on')) return;
    opener = b;
    const url = `https://www.instagram.com/reel/${b.dataset.play}/`;
    slot.innerHTML = `<blockquote class="instagram-media" data-instgrm-permalink="${url}?utm_source=ig_embed" data-instgrm-version="14" style="margin:0;width:100%;min-width:0;border:0;padding:0">
      <a class="ig-fallback" href="${url}" target="_blank" rel="noopener">Open this reel on Instagram<small>Loading the player…</small></a></blockquote>`;
    meta.innerHTML = `<strong>${b.dataset.title}</strong> · ${b.dataset.by} · <a class="link" href="${url}" target="_blank" rel="noopener">Open on Instagram</a>`;
    dlg.showModal();
    getLenisRef()?.stop();
    // Back closes the player instead of leaving the station
    history.pushState({ player: true }, '', location.href);
    pushed = true;
    const ig = await loadIgScript();
    if (dlg.open) ig?.Embeds?.process();
  });
  window.addEventListener('popstate', () => { if (dlg.open) { pushed = false; dlg.close(); } });
  dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
  dlg.addEventListener('close', () => {
    slot.innerHTML = '';
    getLenisRef()?.start();
    if (pushed) { pushed = false; history.back(); }
    if (opener?.isConnected && opener.offsetParent) opener.focus({ preventScroll: true });
  });
}

/* ---------------- The line fills as you ride past ---------------- */
/** End each line at its last stop's dot, like a terminus */
export function sizeLines(scope = document) {
  scope.querySelectorAll('.line').forEach((list) => {
    const last = list.lastElementChild;
    if (last && list.offsetHeight) list.style.setProperty('--tail', `${list.offsetHeight - last.offsetTop - 13}px`);
  });
}

export function enableLineMaps() {
  if (reduced.matches) return;
  document.querySelectorAll('.line').forEach((list) => {
    const stops = [...list.children];
    list.classList.add('is-drawing');
    const paint = (p) => {
      const end = stops.at(-1).offsetTop + 0.5;
      stops.forEach((s) => s.classList.toggle('is-lit', p * end >= s.offsetTop - 4));
    };
    const o = { p: 0 };
    gsap.fromTo(o, { p: 0 }, {
      p: 1, ease: 'none',
      onUpdate: () => { list.style.setProperty('--draw', o.p.toFixed(4)); list.style.setProperty('--run', `${(o.p * stops.at(-1).offsetTop).toFixed(1)}px`); paint(o.p); },
      // the head of the line stays level with your eye, a little above the middle of the screen
      scrollTrigger: { trigger: list, start: 'top 58%', end: () => `+=${stops.at(-1).offsetTop || 1}`, scrub: 0.35, invalidateOnRefresh: true },
    });
    paint(0);
  });
}
