import * as THREE from 'three';

// Everything the 3D stations are made of. Photographed materials are CC0 (Poly Haven, ambientCG) in
// public/world; tile, tactile and signs are generated here so they can take each station's colours.

const FONT = '"Jost Variable", Jost, Futura, sans-serif';
const loader = new THREE.TextureLoader();
let aniso = 4;
export function setAnisotropy(n) { aniso = n; }

export function photo(name, { srgb = false, repeat = null } = {}) {
  return loader.loadAsync(`/world/${name}.webp`).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = aniso;
    if (repeat) t.repeat.set(...repeat);
    return t;
  });
}

export function image(src) {
  return loader.loadAsync(src).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; });
}

export function canvasTexture(w, h, draw, { srgb = true, repeat = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  draw(x, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.redraw = (fn) => { x.clearRect(0, 0, w, h); fn(x, w, h); t.needsUpdate = true; };
  return t;
}

function random(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

function dataTexture(data, w, h) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

function normalsFrom(height, w, h, strength) {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const l = height[y * w + ((x + w - 1) % w)], r = height[y * w + ((x + 1) % w)];
      const b = height[((y + h - 1) % h) * w + x], t = height[((y + 1) % h) * w + x];
      const nx = (l - r) * strength, ny = (b - t) * strength;
      const k = 1 / Math.hypot(nx, ny, 1);
      const i = (y * w + x) * 4;
      d[i] = (nx * k * 0.5 + 0.5) * 255;
      d[i + 1] = (ny * k * 0.5 + 0.5) * 255;
      d[i + 2] = (k * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  return dataTexture(d, w, h);
}

export const TILE = { w: 0.56, h: 0.28, cols: 8, rows: 8 };

/** Vitrolite: slabs of glass, each set by hand, so every one leans and ripples a little differently. */
export function tileMaps() {
  const W = 1024, H = 512, { cols, rows } = TILE;
  const tw = W / cols, th = H / rows;
  const rnd = random(1954);
  const height = new Float32Array(W * H);
  const info = new Uint8Array(W * H * 4);
  const tiles = Array.from({ length: cols * rows }, () => ({
    tx: (rnd() - 0.5) * 2, ty: (rnd() - 0.5) * 2, p: rnd() * 6.28, q: rnd() * 6.28, tone: rnd(), f: 1 + rnd(),
  }));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = tiles[Math.floor(y / th) * cols + Math.floor(x / tw)];
      const u = (x % tw) / tw, v = (y % th) / th;
      const ex = Math.min(u, 1 - u) * tw, ey = Math.min(v, 1 - v) * th;
      // rounded corners: distance to the slab's edge, in px
      const cr = 5;
      const edge = ex < cr && ey < cr ? cr - Math.hypot(cr - ex, cr - ey) : Math.min(ex, ey);
      const grout = 1 - Math.min(1, Math.max(0, (edge - 1.1) / 1.2));
      const bevel = Math.min(1, Math.max(0, (edge - 1.4) / 4.5));
      const lean = (u - 0.5) * t.tx + (v - 0.5) * t.ty;
      const ripple = Math.sin(u * 6.28 * t.f + t.p) * Math.sin(v * 5 + t.q);
      height[y * W + x] = (1 - (1 - bevel) ** 2) * 1.6 + lean * 1.15 + ripple * 0.045 - grout * 0.6;
      const i = (y * W + x) * 4;
      info[i] = t.tone * 255;
      info[i + 1] = grout * 255;
      info[i + 2] = Math.floor(t.p * 40) % 256;
      info[i + 3] = 255;
    }
  }
  return { normal: normalsFrom(height, W, H, 1.0), info: dataTexture(info, W, H) };
}

/** Glazed brick in running bond, each one fired and laid a little differently. */
export function brickMaps() {
  const W = 1024, H = 1024, cols = 8, rows = 16, tw = W / cols, th = H / rows, rnd = random(1921);
  const height = new Float32Array(W * H), info = new Uint8Array(W * H * 4);
  const bricks = Array.from({ length: cols * rows }, () => ({ tx: rnd() - 0.5, ty: rnd() - 0.5, tone: rnd() }));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const r = Math.floor(y / th), sx = (x + (r % 2) * tw * 0.5) % W, b = bricks[r * cols + Math.floor(sx / tw)];
    const u = (sx % tw) / tw, v = (y % th) / th, edge = Math.min(Math.min(u, 1 - u) * tw, Math.min(v, 1 - v) * th);
    const grout = 1 - Math.min(1, Math.max(0, (edge - 2.6) / 1.6)), bevel = Math.min(1, Math.max(0, (edge - 3) / 5));
    height[y * W + x] = (1 - (1 - bevel) ** 2) * 2.4 + (u - 0.5) * b.tx * 2 + (v - 0.5) * b.ty * 1.6 + rnd() * 0.12 - grout * 1.2;
    const i = (y * W + x) * 4; info[i] = b.tone * 255; info[i + 1] = grout * 255; info[i + 2] = Math.floor(b.tone * 977) % 256; info[i + 3] = 255;
  }
  return { normal: normalsFrom(height, W, H, 1), info: dataTexture(info, W, H) };
}

/** Road surface: a light field of stones, to be tinted */
export function grain(seed) {
  return canvasTexture(512, 512, (x) => {
    const rnd = random(seed); x.fillStyle = '#c8c8c8'; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) { const k = 120 + rnd() * 135; x.fillStyle = `rgba(${k},${k},${k},.55)`; x.beginPath(); x.arc(rnd() * 512, rnd() * 512, 0.6 + rnd() * 1.9, 0, 7); x.fill(); }
  }, { repeat: true });
}

/** The yellow warning strip: rows of flat-topped domes. */
export function tactileNormal() {
  const N = 256, k = 4, height = new Float32Array(N * N);
  const s = N / k;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = Math.hypot((x % s) - s / 2, (y % s) - s / 2) / s;
    height[y * N + x] = Math.min(1, Math.max(0, (0.34 - d) / 0.14)) * 7;
  }
  return normalsFrom(height, N, N, 0.55);
}

/** Rolled steel is never flat: long soft dents that pull reflections into streaks. */
export function panelNormal() {
  const W = 1024, H = 128, height = new Float32Array(W * H);
  const rnd = random(77);
  const waves = Array.from({ length: 9 }, (_, i) => ({ f: 1 + i + Math.floor(rnd() * 3), p: rnd() * 6.28, a: 1 / (1 + i * 0.55), g: Math.round(rnd() * 1.4) }));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0;
    for (const w of waves) v += w.a * Math.sin((x / W) * 6.283 * w.f + w.p + Math.sin((y / H) * 6.283 * w.g) * 0.5);
    height[y * W + x] = v;
  }
  return normalsFrom(height, W, H, 6.0);
}

/** A station name as a mask: white where the glass is painted. Drawn to fill its own box. */
export function nameMask(text) {
  if (text.includes('\n')) return stackedMask(text.toUpperCase().split('\n'));
  const label = text.toUpperCase();
  const probe = document.createElement('canvas').getContext('2d');
  const size = 300, cap = size * 0.7, stem = size * 0.142, gap = -6;
  // Jost's J is a bare stroke, so PROJECTS reads PROIECTS. This wall gets a J with a hook.
  const J = size * 0.37;
  const type = (x, k) => { x.font = `600 ${size * k}px ${FONT}`; x.letterSpacing = `${gap * k}px`; };
  type(probe, 1);
  const parts = label.split(/(J)/).filter(Boolean).map((t) => ({ t, w: t === 'J' ? J : probe.measureText(t).width }));
  const w = parts.reduce((sum, p) => sum + p.w, 0);
  const W = 2048, H = Math.max(64, Math.round((W * cap) / w));
  const t = canvasTexture(W, H, (x) => {
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
    const k = (W - 16) / w, base = H - (H - cap * k) / 2;
    type(x, k);
    x.fillStyle = x.strokeStyle = '#fff';
    x.textBaseline = 'alphabetic';
    let at = 8;
    for (const p of parts) {
      if (p.t === 'J') {
        const r = J * 0.36 * k, right = at + (J - stem * 0.95) * k;
        x.lineWidth = stem * k;
        x.beginPath(); x.moveTo(right, base - cap * k); x.lineTo(right, base - r - (stem / 2) * k);
        x.arc(right - r, base - r - (stem / 2) * k, r, 0, Math.PI * 0.86); x.stroke();
      } else x.fillText(p.t, at, base);
      at += p.w * k;
    }
  }, { srgb: false });
  t.aspect = W / H;
  return t;
}

/** The same mask over two lines, for tall screens */
function stackedMask(lines) {
  const W = 1024, size = 300, cap = size * 0.7, gap = cap * 0.32;
  const p = document.createElement('canvas').getContext('2d');
  p.font = `600 ${size}px ${FONT}`; p.letterSpacing = '-6px';
  const w = Math.max(...lines.map((l) => p.measureText(l).width)), k = (W - 16) / w;
  const H = Math.round((cap * lines.length + gap * (lines.length - 1)) * k + 16);
  const t = canvasTexture(W, H, (x) => {
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
    x.font = `600 ${size * k}px ${FONT}`; x.letterSpacing = `${-6 * k}px`; x.fillStyle = '#fff'; x.textAlign = 'center';
    lines.forEach((l, i) => x.fillText(l, W / 2, 8 + (cap * (i + 1) + gap * i) * k));
  }, { srgb: false });
  t.aspect = W / H;
  return t;
}

export function softDot() {
  return canvasTexture(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.18, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  });
}

export function softShadow() {
  return canvasTexture(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 14, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,0.85)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  });
}

/** The hanging platform sign: line bullet, line name, and the amber next-train board. */
export function drawPlatformSign(time) {
  return (x, W, H) => {
    x.fillStyle = '#0d0d0e'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#ffc72c'; x.beginPath(); x.arc(H / 2, H / 2, H * 0.3, 0, 7); x.fill();
    x.fillStyle = '#121212'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `700 ${H * 0.42}px ${FONT}`; x.fillText('1', H / 2, H * 0.53);
    x.textAlign = 'left'; x.fillStyle = '#f4f4f1';
    x.font = `600 ${H * 0.34}px ${FONT}`; x.fillText('Liam Vu Line', H * 0.98, H * 0.53);
    x.textAlign = 'right'; x.fillStyle = '#ffb400';
    x.font = `600 ${H * 0.34}px ${FONT}`; x.fillText(time, W - H * 0.35, H * 0.53);
  };
}

export function columnSign(name) {
  return canvasTexture(512, 128, (x, W, H) => {
    x.fillStyle = '#0d0d0e'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#ffc72c'; x.beginPath(); x.arc(64, 64, 34, 0, 7); x.fill();
    x.fillStyle = '#121212'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `700 46px ${FONT}`; x.fillText('1', 64, 68);
    x.textAlign = 'left'; x.fillStyle = '#f4f4f1';
    let s = 60; x.font = `600 ${s}px ${FONT}`;
    while (x.measureText(name).width > 372 && s > 24) { s -= 2; x.font = `600 ${s}px ${FONT}`; }
    x.fillText(name, 118, 68);
  });
}

/** Small print on the train: destination board, number, door notices. */
export function trainDecals() {
  return canvasTexture(1024, 512, (x) => {
    x.fillStyle = '#0a0a0b'; x.fillRect(0, 0, 1024, 128);
    x.fillStyle = '#ffa31a'; x.font = `600 84px ${FONT}`; x.textBaseline = 'middle'; x.textAlign = 'center';
    x.fillText('1  LIAM VU', 512, 68);
    x.fillStyle = '#da251d'; x.font = `700 italic 120px ${FONT}`; x.fillText('TTC', 170, 210);
    x.font = `600 92px ${FONT}`; x.fillText('6026', 512, 210);
    x.fillStyle = '#1d62b5'; x.fillRect(800, 144, 128, 128);
    x.strokeStyle = '#fff'; x.lineWidth = 9; x.beginPath(); x.arc(862, 222, 28, 0.2, 4.4); x.stroke();
    x.beginPath(); x.moveTo(852, 176); x.lineTo(858, 212); x.lineTo(886, 214); x.lineTo(898, 244); x.stroke();
    x.fillStyle = '#fff'; x.beginPath(); x.arc(850, 164, 9, 0, 7); x.fill();
    x.fillStyle = '#ffc72c'; x.fillRect(0, 300, 1024, 90);
    x.fillStyle = '#121212'; x.font = `600 52px ${FONT}`; x.fillText('Please stand clear of the doors', 512, 348);
    x.fillStyle = '#fff'; x.fillRect(0, 400, 1024, 112);
  });
}

/** The cab: black mask, big windshield, amber destination, silver chin. */
export function cabFace() {
  return canvasTexture(512, 512, (x, W, H) => {
    x.fillStyle = '#b9bdc2'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#08090a';
    x.beginPath(); x.moveTo(20, 40); x.lineTo(492, 40); x.lineTo(500, 300); x.quadraticCurveTo(256, 380, 12, 300); x.closePath(); x.fill();
    x.fillStyle = '#ffa31a'; x.font = `600 40px ${FONT}`; x.textAlign = 'center'; x.fillText('LIAM VU', 256, 82);
    x.fillStyle = '#1b2126';
    x.fillRect(36, 110, 130, 176); x.fillRect(186, 110, 140, 200); x.fillRect(346, 110, 130, 176);
    x.fillStyle = '#da251d'; x.font = `700 italic 52px ${FONT}`; x.fillText('TTC', 256, 420);
    x.fillStyle = '#0c0c0d'; x.fillRect(16, 372, 100, 62); x.fillRect(396, 372, 100, 62); x.fillRect(0, 470, 512, 42);
  });
}

/** Car cards: the strip of ads above the windows is Liam's own work. */
export async function carCards(sources) {
  const imgs = await Promise.all(sources.map((s) => new Promise((ok) => {
    const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = s;
  })));
  const grounds = ['#f4f0e6', '#ffc72c', '#da251d', '#0b4ea2'];
  return canvasTexture(2048, 256, (x, W, H) => {
    const n = 4, w = W / n;
    for (let i = 0; i < n; i++) {
      x.fillStyle = grounds[i]; x.fillRect(i * w, 0, w, H);
      for (let j = 0; j < 2; j++) {
        const im = imgs[(i * 2 + j) % imgs.length];
        if (!im) continue;
        const bw = w / 2 - 18, bh = H - 28;
        const k = Math.max(bw / im.width, bh / im.height);
        const sw = bw / k, sh = bh / k;
        x.drawImage(im, (im.width - sw) / 2, (im.height - sh) * 0.35, sw, sh, i * w + 12 + j * (w / 2 - 6), 14, bw, bh);
      }
      x.fillStyle = '#4a4d50'; x.fillRect(i * w - 3, 0, 6, H);
    }
  });
}
