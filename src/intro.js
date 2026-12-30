import gsap from 'gsap';
import { giveUp, landWorld } from './subway.js';
import { prime, trainPasses, roomTone, say, sound } from './audio.js';

const PATIENCE = 8000; // how long a visitor who has chosen will wait for the 3D station, in ms

/**
 * The opening. You are on the platform. Choose sound or no sound; one train runs through without stopping,
 * and when it has gone the name is on the wall. Doors, chimes and announcements belong to the rides.
 * `ready` resolves to the 3D world, or to null: then a still picture of the platform fades into the page.
 */
export function runIntro({ ready, onBoarded }) {
  const html = document.documentElement;
  const platform = document.getElementById('platform');
  const tools = platform.querySelector('.intro-tools');
  const skipBtn = platform.querySelector('.intro-skip');
  const whole = ready.then(async (w) => { await w?.whole; return w; }); // the station opens first, its train follows
  let tl = null, done = false, chosen = false;

  const heard = prime(['ride-bed', 'welcome']);
  ready.then((w) => {
    if (!w || done) return;
    w.mount(platform, 'home');
    w.paint(false);
    html.classList.add('world-in');
  });

  function finish({ rolling = false } = {}) {
    if (done) return;
    done = true;
    roomTone(false);
    if (!rolling) tl?.kill();
    window.removeEventListener('keydown', onKey);
    html.classList.remove('is-intro');
    onBoarded({ rolling });
  }

  function flat() {
    tl = gsap.timeline()
      .call(() => { trainPasses(2.2); say(['welcome'], { delay: 1.8 }); })
      .to(platform, { opacity: 0, duration: 0.6, ease: 'none' }, 0.5)
      .call(() => finish({ rolling: true }));
  }

  async function choose(withSound) {
    if (chosen || done) return;
    chosen = true;
    sound.set(withSound);
    roomTone(true);
    tools.classList.add('is-gone');
    skipBtn.hidden = false; // whatever happens next, there is a way through
    const w = await Promise.race([whole, new Promise((r) => setTimeout(r, PATIENCE, 'late'))]);
    if (done) return;
    if (w === 'late') giveUp();
    if (w === 'late' || !w || w.dead) { flat(); return; }
    await Promise.race([Promise.all([w.ready('home'), withSound && heard]), new Promise((r) => setTimeout(r, 1200))]);
    // waking the sound engine can hold the page for a moment: let that pass, so train and sound start together
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (done) return;
    if (w.dead) { flat(); return; }
    tl = w.pass({
      onStart: () => trainPasses(),
      // the page is yours as soon as the name shows; the train finishes leaving on its own
      onReveal: () => { landWorld('home'); finish({ rolling: true }); say(['welcome'], { delay: 0.5 }); },
    });
  }

  tools.querySelector('[data-intro-sound]').addEventListener('click', () => choose(true));
  tools.querySelector('[data-intro-quiet]').addEventListener('click', () => choose(false));
  skipBtn.addEventListener('click', () => finish());
  const onKey = (e) => { if (e.key === 'Escape') finish(); };
  window.addEventListener('keydown', onKey);

  return {
    skip: () => finish(),
    /** The 3D world gave up: carry on with the still pictures */
    toFlat() { if (tl && !done) finish(); },
  };
}
