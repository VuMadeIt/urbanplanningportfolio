import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { stations } from './data.js';
import { runIntro } from './intro.js';
import { worldReady, world3D, headerWorld, whenFlat } from './subway.js';
import { ride, isRiding, skipRide, ridingTo } from './ride.js';
import { sound } from './audio.js';
import { startLiveStats } from './stats.js';
import {
  reduced, fillTracks, enableDrag, enableVideos, stopVideos, watchReveals, revealVisible, watchCounts, renderCredits,
} from './content.js';
import { renderReels, enablePlayer, closePlayer, enableLineMaps, sizeLines, keepFocusedInView } from './parts.js';

gsap.registerPlugin(ScrollTrigger);

const html = document.documentElement;
const byId = Object.fromEntries(stations.map((s) => [s.id, s]));
const bar = document.getElementById('bar');
const announcer = document.getElementById('announcer');

let current = 'home';
let lenis = null;
let intro = null;
let rides = 0;

// About now lives on the home page: old #/about links still land there
const ALIASES = { about: 'home' };
const hashId = () => location.hash.replace(/^#\/?/, '');
const idFromHash = () => {
  const h = hashId();
  if (Object.hasOwn(ALIASES, h)) return ALIASES[h];
  return Object.hasOwn(byId, h) ? h : 'home';
};
const hashIsValid = () => {
  const h = hashId();
  return h === '' || Object.hasOwn(byId, h) || Object.hasOwn(ALIASES, h);
};

/* ---------------- Boot ---------------- */
renderReels();
fillTracks();
enableDrag();
enableVideos();
renderCredits();
watchReveals();
watchCounts();
startLiveStats();

if (!reduced.matches) {
  lenis = new Lenis({ lerp: 0.12, smoothWheel: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
enablePlayer(() => lenis);
keepFocusedInView();

/* ---------------- Stations ---------------- */
function setStation(id) {
  const prev = document.querySelector('.station.is-current');
  if (prev && prev.id !== id) stopVideos(prev);
  prev?.classList.remove('is-current');
  const el = document.getElementById(id);
  el.classList.add('is-current');
  document.body.dataset.station = id;
  current = id;
  document.title = id === 'home' ? 'Liam Vu · The Urban Planning Influencer' : `${byId[id].name} · Liam Vu`;
  document.querySelectorAll('[data-ride]').forEach((a) => {
    if (a.dataset.ride === id && a.closest('.linemap, .stops-sheet')) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
  lenis?.scrollTo(0, { immediate: true, force: true });
  return el;
}

function arrive(id) {
  const el = document.getElementById(id);
  if (!isRiding() && !intro) headerWorld(id);
  requestAnimationFrame(() => { sizeLines(el); ScrollTrigger.refresh(); lenis?.resize(); revealVisible(); });
  announcer.textContent = id === 'home' ? 'Liam Vu station' : `Arriving at ${byId[id].name}`;
}

/* You are on the platform, and the page rises to meet you */
let rising = null;
function revealHero(id) {
  const el = document.getElementById(id);
  if (!reduced.matches && !world3D.live) { // in 3D the picture itself draws up (landWorld)
    rising?.progress(1).kill();
    rising = gsap.from(el.querySelector('.hero-foot'), { yPercent: 100, duration: 0.9, ease: 'expo.out', clearProps: 'transform' });
  }
  el.querySelector('.hero-name').focus({ preventScroll: true });
}

/* A safety net: whatever is on screen when scrolling stops is shown, even if an observer missed it */
let settleT;
const onScrollSettle = () => { clearTimeout(settleT); settleT = setTimeout(revealVisible, 160); };
if (lenis) lenis.on('scroll', onScrollSettle);
window.addEventListener('scroll', onScrollSettle, { passive: true });

/* ---------------- Riding between stations ---------------- */
function go(id, { push = true, express = false } = {}) {
  if (intro) intro.skip();
  if (isRiding()) {
    if (ridingTo() === id) return; // a double click on the same stop
    skipRide();
  }
  closeSheet();
  closePlayer({ silent: true });
  if (id === current) {
    lenis ? lenis.scrollTo(0) : window.scrollTo({ top: 0, behavior: reduced.matches ? 'auto' : 'smooth' });
    return;
  }
  if (push) history.pushState({ id }, '', id === 'home' ? '#/' : `#/${id}`);
  const from = current;
  current = id;
  rides += 1;
  ride(from, id, {
    speed: express ? 1.9 : rides > 1 ? 1.35 : 1,
    swap: () => { setStation(id); arrive(id); },
    reveal: () => revealHero(id),
  });
}

document.addEventListener('click', (e) => {
  const skip = e.target.closest('a[data-skip]');
  if (skip) {
    e.preventDefault();
    if (intro) intro.skip();
    document.querySelector('.station.is-current .hero-name')?.focus();
    return;
  }
  const a = e.target.closest('a[data-ride]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go(a.dataset.ride);
});
window.addEventListener('hashchange', () => {
  if (!hashIsValid()) history.replaceState(null, '', '#/');
  const id = idFromHash();
  if (id !== current) go(id, { push: false, express: true });
});

/* ---------------- Phone stops sheet ---------------- */
const sheet = document.getElementById('stops-sheet');
const sheetBtn = document.querySelector('.stops-toggle');
function closeSheet({ restoreFocus = false } = {}) {
  if (sheet.hidden) return;
  sheet.hidden = true;
  sheetBtn.setAttribute('aria-expanded', 'false');
  sheetBtn.textContent = 'Stops';
  lenis?.start();
  if (restoreFocus) sheetBtn.focus();
}
function openSheet() {
  sheet.hidden = false;
  sheetBtn.setAttribute('aria-expanded', 'true');
  sheetBtn.textContent = 'Close';
  lenis?.stop();
  if (!reduced.matches) gsap.from(sheet.querySelectorAll('li'), { x: -24, opacity: 0, duration: 0.45, stagger: 0.04, ease: 'power3.out', clearProps: 'all' });
  sheet.querySelector('a')?.focus();
}
sheetBtn.addEventListener('click', () => (sheet.hidden ? openSheet() : closeSheet({ restoreFocus: true })));
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !sheet.hidden) closeSheet({ restoreFocus: true });
  // keep keyboard focus inside the open sheet (the toggle stays reachable to close it)
  if (e.key === 'Tab' && !sheet.hidden) {
    const items = [sheetBtn, ...sheet.querySelectorAll('a')];
    const i = items.indexOf(document.activeElement);
    const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i === -1 || i === items.length - 1 ? 0 : i + 1);
    e.preventDefault();
    items[next].focus();
  }
});

/* ---------------- Sound toggle ---------------- */
const soundBtn = document.querySelector('[data-sound]');
const paintSound = () => {
  soundBtn.setAttribute('aria-pressed', String(sound.on));
  soundBtn.title = sound.on ? 'Sound on' : 'Sound off';
};
soundBtn.addEventListener('click', () => { sound.set(!sound.on); paintSound(); });
window.addEventListener('soundchange', paintSound);
paintSound();

/* ---------------- Resize ---------------- */
let rz;
window.addEventListener('resize', () => {
  clearTimeout(rz);
  rz = setTimeout(() => {
    sizeLines(document.getElementById(current));
  }, 120);
});

/* ---------------- Start ---------------- */
if (!hashIsValid()) history.replaceState(null, '', '#/');
const start = idFromHash();
document.fonts?.ready.then(() => { sizeLines(document.getElementById(current)); ScrollTrigger.refresh(); });
const testSite = html.hasAttribute('data-lab') || /[?&]lab\b/.test(location.search);
if (testSite) enableLineMaps(); // the drawn line is one of the looks there

/* The opening ride. Nothing behind it can be reached until you step off */
function opening() {
  const rest = [bar, document.getElementById('home').querySelectorAll('.hero, .sec, .next-stop')].flatMap((x) => (x instanceof NodeList ? [...x] : [x]));
  rest.forEach((el) => { el.inert = true; });
  setStation('home');
  lenis?.stop();
  intro = runIntro({
    ready: worldReady,
    onBoarded: ({ rolling }) => {
      intro = null;
      lenis?.start();
      rest.forEach((el) => { el.inert = false; });
      if (current === 'home') { if (!rolling) headerWorld('home'); revealHero('home'); }
      document.getElementById('platform')?.remove();
      requestAnimationFrame(() => { sizeLines(document.getElementById(current)); ScrollTrigger.refresh(); lenis?.resize(); revealVisible(); });
    },
  });
}
whenFlat(() => intro?.toFlat());
window.addEventListener('landed', () => { ScrollTrigger.refresh(); lenis?.resize(); revealVisible(); });

if (html.classList.contains('is-intro') && start === 'home') opening();
else {
  html.classList.remove('is-intro');
  document.getElementById('platform')?.remove();
  setStation(start);
  arrive(start);
  worldReady.then((w) => { if (w && !isRiding()) headerWorld(current); });
}

/* The test site: the same page with a panel of things to try (see lab.js) */
if (testSite) import('./lab.js').then((m) => m.openLab({ refresh: () => { sizeLines(); ScrollTrigger.refresh(); lenis?.resize(); revealVisible(); } }));
