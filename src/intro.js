import gsap from 'gsap';
import { giveUp } from './subway.js';
import { prime, trainArrives, horn, roomTone, chimeOpen, doorsMove, rideSound, say, sound } from './audio.js';

const PATIENCE = 8000; // how long a visitor who has chosen will wait for the 3D station, in ms

/**
 * The opening. You are on the platform. Choose sound or no sound; the train comes in, the doors open,
 * you step aboard, and as it pulls out there is the name on the wall.
 * `ready` resolves to the 3D world, or to null: then a still picture of the platform fades into the page.
 */
export function runIntro({ ready, hero, onBoarded }) {
  const html = document.documentElement;
  const platform = document.getElementById('platform');
  const tools = platform.querySelector('.intro-tools');
  const skipBtn = platform.querySelector('.intro-skip');
  let tl = null, done = false, chosen = false;

  const heard = prime(['train-arrive', 'chime-open', 'doors-thud', 'welcome', 'ride-bed']);
  ready.then((w) => {
    if (!w || done) return;
    w.mount(platform, 'home');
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
      .call(() => { chimeOpen(); doorsMove(0.1); say(['welcome'], { delay: 0.7 }); })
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
    const w = await Promise.race([ready, new Promise((r) => setTimeout(r, PATIENCE, 'late'))]);
    if (done) return;
    if (w === 'late') giveUp();
    if (w === 'late' || !w) { flat(); return; }
    await Promise.race([Promise.all([w.ready('home'), withSound && heard]), new Promise((r) => setTimeout(r, 1200))]);
    // waking the sound engine can hold the page for a moment: let that pass, so train and sound start together
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (done) return;
    if (w.dead) { flat(); return; }
    tl = w.arrive({
      onArriving: () => { trainArrives(); horn(0.9); },
      onDoors: () => { chimeOpen(); doorsMove(0.1); say(['welcome'], { delay: 0.7 }); },
      onInside: () => rideSound(1.9, 0.6),
      // the page is yours as soon as the name shows; the train finishes leaving on its own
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
