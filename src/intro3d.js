import gsap from 'gsap';
import { prime, trainArrives, horn, roomTone, chimeOpen, doorsMove, say, sound, rideSound } from './audio.js';

/** The platform: you wait, the train comes in, you step aboard, it pulls out and there is the name. */
export function runIntro3D({ ready, hero, onBoarded, onReveal, onSkip }) {
  const html = document.documentElement;
  const platform = document.getElementById('platform');
  const tools = platform.querySelector('.intro-tools');
  const skipBtn = platform.querySelector('.intro-skip');
  let tl = null, done = false, boarding = false, cancelled = false;

  const heard = prime(['train-arrive', 'chime-open', 'doors-thud', 'welcome', 'ride-bed']);
  ready.then((w) => {
    if (!w || done) return;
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
    if (boarding || done) return;
    boarding = true;
    sound.set(withSound);
    roomTone(true);
    tools.classList.add('is-gone');
    html.classList.add('is-arriving');
    const w = await ready;
    if (!w || done || cancelled) return;
    await Promise.race([Promise.all([w.ready('home'), withSound && heard]), new Promise((r) => setTimeout(r, 1200))]);
    if (done) return;
    // waking the sound engine can hold the page for a moment: let that pass, so train and sound start together
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (done) return;
    skipBtn.hidden = false;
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
  gsap.from(tools.querySelectorAll('.tile-btn'), { y: 16, opacity: 0, duration: 0.7, stagger: 0.08, delay: 0.15, ease: 'power3.out', clearProps: 'all' });

  return {
    skip: finish,
    /** the 3D world gave up before the train came: let the flat intro take over */
    cancel() { cancelled = true; window.removeEventListener('keydown', onKey); html.classList.remove('is-arriving'); tools.classList.remove('is-gone'); return boarding; },
    get done() { return done; },
  };
}
