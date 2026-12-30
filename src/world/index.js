import * as THREE from 'three';
import gsap from 'gsap';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { stations } from '../data.js';
import { photo, softDot, setAnisotropy } from './textures.js';
import { makeStation, makeTunnel, HALL } from './station.js';
import { makeTrain, CAR, NOSE } from './train.js';
import { breathe } from './pictures.js';
import { Camera35 } from './post.js';

/**
 * One 3D world for every subway moment on the site. The intro, the station headers and the ride are
 * all this station seen from different places, so nothing ever has to cut: the canvas itself moves
 * from the intro, to the ride, to the header you arrive at.
 */
const byId = Object.fromEntries(stations.map((s) => [s.id, s]));
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const SHUTTER = 1 / 48; // a 180 degree shutter at 24 frames a second

/* The opening: a train that does not stop here. One steady run through the station. Seconds and metres. */
export const PASS = { v: 26, from: -58 }; // from: where the nose is when it starts
const stopX = -CAR.doors[1]; // the second door of the middle car stops dead ahead of you

export async function createWorld({ still = false, canvas = document.createElement('canvas'), context } = {}) {
  canvas.className = 'world';
  canvas.setAttribute('aria-hidden', 'true');
  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
  if (!renderer.capabilities.isWebGL2) throw new Error('WebGL 2 needed');
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = coarse || (navigator.hardwareConcurrency || 8) <= 4;
  const phone = coarse && Math.min(screen.width, screen.height) < 600;
  // sharpness, and the most pixels it may shade. Phones have dense screens and small headers; tablets the other way round.
  // Any device that cannot keep up lowers its own resolution as it runs (see frame).
  const q = {
    dpr: Math.min(window.devicePixelRatio || 1, phone ? 2 : small && !coarse ? 1.5 : 1.75),
    pixels: phone ? 1.4e6 : coarse ? 2.1e6 : small ? 1.5e6 : 3.2e6,
    mirror: small ? 0.35 : 0.5, shadow: small ? 512 : 1024,
  };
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
  // The station opens first. The train, the car you ride in and the tunnel are filled in behind it (see build).
  const train = new THREE.Group(), cabin = new THREE.Group(), tunnel = makeTunnel(tex);
  train.noseX = NOSE; train.tailX = -NOSE;
  scene.add(st.group, train, cabin);
  train.position.set(-200, 0, HALL.trackZ);
  cabin.position.set(stopX, 0, HALL.nearTrackZ);
  cabin.visible = tunnel.visible = train.visible = false;

  /* ---- lights that move: headlights, the glow from the train's windows, tunnel lamps ---- */
  const head = new THREE.SpotLight(0xfff0d2, 0, 60, 0.62, 0.85, 1.55);
  head.castShadow = true;
  head.shadow.mapSize.set(q.shadow, q.shadow);
  head.shadow.camera.near = 0.5; head.shadow.camera.far = 40;
  head.shadow.bias = -0.0008; head.shadow.radius = 4;
  scene.add(head, head.target);
  const cabinLight = new THREE.RectAreaLight(0xfff3dc, 0, 10, 0.7);
  const cabinFill = new THREE.HemisphereLight(0xfff6e6, 0x8a7f74, 0);
  scene.add(cabinLight, cabinFill);
  const lamp = new THREE.PointLight(0xffd59a, 0, 9, 1.6);
  scene.add(lamp);
  const dot = softDot();
  const flares = [], beams = [];
  function lamps() { for (const s of [1, -1]) {
    const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: new THREE.Color(3.2, 2.8, 2.2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    f.position.set(train.noseX + 0.05, 0.2, s * 0.98);
    train.add(f); flares.push(f);
    const b = new THREE.Mesh(beamGeo, beamMat);
    b.position.set(train.noseX, 0.2, s * 0.98); b.rotation.z = -0.01;
    train.add(b); beams.push(b);
  } }
  // haze in the beam
  const beamGeo = new THREE.CylinderGeometry(2.7, 0.16, 15, 28, 1, true);
  beamGeo.rotateZ(-Math.PI / 2); beamGeo.translate(7.5, 0, 0);
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { uK: { value: 0 }, uT: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vP; varying float vF; void main(){ vP = position; vec4 m = modelViewMatrix * vec4(position,1.); vF = abs(dot(normalize(normalMatrix * normal), normalize(-m.xyz))); gl_Position = projectionMatrix * m; }',
    fragmentShader: `varying vec3 vP; varying float vF; uniform float uK, uT;
      float n(vec3 p) { return sin(p.x * 1.7 + uT) * sin(p.y * 2.9 - uT * .6) * sin(p.z * 2.3 + uT * .4) * .5 + .5; }
      void main() { float a = pow(clamp(1. - vP.x / 15., 0., 1.), 2.) * pow(clamp(vF, 0., 1.), 1.6) * (.55 + .45 * n(vP)); gl_FragColor = vec4(vec3(1., .9, .72) * a * uK, 1.); }`,
  });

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
  // its first look at itself is in an unlit room, not in no room at all: then every surface is prepared once, not twice
  cube.update(renderer, new THREE.Scene());
  const unlit = pmrem.fromCubemap(cubeRT.texture).texture;
  scene.environment = unlit;
  function photograph() {
    const vis = [train.visible, cabin.visible, tunnel.visible, dustPts.visible];
    train.visible = cabin.visible = tunnel.visible = dustPts.visible = false;
    const sx = st.group.position.x; st.group.position.x = 0;
    st.floorMat.userData.u.uShine.value = 0;
    scene.environment = unlit;
    cube.position.set(0.6, 1.5, 1.4);
    cube.update(renderer, scene);
    const next = pmrem.fromCubemap(cubeRT.texture);
    scene.environment = next.texture;
    envRT?.dispose(); envRT = next;
    st.floorMat.userData.u.uShine.value = 1;
    st.group.position.x = sx;
    [train.visible, cabin.visible, tunnel.visible, dustPts.visible] = vis;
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
    st.floor.visible = true; dustPts.visible = true;
  }

  const lens = new Camera35(renderer, { samples: small ? 2 : 4, taps: small ? 9 : 16 });

  /* ================================================================== */
  /* State                                                              */
  /* ================================================================== */
  const S = {
    passT: -1, // the far track
    rideS: 0, rideV: 0, cabinDoors: 1, riding: 0, D: 1, // the near track
    inside: 0, flash: 0, dark: 0, exposure: 1, dim: 0,
    wind: 0, time: 0, idle: 0, flick: 1,
  };
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const body = { pitch: 0, pv: 0, y: 0, yv: 0 };    // the train on its springs
  const swing = { a: 0, v: 0, b: 0, bv: 0 };         // the hanging sign
  let host = null, W = 0, H = 0, headH = 0, pinned = 0, landH = 0, refit = true, skin = null, aspect = 1.6;
  let visible = true, running = false, dead = false, needEnv = true;
  let resolution = 1;
  const base = { p: V(0, 1.55, 6.6), look: V(0, 1.42, -3.6), fov: 42 };

  const BAR = 64; // the nav bar covers this many pixels at the top
  function pose(a) {
    // on a squarer screen the lens opens until both posters beside the name are in the picture
    if (a >= 1) return { p: V(0, 1.55, 6.55), look: V(0, 1.4, -3.6), fov: a > 2 ? 38 : Math.max(42, (Math.atan(0.525 / a) * 360) / Math.PI) };
    return { p: V(0, 1.5, 4.7), look: V(0, 1.24, -3.6), fov: mix(56, 50, smooth(0.45, 1, a)) };
  }

  function size() {
    if (!host) return;
    const r = { w: host.clientWidth || innerWidth, h: pinned || host.clientHeight || innerHeight };
    if (!refit && r.w === W && r.h === H && canvas.dataset.k === String(resolution)) return;
    refit = false;
    W = r.w; H = r.h;
    // the station is always composed for the header, whatever it is showing on right now
    const view = document.querySelector('.station.is-current .hero-view');
    headH = Math.min(H, (pinned ? landH : view?.clientHeight) || H); aspect = W / headH;
    canvas.dataset.k = String(resolution);
    const k = Math.min(q.dpr * resolution, Math.sqrt(q.pixels / (W * H)));
    const w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(H * k));
    renderer.setSize(w, h, false);
    lens.setSize(w, h);
    mirrorRT.setSize(Math.max(2, Math.round(w * q.mirror)), Math.max(2, Math.round(h * q.mirror)));
    Object.assign(base, pose(aspect));
    st.setPortrait(aspect < 1, 2 * (base.p.z - HALL.wallZ) * Math.tan((base.fov * Math.PI) / 360) * aspect);
    const reach = (base.p.z - st.signZ) * Math.tan((base.fov * Math.PI) / 360);
    st.hangSign(base.p.y - 0.08 + reach * (1 - (2 * (BAR + 10)) / headH));
  }

  /* ================================================================== */
  /* Physics, one step                                                  */
  /* ================================================================== */
  function step(dt) {
    S.time += dt;
    const t = S.time;
    let a = null;
    if (S.passT >= 0) a = { x: PASS.from - train.noseX - stopX + PASS.v * S.passT, v: PASS.v, a: 0 };
    const v = a ? a.v : 0;
    train.visible = !!a;
    if (a) {
      // carbody on air springs: it dives under braking and rocks back when it stops
      body.pv += (-body.pitch * 70 - body.pv * 5.5 + a.a * 0.028) * dt;
      body.pitch += body.pv * dt;
      body.yv += (-body.y * 210 - body.yv * 7 + (Math.random() - 0.5) * v * 1.5) * dt;
      body.y += body.yv * dt;
      train.position.set(stopX + a.x, body.y * 0.5, HALL.trackZ);
      train.rotation.z = body.pitch * 0.02;
      train.position.x += body.pitch * 0.9;
    }
    const nose = train.position.x + train.noseX, tail = train.position.x + train.tailX;

    /* light from the train */
    const on = train.visible ? 1 : 0;
    const near = smooth(-70, -14, nose);
    head.intensity = on * 520 * near * (nose < 24 ? 1 : 0.4);
    head.position.set(nose + 0.4, 0.55, HALL.trackZ + 0.2);
    head.target.position.set(nose + 12, 0.75, HALL.trackZ + 0.7);
    beamMat.uniforms.uK.value = on * 0.2 * near; beamMat.uniforms.uT.value = t * 1.4;
    for (const f of flares) {
      const facing = smooth(5, -9, nose - camera.position.x);
      const s = mix(0.6, 7, facing);
      f.scale.set(s, s, 1); f.material.opacity = on * mix(0.12, 0.85, facing) * near;
    }
    if (S.riding > 0.5) {
      cabinLight.position.set(1.4, 2.26, HALL.nearTrackZ); cabinLight.rotation.set(-Math.PI / 2, 0, 0);
      cabinLight.width = 10; cabinLight.height = 0.9; cabinLight.intensity = 2.3;
    } else {
      // the spill from its windows slides along the platform with it
      const l = Math.max(-14, tail), r = Math.min(14, nose - 1);
      const w = Math.max(0, r - l);
      cabinLight.width = Math.max(0.01, w); cabinLight.height = 0.8;
      cabinLight.position.set((l + r) / 2, 1.42, HALL.trackZ + CAR.HALF + 0.03);
      cabinLight.rotation.set(0, Math.PI, 0);
      cabinLight.intensity = on && w > 0 ? 3.1 : 0;
    }

    /* wind: a pressure wave ahead of the nose, then a drag alongside */
    const ahead = v * Math.exp(-(((nose - 1.5) / 7) ** 2));
    const along = nose > 0 && tail < 0 ? v * 0.42 : 0;
    S.wind += ((ahead * 0.55 + along) - S.wind) * Math.min(1, dt * 5);
    const wind = S.wind;

    /* the sign: pendulum with air drag */
    swing.v += (-swing.a * (9.81 / 0.62) - swing.v * 0.55 + wind * 0.11 * (1 + 0.6 * Math.sin(t * 7.3))) * dt;
    swing.a += swing.v * dt;
    swing.bv += (-swing.b * 22 - swing.bv * 0.7 + wind * 0.1 * Math.sin(t * 5.1)) * dt;
    swing.b += swing.bv * dt;
    st.sign.rotation.set(-swing.a * 0.55, swing.b * 0.35, swing.a * 0.25);

    /* dust rides the same air */
    const p = dust.p, dv = dust.v;
    for (let i = 0; i < DUST; i++) {
      const j = i * 3, z = p[j + 2];
      const local = wind * Math.exp(-Math.max(0, z) * 0.35) * 0.8;
      dv[j] += (local + Math.sin(t * 0.4 + i) * 0.03 - dv[j]) * Math.min(1, dt * 3);
      dv[j + 1] += (Math.sin(t * 0.5 + i * 1.7) * 0.03 + local * 0.12 * Math.sin(i + t * 6) - dv[j + 1]) * Math.min(1, dt * 2);
      p[j] += dv[j] * dt; p[j + 1] += dv[j + 1] * dt; p[j + 2] += Math.sin(t * 0.3 + i * 2.1) * 0.02 * dt;
      if (p[j] > 7) p[j] -= 14; if (p[j] < -7) p[j] += 14;
      if (p[j + 1] > 3) p[j + 1] = 0.05; if (p[j + 1] < 0) p[j + 1] = 2.9;
    }
    dustGeo.attributes.position.needsUpdate = true;

    /* one tired tube */
    const buzz = Math.sin(t * 1.3) * Math.sin(t * 0.37 + 2) > 0.62 && Math.sin(t * 41) * Math.sin(t * 23) > -0.1;
    S.flick += ((buzz ? 0.12 : 1) - S.flick) * Math.min(1, dt * 40);
    for (const u of st.tubes) {
      const f = u.flickers ? S.flick : 1;
      u.m.color.copy(st.tubeColor).multiplyScalar(9 * f * (1 - S.dim));
    }
    st.rows[0].intensity = 44 * (0.94 + 0.06 * S.flick) * (1 - S.dim * 0.8);
    st.rows[1].intensity = 30 * (1 - S.dim * 0.8);

    /* the ride: you are still, the city moves */
    const riding = S.riding > 0.5;
    cabin.visible = riding; tunnel.visible = riding;
    cabinFill.intensity = riding ? 0.5 * S.inside : 0;
    if (riding) {
      const D = S.D;
      st.group.position.x = S.rideS < D / 2 ? -S.rideS : D - S.rideS;
      tunnel.position.x = D / 2 - S.rideS;
      cabin.openDoors?.(-1, S.cabinDoors);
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
    return { v, nose, tail };
  }

  /* ================================================================== */
  /* Camera                                                             */
  /* ================================================================== */
  const eye = V(0, 0, 0), look = V(0, 0, 0);
  function aim(m) {
    const t = S.time;
    pointer.x += (pointer.tx - pointer.x) * 0.05; pointer.y += (pointer.ty - pointer.y) * 0.05;
    const drift = still ? 0 : 1 - S.inside;
    eye.copy(base.p); look.copy(base.look);
    let fov = base.fov;
    // a held camera: slow weave, a breath, and it turns a little toward where you point
    eye.x += drift * (Math.sin(t * 0.21) * 0.13 + pointer.x * 0.34);
    eye.y += drift * (Math.sin(t * 0.33) * 0.02 - pointer.y * 0.07);
    look.x += drift * (Math.sin(t * 0.17 + 1) * 0.1 - pointer.x * 0.2);
    // the platform trembles as the train goes by
    const rumble = Math.min(1, Math.abs(m.v) / 18) * smooth(14, 2, Math.abs(Math.min(0, m.nose))) * (train.visible ? 1 : 0);
    eye.y += Math.sin(t * 61) * 0.0045 * rumble; eye.x += Math.sin(t * 47 + 1) * 0.0035 * rumble;
    if (S.inside > 0) { // from the car behind the platform
      const w = S.inside, wide = W / H < 1 ? 74 : 57;
      eye.lerp(V(0, 1.5, 10.0), w);
      look.lerp(V(0, 1.32, -3.6), w);
      fov = mix(fov, wide, w * w);
      const sp = Math.min(1, Math.abs(S.rideV) / 30);
      eye.y += (Math.sin(t * 31) * 0.004 + Math.sin(t * 13.7) * 0.006) * sp * w;
      eye.x += Math.sin(t * 17.3) * 0.006 * sp * w;
      camera.up.set(Math.sin(t * 5.1) * 0.006 * sp * w, 1, 0);
    } else camera.up.set(0, 1, 0);
    camera.position.copy(eye);
    camera.lookAt(look);
    // A full-screen picture is the header with more platform floor under it, so the one turns into the other
    // without a jump. Inside the car the lens takes the whole screen.
    const part = mix(headH, H, S.inside);
    camera.fov = fov; camera.aspect = W / part;
    camera.setViewOffset(W, part, 0, 0, W, H);
    camera.updateMatrixWorld();
  }

  /* ================================================================== */
  /* Frame                                                              */
  /* ================================================================== */
  function draw(m) {
    size();
    // a shadow map is only redrawn while something that throws a shadow is moving
    renderer.shadowMap.autoUpdate = train.visible;
    if (needEnv) { photograph(); needEnv = false; }
    aim(m);
    if (S.inside < 0.6) mirror();
    const fu = lens.film.material.uniforms;
    fu.uExposure.value = 1.34 * S.exposure * (1 - S.dim * 0.35); fu.uFlash.value = S.flash; fu.uDark.value = S.dark;
    const ride = S.riding > 0.5;
    lens.shoot(scene, camera, { shift: still ? 0 : (ride ? -S.rideV : m.v) * SHUTTER, ride, train: [m.tail, m.nose + 0.05], time: S.time });
  }

  let scrolled = -1e4;
  window.addEventListener('scroll', () => { if (window.scrollY > 0) scrolled = performance.now(); }, { passive: true });
  // On a touch screen nothing here answers a pointer, so after a few seconds the station settles and stops drawing.
  // That is most of the battery. A touch, a ride or coming back to the page wakes it.
  let calm = 1, woke = 0;
  const wake = () => { woke = performance.now(); };
  if (coarse) { window.addEventListener('touchstart', wake, { passive: true }); document.addEventListener('visibilitychange', wake); }
  let last = 0, slow = 0, frames = 0;
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (!visible || document.hidden || !host) { last = 0; return; }
    // while the page scrolls, the picture holds still and the page gets the whole frame
    if (!S.riding && now - scrolled < 140) { last = 0; return; }
    const busy = S.riding || S.passT >= 0;
    if (coarse) {
      if (busy || refit || needEnv) woke = now;
      calm += ((now - woke < 9000 ? 1 : 0) - calm) * 0.05;
      if (calm < 0.02) { last = 0; return; }
    }
    // a header at rest only needs a gentle 30 frames a second, and a moving train 60, however fast the screen is
    if (last && now - last < (busy ? 10 : 26)) return;
    const raw = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    let dt = Math.min(raw, 0.1) * (busy ? 1 : calm), m;
    while (dt > 0) { const s = Math.min(dt, 1 / 90); m = step(s); dt -= s; }
    const vr = S.rideS; S.rideV = raw > 0 ? (vr - (S.prevS ?? vr)) / raw : 0; S.prevS = vr;
    draw(m);
    if (raw < 0.2) {
      frames++;
      slow = slow * 0.94 + raw * 0.06;
      if (frames > (busy ? 45 : 20) && slow > (busy ? 0.026 : 0.045) && resolution > (busy ? 0.5 : 0.62)) { resolution = Math.max(0.5, resolution * 0.8); frames = 0; slow = busy ? 0.016 : 0.033; }
    }
  }
  function play() { if (!running && !dead && !still) { running = true; last = 0; requestAnimationFrame(frame); } }
  function once() { if (host && !dead) draw(step(0)); }
  st.group.userData.changed = () => { needEnv = true; if (still) once(); };

  const io = new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; });
  io.observe(canvas);
  if (!coarse && !still) window.addEventListener('pointermove', (e) => { pointer.tx = (e.clientX / innerWidth) * 2 - 1; pointer.ty = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); dead = true; running = false; api.lost?.(); });
  window.addEventListener('resize', () => { refit = true; if (still) requestAnimationFrame(once); });

  function dress(id) {
    if (skin?.id === id) return;
    skin = byId[id];
    st.setSkin(skin);
    needEnv = refit = true;
  }

  const api = {
    canvas,
    get dead() { return dead; },
    /** Resolves when the train and the car are ready to be seen */
    get whole() { return build(); },
    get host() { return host; },
    /** Put the picture in this element. The same canvas, so nothing reloads or flashes. */
    mount(el, id) {
      host = el;
      if (id) dress(id);
      el.prepend(canvas);
      visible = refit = true;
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
    /** Hold the picture at this height while its frame shrinks around it to `to`. 0 lets go. */
    pin(h, to = 0) { pinned = h; landH = to; canvas.style.height = h ? `${h}px` : ''; refit = true; },

    /** The opening: one train runs through, and when it has gone the name is on the wall. */
    pass({ onStart, onReveal }) {
      const wall = st.wallMat.userData.u.uPaint, long = train.noseX - train.tailX;
      const at = (x) => (x - PASS.from) / PASS.v; // when the nose reaches x
      const gone = at(long + 34);
      return gsap.timeline()
        .call(() => { st.setBoard('Arriving'); onStart?.(); }, null, 0.01)
        .fromTo(S, { passT: 0 }, { passT: gone, duration: gone, ease: 'none', immediateRender: false }, 0)
        .to(S, { exposure: 0.8, duration: 1.1, ease: 'sine.inOut' }, at(-34))
        .to(S, { exposure: 1, duration: 0.9, ease: 'sine.inOut' }, at(long - 12))
        .call(() => { wall.value = 1; }, null, at(long / 2)) // painted while the train hides the wall
        .call(() => onReveal?.(), null, at(long + 7))
        .call(() => { S.passT = -1; st.setBoard('1 min'); }, null, gone);
    },
    /** Is the name on the wall? The opening starts without it. */
    paint(on) { st.wallMat.userData.u.uPaint.value = on ? 1 : 0; needEnv = true; },
    /** Straight to a header: no train, camera on its mark */
    rest() {
      gsap.killTweensOf(S);
      st.wallMat.userData.u.uPaint.value = 1;
      Object.assign(S, { passT: -1, inside: 0, riding: 0, flash: 0, dark: 0, exposure: 1, dim: 0, rideS: 0 });
      train.visible = cabin.visible = tunnel.visible = false;
      st.setBoard('1 min');
      if (still) once();
    },
    S,

    /** From one station to another, seen from inside the car. */
    ride(fromId, toId, { fromPlatform, onDoorsShut, onMove, swap, onArrive, onStep, onDone }) {
      gsap.killTweensOf(S);
      const LENGTH = HALL.half * 2 + tunnel.userData.LEN;
      Object.assign(S, { D: LENGTH, rideS: 0, prevS: 0, riding: 1, cabinDoors: 1, passT: -1, flash: 0, dim: 0, exposure: 1, inside: fromPlatform ? 0 : 1 });
      st.wallMat.userData.u.uPaint.value = 1;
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

  /* ---- warm up: compile every material and send every shape and picture to the card before it is shown.
     The station first, so it can open; then, while you look at it, the train, the car and the tunnel. ---- */
  async function compile(root) {
    const seen = new Set(), one = [], done = [];
    root.traverse((o) => { if (o.material && !seen.has(o.material)) { seen.add(o.material); one.push(o); } });
    for (const o of one) { // one surface at a time, so the page can answer in between
      if (dead) return;
      renderer.setRenderTarget(lens.scene); // prepared for the camera's own picture, not for the page
      done.push(renderer.compileAsync(o, camera, scene));
      renderer.setRenderTarget(null);
      await breathe();
    }
    await Promise.all(done);
  }
  let whole = null;
  function build() {
    whole ||= (async () => {
      const made = await makeTrain(tex);
      if (dead) return;
      const car = made.makeCar();
      for (const s of [-1, 1]) { const n = made.makeNeighbour(); n.position.x = s * CAR.pitch; car.add(n); }
      // prepared off stage: nothing joins the scene until it can be drawn without a pause
      const wings = new THREE.Group();
      wings.add(made.train, car, tunnel);
      lamps();
      const extra = [...flares, ...beams];
      wings.add(...extra);
      await compile(wings);
      const pictures = new Set();
      wings.traverse((o) => { for (const m of [o.material].flat()) for (const k of ['map', 'normalMap', 'roughnessMap']) if (m?.[k]) pictures.add(m[k]); });
      for (const t of pictures) { if (dead) return; renderer.initTexture(t); await breathe(); }
      if (dead) return;
      // one tiny picture of it all sends every shape over
      const speck = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }), culled = [];
      const shown = [train.visible, cabin.visible, tunnel.visible], auto = renderer.shadowMap.autoUpdate;
      train.add(...made.train.children, ...extra);
      cabin.add(car); cabin.openDoors = car.openDoors;
      scene.add(tunnel);
      for (const g of [train, cabin, tunnel]) g.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
      train.visible = cabin.visible = tunnel.visible = true;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(speck);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      speck.dispose();
      culled.forEach((o) => { o.frustumCulled = true; });
      [train.visible, cabin.visible, tunnel.visible] = shown;
      renderer.shadowMap.autoUpdate = auto;
      quiet(next);
    })().catch((e) => { if (!dead) { console.warn('The train could not be built, using the flat rides.', e); api.lost?.(); } });
    return whole;
  }

  dress('home');
  Object.assign(base, pose(1.6));
  renderer.setSize(96, 60, false); lens.setSize(96, 60); mirrorRT.setSize(48, 30);
  camera.position.copy(base.p); camera.lookAt(base.look); camera.updateMatrixWorld();
  await compile(scene);
  photograph(); needEnv = false;
  const culled = [];
  scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
  mirror();
  lens.shoot(scene, camera, { shift: 0.1, train: [-40, 40] });
  culled.forEach((o) => { o.frustumCulled = true; });
  W = H = 0; refit = true;
  // the other stations' names and posters follow when the page is quiet
  const quiet = window.requestIdleCallback || ((fn) => setTimeout(fn, 400));
  const queue = ['social', 'art', 'contact', 'case-studies', 'projects'];
  const next = () => {
    const id = queue.shift();
    if (!id || dead) return;
    st.textures(byId[id]).then((ts) => {
      const one = () => { const t = ts.shift(); if (t && !dead) { renderer.initTexture(t); quiet(one); } else quiet(next); };
      one();
    });
  };
  if (!still) setTimeout(build, 120); // with reduced motion there are no rides, so no train
  else setTimeout(next, 1500);
  return api;
}
