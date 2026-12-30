import gsap from 'gsap';
import credits from './credits.json';

export const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

/* ---------------- Instagram's embed script, loaded once, only when a reel is played ---------------- */
let igScript = null;
export function loadIgScript() {
  if (igScript) return igScript;
  igScript = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://www.instagram.com/embed.js';
    s.async = true;
    s.onload = () => resolve(window.instgrm);
    s.onerror = () => { igScript = null; resolve(null); };
    document.head.appendChild(s);
  });
  return igScript;
}

export function fillTracks() {
  document.querySelectorAll('.reel-track').forEach(addTrackButtons);
}

/* ---------------- Horizontal tracks: drag with a mouse, buttons for everyone ---------------- */
function addTrackButtons(track) {
  if (track.nextElementSibling?.classList.contains('track-buttons')) return;
  const nav = document.createElement('div');
  nav.className = 'track-buttons';
  nav.innerHTML = `<button type="button" data-dir="-1" aria-label="Scroll back"><svg class="i" style="scale:-1 1" aria-hidden="true"><use href="#i-arrow"/></svg></button>
    <button type="button" data-dir="1" aria-label="Scroll forward"><svg class="i" aria-hidden="true"><use href="#i-arrow"/></svg></button>`;
  nav.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    track.scrollBy({ left: Number(b.dataset.dir) * track.clientWidth * 0.8, behavior: reduced.matches ? 'auto' : 'smooth' });
  });
  track.after(nav);
}
export function enableDrag() {
  document.querySelectorAll('[data-drag]').forEach((track) => {
    let down = false, startX = 0, startLeft = 0, moved = false;
    track.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') return;
      down = true; moved = false; startX = e.clientX; startLeft = track.scrollLeft;
    });
    window.addEventListener('pointermove', (e) => {
      if (!down) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 4) { moved = true; track.classList.add('is-dragging'); }
      track.scrollLeft = startLeft - dx;
    });
    window.addEventListener('pointerup', () => { down = false; track.classList.remove('is-dragging'); });
    track.addEventListener('click', (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); } }, true);
  });
}

/* ---------------- YouTube: poster first, player on demand ---------------- */
export function enableVideos() {
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-yt]');
    if (!btn) return;
    const id = btn.dataset.yt;
    const frame = document.createElement('iframe');
    frame.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
    frame.title = btn.getAttribute('aria-label').replace(/^Play: /, '');
    frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    frame.allowFullscreen = true;
    frame.dataset.poster = '1';
    posters.set(frame, btn);
    btn.replaceWith(frame);
    frame.focus();
  });
}
const posters = new WeakMap();
/** Leaving a station stops its videos: the poster comes back */
export function stopVideos(scope) {
  scope.querySelectorAll('iframe[data-poster]').forEach((f) => { const b = posters.get(f); if (b) f.replaceWith(b); });
  scope.querySelectorAll('video').forEach((v) => v.pause());
}

/* ---------------- Entrances, once: whole blocks, never single lines ---------------- */
const BLOCKS = '.sec-head, .sec-body, .sec--about .wrap > *, .proof > li, .nums > div, .case-photo, .split > *, .work';
const inView = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); inView.unobserve(e.target); }
}, { rootMargin: '0px 0px -6% 0px' });
/** Show anything already on screen (a safety net for fast scrolling) */
export function revealVisible() {
  document.querySelectorAll('.station.is-current [data-in]:not(.is-in)').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.top < innerHeight && r.bottom > 0) { el.classList.add('is-in'); inView.unobserve(el); }
  });
}
export function watchReveals() {
  if (reduced.matches) return;
  document.querySelectorAll(BLOCKS).forEach((el) => { el.dataset.in = ''; inView.observe(el); });
}

/* ---------------- Figures count up once ---------------- */
const countObserver = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    countObserver.unobserve(e.target);
    const el = e.target;
    el.dataset.counted = '1';
    const end = Number(el.dataset.count);
    if (reduced.matches) continue;
    const obj = { v: 0 };
    gsap.to(obj, {
      v: end, duration: end > 100 ? 1.0 : 0.6, ease: 'power3.out',
      onUpdate: () => (el.textContent = Math.round(obj.v).toLocaleString('en-CA')),
    });
  }
}, { threshold: 0.6 });
export function watchCounts() {
  document.querySelectorAll('[data-count]').forEach((el) => countObserver.observe(el));
}

/* ---------------- Credits for every found picture and clip ---------------- */
export function renderCredits() {
  const list = document.querySelector('[data-credits]');
  if (!list) return;
  const used = new Set([...document.querySelectorAll('img[src*="/media/"], video source[src*="/media/"], video[poster*="/media/"]')]
    .map((el) => (el.getAttribute('src') || el.getAttribute('poster')).split('/').pop()));
  const items = credits.filter((c) => used.has(c.file.split('/').pop()) || (c.media === 'video' && used.has(c.file.split('/').pop())));
  list.innerHTML = items.map((c) => `<li><a class="link" href="${c.page}" target="_blank" rel="noopener">${c.title}</a> by ${c.creator}, <a class="link" href="${c.licenseUrl}" target="_blank" rel="noopener">${c.license}</a>, via ${c.via}.</li>`).join('') +
    '<li>Subway announcements and car sounds: <a class="link" href="https://commons.wikimedia.org/wiki/File:TTC_Subway_Line_1_Ambience_-_Museum_to_Union_(Freesound).ogg" target="_blank" rel="noopener">TTC Subway Line 1 Ambience, Museum to Union</a> and <a class="link" href="https://commons.wikimedia.org/wiki/File:TTC_Subway_Line_1_Ambience_-_Dupont_to_St_George_(Freesound).ogg" target="_blank" rel="noopener">Dupont to St George</a> by PascalHD, <a class="link" href="https://creativecommons.org/licenses/by/4.0" target="_blank" rel="noopener">CC BY 4.0</a>, via Wikimedia Commons. Station names voiced with Kokoro (Apache 2.0).</li>' +
    '<li>3D station materials: concrete and trackbed from <a class="link" href="https://polyhaven.com" target="_blank" rel="noopener">Poly Haven</a>, terrazzo and brushed steel from <a class="link" href="https://ambientcg.com" target="_blank" rel="noopener">ambientCG</a>, all CC0. People from the <a class="link" href="https://github.com/microsoft/Microsoft-Rocketbox" target="_blank" rel="noopener">Microsoft Rocketbox</a> avatar library, MIT. Rendered with <a class="link" href="https://threejs.org" target="_blank" rel="noopener">three.js</a>.</li>' +
    '<li>Paintings, sketches, reel covers, portraits and video stills: Liam Vu, from his Instagram and YouTube. Portrait: Canadian Institute of Planners blog. Wetland and river photographs: Liam Vu for the Toronto and Region Conservation Authority.</li>';
}
