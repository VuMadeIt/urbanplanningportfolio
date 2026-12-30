// The bridge between the page and the 3D stations. Everything here is optional: if WebGL 2 is missing
// or anything fails to load, the page keeps its drawn tile walls, train and ride.
import { reduced } from './content.js';

const html = document.documentElement;
let world = null;
let failed = false;

function supported() {
  if (/[?&]flat\b/.test(location.search)) return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch { return false; }
}

if (supported()) html.classList.add('has-world');
else failed = true;

export const world3D = {
  get on() { return !failed; },
  get live() { return failed ? null : world; },
};

/** Resolves to the world, or null when this browser should have the flat version */
export const worldReady = failed ? Promise.resolve(null) : import('./world/index.js')
  .then((m) => m.createWorld({ still: reduced.matches }))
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
  world?.dispose();
  html.classList.remove('has-world', 'world-in');
  onGiveUp.forEach((fn) => fn());
}

const heroOf = (id) => document.querySelector(`#${id} :is(.hero--subway, .hero--bike, .hero--street)`);

/** Show this station's header in 3D, or put the picture away if it has none */
export function headerWorld(id) {
  if (failed || !world) return;
  const el = heroOf(id);
  if (!el) { world.leave(); return; }
  world.rest();
  world.mount(el, id);
  html.classList.add('world-in');
}
/** Is the 3D header of this station what the visitor is looking at right now? */
export function onPlatform(id) {
  const el = document.querySelector(`#${id} .hero--subway`);
  return !!world && !!el && world.host === el && window.scrollY < innerHeight * 0.35;
}
