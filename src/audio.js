// Real TTC recordings where there are any, synthesized sound for the rest. Nothing plays before the visitor's first touch.
let ctx = null;
let master = null;
let enabled = localStorage.getItem('lv-sound') !== 'off'; // on unless the visitor turned it off

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export const sound = {
  get on() { return enabled; },
  set(on) {
    enabled = on;
    localStorage.setItem('lv-sound', on ? 'on' : 'off');
    if (on) { ensure(); preloadAnnouncements(); }
    window.dispatchEvent(new CustomEvent('soundchange', { detail: on }));
  },
};

function tone(freq, start, dur, { type = 'sine', gain = 0.25, partials = [1] } = {}) {
  const t0 = ctx.currentTime + start;
  partials.forEach((p, i) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq * p;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain / (i + 1), t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  });
}

/** Subway door chime: three falling notes before the doors close */
export function chimeClose() {
  if (!enabled || !ensure()) return;
  if (real('chime-close', 0.55)) return;
  [880, 740, 587].forEach((f, i) => tone(f, i * 0.16, 0.5, { partials: [1, 2.01], gain: 0.22 }));
}
/** Doors open: two rising notes */
export function chimeOpen() {
  if (!enabled || !ensure()) return;
  if (real('chime-open', 0.75)) return;
  [587, 880].forEach((f, i) => tone(f, i * 0.14, 0.45, { partials: [1, 2.01], gain: 0.18 }));
}
/** Streetcar gong: ding ding */
export function gong() {
  if (!enabled || !ensure()) return;
  [0, 0.32].forEach((s) => tone(1180, s, 0.9, { partials: [1, 2.76, 5.4], gain: 0.2 }));
}
/** Bike bell */
export function bell() {
  if (!enabled || !ensure()) return;
  for (let i = 0; i < 6; i++) tone(2350 + (i % 2) * 90, i * 0.045, 0.35, { partials: [1, 2.4], gain: 0.08 });
}
/** Train rumble: filtered noise that swells and fades */
export function rumble(duration = 3, peak = 0.35) {
  if (!enabled || !ensure()) return;
  const len = Math.floor(ctx.sampleRate * duration);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 420;
  const g = ctx.createGain();
  const t0 = ctx.currentTime;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + duration * 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  src.connect(lp).connect(g).connect(master);
  src.start(t0);
}

/* ---------------- Station announcements and the sound of the car ----------------
   public/audio holds real TTC recordings (CC BY 4.0, PascalHD via Wikimedia Commons): "Please stand
   clear of the doors", "Doors will open on the left/right" and the car moving between Museum and
   Queen's Park. The TTC's own voice can't say "Liam Vu", so the station names are synthesized
   (Kokoro, Apache 2.0) and passed through a small PA-speaker filter to sit beside the real clips. */
const buffers = new Map();
const decoded = new Map();
const CLIPS = ['arriving-home', 'welcome', 'stand-clear', 'doors-left', 'doors-right', 'ride-bed', 'train-arrive', 'chime-open', 'chime-close', 'doors-thud',
  ...['social', 'art', 'contact', 'shrine'].map((s) => `arriving-${s}`),
  ...['home', 'social', 'art', 'contact', 'projects', 'case-studies', 'shrine'].map((s) => `next-${s}`)];
/** Fetch and decode ahead of time, without waking the speakers: browsers allow that before a click */
let offline = null;
export function prime(names) {
  const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OC) return Promise.resolve();
  offline ||= new OC(2, 44100, 44100);
  return Promise.all(names.map((n) => clip(n, true).then((b) => b && decoded.set(n, b))));
}
function clip(name, quiet = false) {
  if (!quiet && !ensure()) return Promise.resolve(null);
  if (!buffers.has(name)) {
    buffers.set(name, fetch(`/audio/${name}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((b) => (b ? (ctx || offline).decodeAudioData(b) : null)).catch(() => null));
  }
  return buffers.get(name);
}
export function preloadAnnouncements() { if (enabled) CLIPS.forEach((n) => clip(n).then((b) => b && decoded.set(n, b))); }

let pending = [];   // scheduled clips that have not started yet
let voiceEnd = 0;   // when the last scheduled clip finishes
/** Announcements play to the end and never talk over each other. A new announcement waits for the one
 *  playing now; anything still waiting its turn from an older ride is dropped, since you are going elsewhere. */
export function say(names, { queue = false, delay = 0 } = {}) {
  if (!enabled || !ensure()) return;
  const now = ctx.currentTime;
  if (!queue) {
    pending = pending.filter((p) => {
      if (p.start > now + 0.02) { try { p.src.stop(); } catch {} return false; }
      return true;
    });
    voiceEnd = pending.reduce((m, p) => Math.max(m, p.end), 0);
  }
  Promise.all(names.map(clip)).then((bufs) => {
    let t = Math.max(ctx.currentTime + delay, voiceEnd ? voiceEnd + 0.25 : 0);
    for (const b of bufs) {
      if (!b) continue;
      const src = ctx.createBufferSource();
      src.buffer = b;
      src.connect(master);
      src.start(t);
      const item = { src, start: t, end: t + b.duration };
      pending.push(item);
      src.onended = () => { pending = pending.filter((p) => p !== item); };
      t += b.duration + 0.2;
    }
    voiceEnd = Math.max(voiceEnd, t - 0.2);
  });
}

/* ---------------- The station in 3D ----------------
   train-arrive is a real Toronto Rocket pulling into Dundas (CC BY 3.0, Sky's Trains), cut so that it
   stops 6.6 seconds in, exactly when the train on screen does. The chimes and door sounds are from
   PascalHD's Line 1 recording (CC BY 4.0). */
function real(name, gain = 1, { when = 0, pan = 0 } = {}) {
  const b = decoded.get(name);
  if (!b) { clip(name).then((x) => x && decoded.set(name, x)); return false; }
  const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner();
  s.buffer = b; g.gain.value = gain; p.pan.value = pan;
  s.connect(g).connect(p).connect(master);
  s.start(ctx.currentTime + when);
  return true;
}

/** The train comes in from the left and stops in front of you */
export function trainArrives() {
  if (!enabled || !ensure()) return;
  const asked = ctx.currentTime;
  clip('train-arrive').then((b) => {
    if (!b || !enabled) return;
    const late = Math.max(0, ctx.currentTime - asked);
    const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner();
    const t0 = ctx.currentTime;
    s.buffer = b; g.gain.value = 1.5;
    p.pan.setValueAtTime(-0.85, t0);
    p.pan.linearRampToValueAtTime(-0.5, t0 + 2);
    p.pan.linearRampToValueAtTime(0.1, t0 + 3.4);
    p.pan.linearRampToValueAtTime(0, t0 + 6.6);
    s.connect(g).connect(p).connect(master);
    // under the recording, the floor itself: a low swell you feel more than hear
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(46, t0); o.frequency.linearRampToValueAtTime(29, t0 + 6.5);
    og.gain.setValueAtTime(0.0001, t0); og.gain.exponentialRampToValueAtTime(0.34, t0 + 2.6); og.gain.exponentialRampToValueAtTime(0.0001, t0 + 6.6);
    o.connect(og).connect(master); o.start(t0); o.stop(t0 + 6.8);
    // rail joints under each truck, slowing with the train
    for (let k = 0; k < 9; k++) {
      const at = t0 + 2.3 + k * 0.3 + k * k * 0.026;
      const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), ng = ctx.createGain();
      n.buffer = noise(); f.type = 'bandpass'; f.frequency.value = 210 + (k % 2) * 70; f.Q.value = 2.2;
      for (const d of [0, 0.085 + k * 0.012]) {
        ng.gain.setValueAtTime(0.0001, at + d); ng.gain.linearRampToValueAtTime(0.5 - k * 0.035, at + d + 0.006); ng.gain.exponentialRampToValueAtTime(0.0001, at + d + 0.075);
      }
      n.connect(f).connect(ng).connect(p); n.start(at); n.stop(at + 0.35);
    }
    s.start(t0, late);
  });
}

let noiseBuf = null;
function noise() {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

/** Two short blasts from up the tunnel, softened by distance and echo */
export function horn(delay = 0) {
  if (!enabled || !ensure()) return;
  const t0 = ctx.currentTime + delay;
  const lp = ctx.createBiquadFilter(), out = ctx.createGain(), echo = ctx.createDelay(1), fb = ctx.createGain(), pan = ctx.createStereoPanner();
  lp.type = 'lowpass'; lp.frequency.value = 1150; lp.Q.value = 0.4;
  out.gain.value = 0.075; echo.delayTime.value = 0.19; fb.gain.value = 0.42; pan.pan.value = -0.7;
  lp.connect(out); out.connect(pan); out.connect(echo); echo.connect(fb).connect(echo); echo.connect(pan); pan.connect(master);
  for (const [at, len] of [[0, 0.32], [0.46, 0.5]]) for (const f of [311, 370, 466]) for (const d of [-5, 4]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d;
    g.gain.setValueAtTime(0.0001, t0 + at); g.gain.linearRampToValueAtTime(0.4, t0 + at + 0.05);
    g.gain.setValueAtTime(0.4, t0 + at + len - 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
    o.connect(g).connect(lp); o.start(t0 + at); o.stop(t0 + at + len + 0.02);
  }
  setTimeout(() => pan.disconnect(), (delay + 4) * 1000);
}

/** Door leaves: a breath of air, then the real thud of them seating */
export function doorsMove(delay = 0) {
  if (!enabled || !ensure()) return;
  const t0 = ctx.currentTime + delay;
  const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  n.buffer = noise(); f.type = 'highpass'; f.frequency.setValueAtTime(3800, t0); f.frequency.linearRampToValueAtTime(1500, t0 + 0.5);
  g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.045, t0 + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.62);
  n.connect(f).connect(g).connect(master); n.start(t0); n.stop(t0 + 0.7);
  real('doors-thud', 0.8, { when: delay + 0.1 });
}

/** An empty platform: tube hum and moving air, only just there */
let room = null;
export function roomTone(on) {
  if (!on) {
    if (room) { const { g, stop } = room; g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.5); setTimeout(stop, 2500); room = null; }
    return;
  }
  if (room || !enabled || !ensure()) return;
  const g = ctx.createGain(); g.gain.value = 0.0001; g.gain.setTargetAtTime(1, ctx.currentTime, 0.5); g.connect(master);
  const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), ng = ctx.createGain();
  n.buffer = noise(); n.loop = true; f.type = 'lowpass'; f.frequency.value = 240; ng.gain.value = 0.055;
  n.connect(f).connect(ng).connect(g); n.start();
  const os = [[120, 0.007], [240, 0.004], [360, 0.0022]].map(([hz, v]) => {
    const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'triangle'; o.frequency.value = hz; og.gain.value = v;
    o.connect(og).connect(g); o.start(); return o;
  });
  room = { g, stop: () => { n.stop(); os.forEach((o) => o.stop()); g.disconnect(); } };
}

/** The real car moving: fades in, holds, fades out */
export function rideSound(duration = 2.5, level = 0.9) {
  if (!enabled || !ensure()) return;
  clip('ride-bed').then((b) => {
    if (!b) { rumble(duration, 0.35); return; }
    const s = ctx.createBufferSource();
    const g = ctx.createGain();
    const t0 = ctx.currentTime;
    s.buffer = b;
    s.loop = true;
    s.loopStart = 1; s.loopEnd = b.duration - 1;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(level, t0 + Math.min(0.6, duration * 0.3));
    g.gain.setValueAtTime(level, t0 + duration * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration + 0.6);
    s.connect(g).connect(master);
    s.start(t0, 2 + Math.random() * 10);
    s.stop(t0 + duration + 0.7);
  });
}

/* Browsers keep sound asleep until the visitor touches the page: wake it on the first touch */
['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => { if (enabled) { ensure(); preloadAnnouncements(); } }, { once: true, passive: true }));

/** A heavenly chord for the shrine: soft voices swelling under the spotlight */
export function choir(duration = 4.5) {
  if (!enabled || !ensure()) return;
  const t0 = ctx.currentTime;
  [261.6, 329.6, 392.0, 523.3].forEach((f, i) => {
    for (const detune of [-6, 6]) {
      const o = ctx.createOscillator();
      const flt = ctx.createBiquadFilter();
      const g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = detune;
      flt.type = 'bandpass'; flt.frequency.value = 900 + i * 180; flt.Q.value = 1.2;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.035, t0 + 1.2 + i * 0.15);
      g.gain.setValueAtTime(0.035, t0 + duration - 1.2);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      o.connect(flt).connect(g).connect(master);
      o.start(t0); o.stop(t0 + duration + 0.1);
    }
  });
}

/** Outdoors on the bike lane: birdsong, a little wind, the tick of a freewheel */
export function outdoors(duration = 2.6) {
  if (!enabled || !ensure()) return;
  const t0 = ctx.currentTime;
  // wind: soft filtered noise
  const len = Math.floor(ctx.sampleRate * (duration + 0.5));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const wind = ctx.createBufferSource(); wind.buffer = buf;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
  const wg = ctx.createGain();
  wg.gain.setValueAtTime(0.0001, t0); wg.gain.exponentialRampToValueAtTime(0.05, t0 + 0.5); wg.gain.exponentialRampToValueAtTime(0.0001, t0 + duration + 0.4);
  wind.connect(bp).connect(wg).connect(master); wind.start(t0); wind.stop(t0 + duration + 0.5);
  // birds: quick falling and rising chirps from two or three birds
  const chirp = (at, f0, f1, len2, gain) => {
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + len2);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + len2);
    o.connect(g).connect(master); o.start(at); o.stop(at + len2 + 0.02);
  };
  for (let b = 0; b < 3; b++) {
    let t = t0 + 0.2 + b * 0.55 + Math.random() * 0.3;
    const base = 2600 + b * 700 + Math.random() * 400;
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n && t < t0 + duration; i++) {
      chirp(t, base * 1.25, base * 0.8, 0.07, 0.05);
      t += 0.1 + Math.random() * 0.08;
    }
  }
  // freewheel ticks
  for (let t = t0 + 1.4; t < t0 + duration; t += 0.045) {
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = 'square'; o.frequency.value = 5200;
    g.gain.setValueAtTime(0.012, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
    o.connect(g).connect(master); o.start(t); o.stop(t + 0.015);
  }
}
