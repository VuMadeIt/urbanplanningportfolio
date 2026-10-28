import gsap from 'gsap';
import { giveUp } from './subway.js';
import { prime, trainArrives, horn, roomTone, chimeOpen, doorsMove, say, sound, rideSound } from './audio.js';

const PATIENCE = 8000; // how long a visitor who has pressed Board will wait for the 3D station, in ms

/** The platform: you wait, the train comes in, you step aboard, it pulls out and there is the name. */
export function runIntro3D({ ready, hero, onBoarded, onReveal, onSkip }) {
  const html = document.documentElement;
  const platform = document.getElementById('platform');
  const tools = platform.querySelector('.intro-tools');
  const skipBtn = platform.querySelector('.intro-skip');
  let tl = null, done = false, boarding = false, cancelled = false, choice = -1;

  const heard = prime(['train-arrive', 'chime-open', 'doors-thud', 'welcome', 'ride-bed']);
  ready.then((w) => {
    if (!w || done || cancelled) return;
    w.mount(platform, 'home');
    html.classList.add('world-in');
  });

  function finish() {
    if (done) return;
    done = true;
    roomTone(false);
    tl?.kill();
    window.removeEventListener('keydown', onKey);
    html.classList.remove('is-intro', 'is-arriving');
    sessionStorage.setItem('lv-boarded', '1');
    onBoarded?.();
  }

  async function board(withSound) {
    if (boarding || done || cancelled) return;
    boarding = true;
    choice = withSound ? 0 : 1;
    sound.set(withSound);
    roomTone(true);
    tools.classList.add('is-gone');
    html.classList.add('is-arriving');
    skipBtn.hidden = false; // whatever happens next, there is a way through
    const w = await Promise.race([ready, new Promise((r) => setTimeout(r, PATIENCE, 'late'))]);
    if (done || cancelled) return;
    if (w === 'late') { giveUp(); return; }
    if (!w) return;
    await Promise.race([Promise.all([w.ready('home'), withSound && heard]), new Promise((r) => setTimeout(r, 1200))]);
    if (done || cancelled) return;
    // waking the sound engine can hold the page for a moment: let that pass, so train and sound start together
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (done || cancelled) return;
    tl = w.arrive({
      onArriving: () => { trainArrives(); horn(0.9); },
      onDoors: () => { chimeOpen(); doorsMove(0.1); say(['welcome'], { delay: 0.7 }); },
      onInside: () => {
        // the camera is now back on the platform, watching the train leave: hand the picture to the header
        w.mount(hero, 'home');
        html.classList.add('is-leaving');
        rideSound(1.9, 0.6);
        skipBtn.hidden = true;
      },
      onReveal: () => { html.classList.remove('is-leaving'); finishSoft(); },
    });
  }
  // the page is yours as soon as the name shows; the train finishes leaving on its own
  function finishSoft() {
    if (done) return;
    done = true;
    roomTone(false);
    window.removeEventListener('keydown', onKey);
    html.classList.remove('is-intro', 'is-arriving');
    sessionStorage.setItem('lv-boarded', '1');
    onBoarded?.({ rolling: true });
    onReveal?.();
  }

  tools.querySelectorAll('.tile-btn').forEach((b, i) => b.addEventListener('click', () => board(i === 0)));
  const skipByHand = () => { if (!done) { finish(); onSkip?.(); } };
  skipBtn.addEventListener('click', skipByHand);
  const onKey = (e) => { if (e.key === 'Escape' || (e.key === 'Enter' && document.activeElement === document.body)) skipByHand(); };
  window.addEventListener('keydown', onKey);
  const entrance = gsap.from(tools.querySelectorAll('.tile-btn'), { y: 16, opacity: 0, duration: 0.7, stagger: 0.08, delay: 0.15, ease: 'power3.out', clearProps: 'all' });

  return {
    skip: finish,
    /**
     * The 3D world gave up. If the train was already coming, go straight home; otherwise the flat intro
     * takes over. Returns the button the visitor had pressed (-1: none yet), or null if they are home.
     */
    cancel() {
      if (tl) { html.classList.remove('is-leaving'); finish(); return null; }
      cancelled = true;
      entrance.progress(1).kill(); // it ends by clearing inline styles, which the flat intro is about to set
      roomTone(false);
      window.removeEventListener('keydown', onKey);
      html.classList.remove('is-arriving');
      tools.classList.remove('is-gone');
      skipBtn.hidden = true;
      return choice;
    },
    get done() { return done; },
  };
}
