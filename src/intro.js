import gsap from 'gsap';
import { giveUp } from './subway.js';
import { prime, brakes, chimeOpen, doorsMove, say, sound } from './audio.js';

const PATIENCE = 8000; // how long a visitor who has chosen will wait for the 3D station, in ms

/**
 * The opening. You are sitting on the train. Choose sound or no sound; it pulls into Liam Vu station,
 * the doors open, you stand up and walk out to the name on the wall.
 * `ready` resolves to the 3D world, or to null: then the same two views are still pictures and one fades to the other.
 */
export function runIntro({ ready, hero, onBoarded }) {
  const html = document.documentElement;
  const platform = document.getElementById('platform');
  const tools = platform.querySelector('.intro-tools');
  const skipBtn = platform.querySelector('.intro-skip');
  let tl = null, done = false, chosen = false;

  const heard = prime(['chime-open', 'doors-thud', 'doors-left', 'welcome', 'ride-bed']);
  ready.then(async (w) => {
    if (!w || done) return;
    await w.sit();
    if (done) return;
    w.mount(platform, 'home');
    html.classList.add('world-in');
  });

  function finish({ rolling = false } = {}) {
    if (done) return;
    done = true;
    if (!rolling) tl?.kill();
    window.removeEventListener('keydown', onKey);
    html.classList.remove('is-intro');
    onBoarded({ rolling });
  }

  function flat() {
    tl = gsap.timeline()
      .call(() => brakes(1.6))
      .to(platform.querySelector('.hero-pic'), { scale: 1.06, duration: 1.6, ease: 'power1.inOut' })
      .call(() => { chimeOpen(); doorsMove(0.1); say(['welcome'], { delay: 0.7 }); }, null, 1.2)
      .to(platform, { opacity: 0, duration: 0.6, ease: 'none' }, 1.5)
      .call(() => finish({ rolling: true }));
  }

  async function choose(withSound) {
    if (chosen || done) return;
    chosen = true;
    sound.set(withSound);
    tools.classList.add('is-gone');
    skipBtn.hidden = false; // whatever happens next, there is a way through
    const w = await Promise.race([ready, new Promise((r) => setTimeout(r, PATIENCE, 'late'))]);
    if (done) return;
    if (w === 'late') giveUp();
    if (w === 'late' || !w) { flat(); return; }
    await Promise.race([Promise.all([w.ready('home'), withSound && heard]), new Promise((r) => setTimeout(r, 1200))]);
    // waking the sound engine can hold the page for a moment: let that pass first
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (done) return;
    if (w.dead) { flat(); return; }
    tl = w.alight({
      onBrake: (seconds) => { brakes(seconds); say(['doors-left'], { delay: Math.max(0, seconds - 2.6) }); },
      onDoors: () => { chimeOpen(); doorsMove(0.05); },
      onOut: () => say(['welcome']),
      // the page is yours as soon as the name shows
      onReveal: () => { w.mount(hero, 'home'); finish({ rolling: true }); },
    });
  }

  tools.querySelector('[data-intro-sound]').addEventListener('click', () => choose(true));
  tools.querySelector('[data-intro-quiet]').addEventListener('click', () => choose(false));
  skipBtn.addEventListener('click', () => finish());
  const onKey = (e) => { if (e.key === 'Escape') finish(); };
  window.addEventListener('keydown', onKey);
  gsap.from(tools, { y: 24, opacity: 0, duration: 0.8, delay: 0.3, ease: 'power3.out', clearProps: 'transform,opacity' });

  return {
    skip: () => finish(),
    /** The 3D world gave up: carry on with the still pictures */
    toFlat() { if (tl && !done) finish(); },
  };
}
