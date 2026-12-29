import * as THREE from 'three';
import gsap from 'gsap';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { stations } from '../data.js';
import { photo, softDot, setAnisotropy } from './textures.js';
import { makeStation, makeTunnel, HALL } from './station.js';
import { makeTrain, CAR } from './train.js';
import { Camera35 } from './post.js';
import { person } from './people.js';

/**
 * One 3D world for every subway moment on the site. The opening, the station headers and the ride are
 * all this station and this train seen from different places, so nothing ever has to cut: the canvas
 * itself moves from the opening, to the ride, to the header you arrive at.
 */
const byId = Object.fromEntries(stations.map((s) => [s.id, s]));
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const SHUTTER = 1 / 48; // a 180 degree shutter at 24 frames a second

const stopX = -CAR.doors[1]; // the second door of your car stops dead ahead of the name
const CRUISE = 16;           // metres a second in the tunnel, while you choose
const LAMP = 5;              // the tunnel repeats every five metres

/** Who is riding: [who, x, z, turn, start]. Seats face the aisle; x runs along the car. */
const RIDERS = [
  ['sweater', -0.77, -1.06, 0, 1], ['denim', 0.29, -1.06, 0, 3], ['hijab', -5.68, -1.06, 0, 2], ['cardigan', 5.1, -1.06, 0, 0],
  ['hoodie', -4.25, -0.72, 0.9, 1], ['cardigan', -6.26, 1.06, Math.PI, 3],
];
/** Who is waiting on each platform: [who, share of the screen's half width, z, turn, start] */
const WAITING = {
  home: [['blue', -0.77, 1.35, 0.9, 1], ['hoodie', 0.78, 1.0, -0.8, 2]],
  social: [['blazer', -0.77, 1.2, 0.7, 0], ['vest', 0.78, 0.95, -0.7, 2]],
  'case-studies': [['vest', -0.77, 1.1, 0.8, 1], ['blue', 0.78, 1.3, -1, 3]],
  projects: [['hoodie', -0.77, 1.2, 0.7, 0], ['blazer', 0.78, 1.0, -0.6, 2]],
  art: [['blue', -0.77, 1.0, 1.1, 2], ['vest', 0.78, 1.3, -0.9, 0]],
  contact: [['blazer', -0.77, 1.0, 0.6, 1], ['hoodie', 0.78, 1.25, -0.8, 3]],
};

export async function createWorld({ still = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'world';
  canvas.setAttribute('aria-hidden', 'true');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
  if (!renderer.capabilities.isWebGL2) throw new Error('WebGL 2 needed');
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = coarse || (navigator.hardwareConcurrency || 8) <= 4;
  const q = { dpr: Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75), mirror: small ? 0.35 : 0.5, shadow: small ? 512 : 1024 };
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = true;
  renderer.setPixelRatio(1);
  setAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  RectAreaLightUniformsLib.init();

  await document.fonts?.load('600 100px "Jost Variable"').catch(() => {});
  const [terrazzo, terrazzoRough, steel, steelRough, concrete, trackbed, trackbedNormal] = await Promise.all([
    photo('terrazzo', { srgb: true }), photo('terrazzo-rough'), photo('steel', { srgb: true }), photo('steel-rough'),
    photo('concrete', { srgb: true }), photo('trackbed', { srgb: true }), photo('trackbed-normal'),
  ]);
  const tex = { terrazzo, terrazzoRough, steel, steelRough, concrete, trackbed, trackbedNormal };

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x030303);
  scene.fog = new THREE.FogExp2(0x15120e, 0.012);
  const camera = new THREE.PerspectiveCamera(42, 1.6, 0.05, 160);
  const st = await makeStation(tex);
  const { makeCar, makeNeighbour } = await makeTrain(tex);
  const tunnel = makeTunnel(tex);
  const cabin = makeCar(); // the car you ride in
  for (const s of [-1, 1]) { const n = makeNeighbour(); n.position.x = s * CAR.pitch; cabin.add(n); }
  scene.add(st.group, tunnel, cabin);
  cabin.position.set(stopX, 0, HALL.nearTrackZ);
  cabin.visible = tunnel.visible = false;

  /* ---- lights that move: the car's own strips and the tunnel lamps ---- */
  const cabinLight = new THREE.RectAreaLight(0xfff3dc, 0, 10, 0.9);
  cabinLight.position.set(1.4, 2.26, HALL.nearTrackZ);
  cabinLight.rotation.set(-Math.PI / 2, 0, 0);
  scene.add(cabinLight);
  const cabinFill = new THREE.HemisphereLight(0xfff6e6, 0x8a7f74, 0);
  scene.add(cabinFill);
  const lamp = new THREE.PointLight(0xffd59a, 0, 9, 1.6);
  scene.add(lamp);
  const dot = softDot();

  /* ---- people: they arrive after the room does, so the page never waits long for them ---- */
  const movers = { cabin: [], platform: [] };
  const crowd = new Map();
  const shade = (p, k = 0.7) => { const c = st.contact(k, k * 0.8, 0, 0, 0.6, p.who); c.position.set(0, 0.004, 0); return p; };
  const riders = Promise.all(RIDERS.map(async ([n, x, z, turn, at]) => {
    const p = await person(n, { x, z, turn, at });
    if (p) { cabin.add(shade(p).who); movers.cabin.push(p); }
  }));
  function waiting(id) {
    if (!WAITING[id]) return Promise.resolve([]);
    if (!crowd.has(id)) crowd.set(id, Promise.all(WAITING[id].map(async ([n, side, z, turn, at]) => {
      const p = await person(n, { z, turn, at });
      if (!p) return null;
      p.side = side; p.z = z; p.who.visible = false;
      st.group.add(shade(p).who);
      return p;
    })).then((ps) => ps.filter(Boolean)));
    return crowd.get(id);
  }
  /** Stand them near the edges of the picture, clear of the name, whatever shape the screen is */
  function place() {
    const half = Math.tan((base.fov * Math.PI) / 360) * aspect;
    for (const p of movers.platform) {
      // on a phone there is room for one, standing further back beside the poster
      const tall = aspect < 1, z = tall ? 0.2 : p.z;
      const reach = (base.p.z - z) * half;
      // on wide screens the columns take the edges: stand just inside them
      const x = tall ? 0.56 * reach : Math.sign(p.side) * Math.min(Math.abs(p.side) * reach, (base.p.z - z) * (half / aspect) * 1.3 - 0.18);
      p.who.position.set(x, 0, z);
      p.who.visible = !tall || p.side > 0;
    }
  }

  /* ---- dust in the tube light ---- */
  const DUST = small ? 160 : 320;
  const dust = { p: new Float32Array(DUST * 3), v: new Float32Array(DUST * 3) };
  for (let i = 0; i < DUST; i++) {
    dust.p[i * 3] = (Math.random() - 0.5) * 14; dust.p[i * 3 + 1] = Math.random() * 3; dust.p[i * 3 + 2] = -3 + Math.random() * 7.5;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dust.p, 3));
  const dustPts = new THREE.Points(dustGeo, new THREE.PointsMaterial({ map: dot, size: 0.022, color: 0xffeecb, transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending }));
  dustPts.frustumCulled = false;
  st.group.add(dustPts);

  /* ---- environment: the station photographs itself once per livery, so steel and glass reflect the real room ---- */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
  const cube = new THREE.CubeCamera(0.1, 60, cubeRT);
  let envRT = null;
  function photograph() {
    const vis = [cabin.visible, tunnel.visible, dustPts.visible];
    cabin.visible = tunnel.visible = dustPts.visible = false;
    const sx = st.group.position.x; st.group.position.x = 0;
    st.floorMat.userData.u.uShine.value = 0;
    scene.environment = null;
    cube.position.set(0.6, 1.5, 1.4);
    cube.update(renderer, scene);
    const next = pmrem.fromCubemap(cubeRT.texture);
    scene.environment = next.texture;
    envRT?.dispose(); envRT = next;
    st.floorMat.userData.u.uShine.value = 1;
    st.group.position.x = sx;
    [cabin.visible, tunnel.visible, dustPts.visible] = vis;
  }

  /* ---- the floor's mirror ---- */
  const mirrorRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const mirrorCam = new THREE.PerspectiveCamera();
  st.floorMat.userData.u.uMirror.value = mirrorRT.texture;
  const floorPlane = new THREE.Plane(V(0, 1, 0), 0.0);
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const _q = new THREE.Vector4(), _c = new THREE.Vector4(), _pl = new THREE.Plane();
  function mirror() {
    // look up through the floor from below: same lens, eye reflected in y = 0
    const p = camera.getWorldPosition(V(0, 0, 0)), d = camera.getWorldDirection(V(0, 0, 0));
    mirrorCam.position.set(p.x, -p.y, p.z);
    mirrorCam.up.set(0, 1, 0);
    mirrorCam.lookAt(p.x + d.x, -p.y - d.y, p.z + d.z);
    mirrorCam.updateMatrixWorld();
    mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
    const m = st.floorMat.userData.u.uMirrorMatrix.value;
    // a point on the floor maps to the same place in both pictures, so its texture coordinate is direct
    m.copy(bias).multiply(mirrorCam.projectionMatrix).multiply(mirrorCam.matrixWorldInverse);
    // clip everything under the floor
    _pl.copy(floorPlane).applyMatrix4(mirrorCam.matrixWorldInverse);
    _c.set(_pl.normal.x, _pl.normal.y, _pl.normal.z, _pl.constant);
    const e = mirrorCam.projectionMatrix.elements;
    _q.set((Math.sign(_c.x) + e[8]) / e[0], (Math.sign(_c.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    _c.multiplyScalar(2 / _c.dot(_q));
    e[2] = _c.x; e[6] = _c.y; e[10] = _c.z + 1 - 0.003; e[14] = _c.w;
    mirrorCam.projectionMatrixInverse.copy(mirrorCam.projectionMatrix).invert();
    st.floor.visible = false; dustPts.visible = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(mirrorRT);
    renderer.render(scene, mirrorCam);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = true;
    st.floor.visible = true; dustPts.visible = true;
  }

  const lens = new Camera35(renderer, { samples: small ? 2 : 4, taps: small ? 9 : 16 });

  /* ================================================================== */
  /* State                                                              */
  /* ================================================================== */
  const S = {
    rideS: 0, rideV: 0, cruise: 0, cabinDoors: 1, riding: 0, D: 1, // the near track
    inside: 0, seat: 0, sit: 0, out: 0, dark: 0, exposure: 1, time: 0, flick: 1,
  };
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let host = null, W = 0, H = 0, skin = null, aspect = 1.6;
  let visible = true, running = false, dead = false, needEnv = true;
  let resolution = 1;
  const base = { p: V(0, 1.55, 6.6), look: V(0, 1.42, -3.6), fov: 42 };

  const BAR = 64; // the nav bar covers this many pixels at the top
  function pose(a) {
    if (a >= 1) return { p: V(0, 1.55, 6.55), look: V(0, 1.4, -3.6), fov: a > 2 ? 38 : 42 + Math.max(0, 1.6 - a) * 12 };
    return { p: V(0, 1.5, 4.7), look: V(0, 1.24, -3.6), fov: mix(56, 50, smooth(0.45, 1, a)) };
  }

  function size() {
    if (!host) return;
    const r = { w: host.clientWidth || innerWidth, h: host.clientHeight || innerHeight };
    if (r.w === W && r.h === H && canvas.dataset.k === String(resolution)) return;
    W = r.w; H = r.h; aspect = W / H;
    canvas.dataset.k = String(resolution);
    // never shade more than about 3.2 million pixels, however big the screen
    const k = Math.min(q.dpr * resolution, Math.sqrt((small ? 1.3e6 : 3.2e6) / (W * H)));
    const w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(H * k));
    renderer.setSize(w, h, false);
    lens.setSize(w, h);
    mirrorRT.setSize(Math.max(2, Math.round(w * q.mirror)), Math.max(2, Math.round(h * q.mirror)));
    camera.aspect = aspect;
    Object.assign(base, pose(aspect));
    st.setPortrait(aspect < 1, 2 * (base.p.z - HALL.wallZ) * Math.tan((base.fov * Math.PI) / 360) * aspect);
    const reach = (base.p.z - st.signZ) * Math.tan((base.fov * Math.PI) / 360);
    st.hangSign(base.p.y - 0.08 + reach * (1 - (2 * (BAR + 10)) / H));
    place();
  }

  /* ================================================================== */
  /* Physics, one step                                                  */
  /* ================================================================== */
  function step(dt) {
    S.time += dt;
    const t = S.time;
    for (const p of S.riding > 0.5 ? movers.cabin : movers.platform) p.move(dt);
    if (S.riding > 0.5) for (const p of movers.platform) p.move(dt);

    /* dust in still air */
    const p = dust.p, dv = dust.v;
    for (let i = 0; i < DUST; i++) {
      const j = i * 3;
      dv[j] += (Math.sin(t * 0.4 + i) * 0.03 - dv[j]) * Math.min(1, dt * 3);
      dv[j + 1] += (Math.sin(t * 0.5 + i * 1.7) * 0.03 - dv[j + 1]) * Math.min(1, dt * 2);
      p[j] += dv[j] * dt; p[j + 1] += dv[j + 1] * dt; p[j + 2] += Math.sin(t * 0.3 + i * 2.1) * 0.02 * dt;
      if (p[j] > 7) p[j] -= 14; if (p[j] < -7) p[j] += 14;
      if (p[j + 1] > 3) p[j + 1] = 0.05; if (p[j + 1] < 0) p[j + 1] = 2.9;
    }
    dustGeo.attributes.position.needsUpdate = true;

    /* one tired tube */
    const buzz = Math.sin(t * 1.3) * Math.sin(t * 0.37 + 2) > 0.62 && Math.sin(t * 41) * Math.sin(t * 23) > -0.1;
    S.flick += ((buzz ? 0.12 : 1) - S.flick) * Math.min(1, dt * 40);
    for (const u of st.tubes) {
      const f = u.i === 2 && u.z < 1 ? S.flick : 1;
      u.m.color.copy(st.tubeColor).multiplyScalar(9 * f);
    }
    st.rows[0].intensity = 44 * (0.94 + 0.06 * S.flick);
    st.rows[1].intensity = 30;

    /* the ride: you are still, the city moves */
    const riding = S.riding > 0.5;
    cabin.visible = riding; tunnel.visible = riding;
    cabinLight.intensity = riding ? 2.3 : 0;
    cabinFill.intensity = riding ? 0.5 * S.inside : 0;
    if (riding) {
      const D = S.D;
      if (S.cruise) { S.rideS += S.cruise * dt; if (S.rideS > D / 2 + LAMP / 2) S.rideS -= LAMP; }
      st.group.position.x = S.rideS < D / 2 ? -S.rideS : D - S.rideS;
      tunnel.position.x = D / 2 - S.rideS;
      cabin.openDoors(-1, S.cabinDoors);
      // the nearest lamp lights the car as it goes by
      const { n, lampAt } = tunnel.userData;
      let best = 1e9;
      for (let i = 0; i < n; i++) { const x = tunnel.position.x + lampAt(i); if (Math.abs(x) < Math.abs(best)) best = x; }
      lamp.position.set(best, 1.75, 6.25);
      lamp.intensity = 26 * smooth(6, 0.5, Math.abs(best));
    } else {
      st.group.position.x = 0;
      lamp.intensity = 0;
    }
  }

  /* ================================================================== */
  /* Camera                                                             */
  /* ================================================================== */
  const eye = V(0, 0, 0), look = V(0, 0, 0);
  function aim() {
    const t = S.time;
    pointer.x += (pointer.tx - pointer.x) * 0.05; pointer.y += (pointer.ty - pointer.y) * 0.05;
    const drift = still ? 0 : 1 - S.inside;
    eye.copy(base.p); look.copy(base.look);
    let fov = base.fov;
    // a held camera: slow weave, a breath, and it turns a little toward where you point
    eye.x += drift * (Math.sin(t * 0.21) * 0.1 + pointer.x * 0.28);
    eye.y += drift * (Math.sin(t * 0.33) * 0.02 - pointer.y * 0.06);
    look.x += drift * (Math.sin(t * 0.17 + 1) * 0.08 - pointer.x * 0.16);
    if (S.inside > 0) { // in the car behind the platform
      const w = S.inside, tall = aspect < 1;
      const p = V(0, 1.5, S.out ? 8.7 : 10.0), l = V(0, 1.32, -3.6);
      let wide = tall ? 74 : 57;
      if (S.seat > 0) { // on a red seat, looking across the aisle; the doors are to your left
        const k = S.seat, y = 1.52 - 0.34 * S.sit;
        const sx = tall ? 2.3 : 2.75, u = 1 - k; // up into the aisle first, then along it: never through a pole
        p.set(k * k * sx + 2 * k * u * sx * 0.85, y, k * k * 9.86 + 2 * k * u * 8.6 + u * u * p.z);
        // leaning forward is how a body gets up
        p.z -= Math.sin(Math.PI * S.sit) * 0.22 * k;
        l.lerp(V(tall ? 1.35 : 1.15, tall ? 1.3 : 1.36, 7.2), smooth(0, 1, k));
        wide = mix(wide, tall ? 80 : 60, k);
        if (!still) { l.x += k * pointer.x * 0.5; l.y -= k * pointer.y * 0.18; }
      }
      eye.lerp(p, w);
      look.lerp(l, w);
      fov = mix(fov, wide, w * w);
      const sp = Math.min(1, Math.abs(S.rideV) / 30);
      eye.y += (Math.sin(t * 31) * 0.004 + Math.sin(t * 13.7) * 0.006) * sp * w;
      eye.x += Math.sin(t * 17.3) * 0.006 * sp * w;
      camera.up.set(Math.sin(t * 5.1) * 0.006 * sp * w, 1, 0);
    } else camera.up.set(0, 1, 0);
    camera.position.copy(eye);
    camera.lookAt(look);
    if (camera.fov !== fov || camera.userData.a !== aspect) { camera.fov = fov; camera.userData.a = aspect; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  }

  /* ================================================================== */
  /* Frame                                                              */
  /* ================================================================== */
  function draw() {
    size();
    if (needEnv) { photograph(); needEnv = false; }
    aim();
    if (S.inside < 0.6) mirror();
    const fu = lens.film.material.uniforms;
    fu.uExposure.value = 1.15 * S.exposure; fu.uDark.value = S.dark;
    const ride = S.riding > 0.5;
    lens.shoot(scene, camera, { shift: still || !ride ? 0 : -S.rideV * SHUTTER, ride, time: S.time });
  }

  let last = 0, slow = 0, frames = 0, skipFrame = false;
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (!visible || document.hidden || !host) { last = 0; return; }
    const busy = S.riding > 0.5;
    // a header at rest only needs a gentle 30 frames a second
    if (!busy) { skipFrame = !skipFrame; if (skipFrame) return; }
    const raw = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    step(Math.min(raw, 0.1));
    const vr = S.rideS; S.rideV = S.cruise || (raw > 0 ? (vr - (S.prevS ?? vr)) / raw : 0); S.prevS = vr;
    draw();
    if (busy && raw < 0.2) {
      frames++;
      slow = slow * 0.94 + raw * 0.06;
      if (frames > 45 && slow > 0.026 && resolution > 0.5) { resolution = Math.max(0.5, resolution * 0.8); frames = 0; slow = 0.016; }
    }
  }
  function play() { if (!running && !dead && !still) { running = true; last = 0; requestAnimationFrame(frame); } }
  function once() { if (host && !dead) { step(0); draw(); } }
  st.group.userData.changed = () => { needEnv = true; if (still) once(); };

  const io = new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; });
  io.observe(canvas);
  if (!coarse && !still) window.addEventListener('pointermove', (e) => { pointer.tx = (e.clientX / innerWidth) * 2 - 1; pointer.ty = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); dead = true; running = false; api.lost?.(); });
  window.addEventListener('resize', () => { if (still) requestAnimationFrame(once); });

  function dress(id) {
    if (skin?.id === id) return;
    skin = byId[id];
    st.setSkin(skin);
    for (const p of movers.platform) p.who.visible = false;
    movers.platform = [];
    waiting(id).then((ps) => { if (skin.id !== id || dead) return; movers.platform = ps; place(); if (still) once(); });
    needEnv = true;
  }

  const api = {
    canvas,
    get host() { return host; },
    /** Put the picture in this element. The same canvas, so nothing reloads or flashes. */
    mount(el, id) {
      host = el;
      if (id) dress(id);
      el.prepend(canvas);
      visible = true;
      size();
      if (still) once(); else play();
    },
    dress,
    ready: (id) => st.ready(byId[id]),
    leave() { host = null; canvas.remove(); },
    dispose() {
      dead = true; running = false; host = null;
      gsap.killTweensOf(S);
      io.disconnect();
      canvas.remove();
      renderer.dispose();
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    },
    /** Take a seat: the car is already moving, and will be until you choose. Resolves when the riders are in. */
    sit() {
      gsap.killTweensOf(S);
      const D = HALL.half * 2 + tunnel.userData.LEN;
      Object.assign(S, { D, rideS: D / 2, cruise: still ? 0 : CRUISE, riding: 1, cabinDoors: 0, inside: 1, seat: 1, sit: 1, out: 1, dark: 0, exposure: 1 });
      dress('home');
      return Promise.race([riders, new Promise((r) => setTimeout(r, 2500))]);
    },
    /** The train slows into Liam Vu station, the doors open, you stand up and walk out to the name. */
    alight({ onBrake, onStop, onDoors, onOut, onReveal }) {
      const from = S.rideS, left = S.D - from, T = (2 * left) / CRUISE; // steady braking from the speed you were at
      const o = { s: 0 };
      S.cruise = 0; S.prevS = from;
      return gsap.timeline()
        .call(() => { st.setBoard('Arriving'); onBrake?.(T); }, null, 0.01)
        .to(o, { s: 1, duration: T, ease: 'power1.out', onUpdate: () => { S.rideS = from + o.s * left; } }, 0)
        // people get up just before the train stops
        .to(S, { sit: 0, duration: 1.15, ease: 'power2.inOut' }, T - 0.95)
        .call(() => { st.setBoard('Doors open'); onStop?.(); }, null, T)
        .call(() => onDoors?.(), null, T + 0.12)
        .to(S, { cabinDoors: 1, duration: 0.75, ease: 'power2.inOut' }, T + 0.15)
        .to(S, { seat: 0, duration: 1.35, ease: 'power2.inOut' }, T + 0.05)
        .to(S, { inside: 0, duration: 1.75, ease: 'power2.inOut' }, T + 0.75)
        .call(() => onOut?.(), null, T + 1.6)
        .call(() => { Object.assign(S, { riding: 0, rideS: 0, out: 0 }); st.setBoard('1 min'); onReveal?.(); }, null, T + 2.5);
    },
    /** Straight to a header: camera on its mark */
    rest() {
      gsap.killTweensOf(S);
      Object.assign(S, { inside: 0, seat: 0, sit: 0, out: 0, cruise: 0, riding: 0, dark: 0, exposure: 1, rideS: 0 });
      cabin.visible = tunnel.visible = false;
      st.setBoard('1 min');
      if (still) once();
    },
    S,

    /** From one station to another, seen from inside the car. */
    ride(fromId, toId, { fromPlatform, onDoorsShut, onMove, swap, onArrive, onStep, onDone }) {
      gsap.killTweensOf(S);
      const LENGTH = HALL.half * 2 + tunnel.userData.LEN;
      Object.assign(S, { D: LENGTH, rideS: 0, prevS: 0, riding: 1, cabinDoors: 1, cruise: 0, seat: 0, sit: 0, out: 0, exposure: 1, inside: fromPlatform ? 0 : 1 });
      dress(fromId);
      let turned = false;
      const o = { s: 0 };
      const tl = gsap.timeline({
        onComplete: () => { Object.assign(S, { riding: 0, inside: 0, rideS: 0, dark: 0, exposure: 1 }); onDone?.(); },
      });
      const t0 = fromPlatform ? 0.75 : 0.25;
      if (fromPlatform) tl.to(S, { inside: 1, duration: 0.95, ease: 'power2.inOut' }, 0);
      else tl.fromTo(S, { dark: 1 }, { dark: 0, duration: 0.3, ease: 'none' }, 0);
      tl.to(S, { cabinDoors: 0, duration: 0.6, ease: 'power2.inOut' }, t0)
        .call(() => onDoorsShut?.(), null, t0 + 0.55)
        .call(() => onMove?.(), null, t0 + 0.65)
        .to(S, { exposure: 1.25, duration: 0.5 }, t0 + 1.2)
        .to(o, {
          s: 1, duration: 2.5, ease: 'power2.inOut',
          onUpdate: () => {
            S.rideS = o.s * LENGTH;
            if (o.s >= 0.5 && !turned) { turned = true; dress(toId); swap?.(); }
          },
        }, t0 + 0.7)
        .to(S, { exposure: 1, duration: 0.5 }, t0 + 2.3)
        .call(() => onArrive?.(), null, t0 + 3.2)
        .to(S, { cabinDoors: 1, duration: 0.65, ease: 'power2.inOut' }, t0 + 3.3)
        .to(S, { inside: 0, duration: 1.15, ease: 'power2.inOut' }, t0 + 3.5)
        .call(() => onStep?.(), null, t0 + 4.2);
      return tl;
    },
  };

  /* ---- warm up: compile every material and send every shape and picture to the card before the show,
     so nothing stutters the first time the train or the tunnel comes into view ---- */
  dress('home');
  Object.assign(base, pose(1.6));
  renderer.setSize(96, 60, false); lens.setSize(96, 60); mirrorRT.setSize(48, 30);
  await waiting('home');
  cabin.visible = tunnel.visible = true;
  renderer.setRenderTarget(lens.scene);
  await renderer.compileAsync(scene, camera);           // without reflections, for the self-portrait
  photograph(); needEnv = false;
  cabin.visible = tunnel.visible = true;
  renderer.setRenderTarget(lens.scene);
  await renderer.compileAsync(scene, camera);
  renderer.setRenderTarget(null);
  const culled = [];
  scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
  camera.position.copy(base.p); camera.lookAt(base.look); camera.updateMatrixWorld();
  mirror();
  lens.shoot(scene, camera, { shift: 0.1, ride: true });
  culled.forEach((o) => { o.frustumCulled = true; });
  cabin.visible = tunnel.visible = false;
  W = H = 0;
  // the other stations' names and posters follow when the page is quiet
  const quiet = window.requestIdleCallback || ((fn) => setTimeout(fn, 400));
  const queue = ['social', 'art', 'contact', 'case-studies', 'projects'];
  const next = () => {
    const id = queue.shift();
    if (!id || dead) return;
    waiting(id);
    st.textures(byId[id]).then((ts) => {
      const one = () => { const t = ts.shift(); if (t && !dead) { renderer.initTexture(t); quiet(one); } else quiet(next); };
      one();
    });
  };
  setTimeout(next, 1500);
  return api;
}
