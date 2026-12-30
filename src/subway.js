// The bridge between the page and the 3D stations. Everything here is optional: if WebGL 2 is missing
// or anything fails to load, the page keeps the still pictures of the same stations.
import gsap from 'gsap';
import { reduced } from './content.js';
import { startPictures } from './world/pictures.js';

const html = document.documentElement;
let world = null;
let failed = false;

let canvas = null, context = null; // the one this test opens is the one the station uses
function supported() {
  if (/[?&]flat\b/.test(location.search)) return false;
  try {
    canvas = document.createElement('canvas');
    context = canvas.getContext('webgl2', { alpha: true, depth: true, stencil: false, antialias: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
    return !!context;
  } catch { return false; }
}

if (supported()) { html.classList.add('has-world'); startPictures(); }
else failed = true;

export const world3D = {
  get on() { return !failed; },
  get live() { return failed ? null : world; },
};

/** Resolves to the world, or null when this browser should have the flat version */
export const worldReady = failed ? Promise.resolve(null) : import('./world/index.js')
  .then((m) => m.createWorld({ still: reduced.matches, canvas, context }))
  .then((w) => {
    if (failed) { w.dispose(); return null; } // it came too late: the flat station is already open
    world = w;
    w.lost = () => giveUp();
    if (import.meta.env.DEV) window.__world = w;
    return w;
  })
  .catch((e) => { console.warn('3D station unavailable, using the flat one.', e); giveUp(); return null; });

const onGiveUp = new Set();
export function whenFlat(fn) { onGiveUp.add(fn); }
/** Close the 3D station for good and open the flat one */
export function giveUp() {
  if (failed) return;
  failed = true;
  settle();
  world?.dispose();
  html.classList.remove('has-world', 'world-in');
  onGiveUp.forEach((fn) => fn());
}

const viewOf = (id) => document.querySelector(`#${id} .hero-view`);

/** Show this station's header in 3D, or put the picture away if it has none */
export function headerWorld(id) {
  if (failed || !world) return;
  settle();
  const el = viewOf(id);
  if (!el) { world.leave(); return; }
  world.rest();
  world.mount(el, id);
  html.classList.add('world-in');
}
/* The full-screen picture becomes the header: its frame draws up from the bottom and the page follows it */
let landing = null;
export function settle() { landing?.progress(1); }
export function landWorld(id) {
  if (failed || !world) return;
  settle();
  const el = viewOf(id), full = innerHeight, end = el.clientHeight;
  html.classList.add('world-in');
  if (end >= full - 2) { world.mount(el, id); return; }
  world.pin(full, end);
  el.style.height = `${full}px`;
  world.mount(el, id);
  landing = gsap.to(el, {
    height: end, duration: 1.1, ease: 'expo.inOut',
    onComplete: () => { landing = null; el.style.height = ''; world.pin(0); window.dispatchEvent(new Event('landed')); },
  });
}
/** Is the 3D header of this station what the visitor is looking at right now? */
export function onPlatform(id) {
  const el = viewOf(id);
  return !!world && !!el && world.host === el && window.scrollY < innerHeight * 0.35;
}
