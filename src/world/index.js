import * as THREE from 'three';
import gsap from 'gsap';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { stations } from '../data.js';
import { photo, image, softDot, setAnisotropy } from './textures.js';
import { makeStation, makeTunnel, HALL } from './station.js';
import { makeTrain, CAR } from './train.js';
import { Camera35 } from './post.js';
import { makeUnderpass, makeStreet, TRAM } from './streets.js';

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

/* The arrival, as a train does it: steady speed, then constant braking to a stop. Seconds and metres. */
export const ARRIVE = { T: 6.6, brake: 4.2, v: 18.5 };
const stopX = -CAR.doors[1]; // the second door of the middle car stops dead ahead of you
function arrival(t) {
  const { T, brake, v } = ARRIVE;
  const a = v / brake, cruise = T - brake;
  if (t >= T) return { x: 0, v: 0, a: 0 };
  if (t < cruise) return { x: -(v * brake) / 2 - v * (cruise - t), v, a: 0 };
  const r = T - t;
  return { x: -(a * r * r) / 2, v: a * r, a: -a };
}
function departure(t) {
  const a = 9.5; // brisker than a real one: you have a website to read
  return { x: (a * t * t) / 2, v: a * t, a };
}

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
  const { train, makeCar } = await makeTrain(tex);
  const tunnel = makeTunnel(tex);
  const cabin = makeCar(); // the car you ride in
  scene.add(st.group, train, tunnel, cabin);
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
  scene.add(cabinLight);
  const lamp = new THREE.PointLight(0xffd59a, 0, 9, 1.6);
  scene.add(lamp);
  const dot = softDot();
  const flares = [1, -1].map((s) => {
    const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: new THREE.Color(3.2, 2.8, 2.2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    f.position.set(train.noseX + 0.05, 0.2, s * 0.98);
    train.add(f);
    return f;
  });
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
  const beams = [1, -1].map((s) => {
    const b = new THREE.Mesh(beamGeo, beamMat);
    b.position.set(train.noseX, 0.2, s * 0.98); b.rotation.z = -0.01;
    train.add(b);
    return b;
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

  /* ---- loose pages from his sketchbook: light, flat, and in the way of the wind ---- */
  const PAGE = 0.3;
  const pages = (await Promise.all(['port-lands-2025', 'streetcar-stop-on-spadina-avenue-at-sullivan', 'art-yzd-experience-centre', 'ttc-line-1-subway-train-at-dundas-poster', 'sunset-toronto-skyline-panorama-crop-from-snake']
    .map((n) => image(`/media/sketch/${n}.jpg`).catch(() => null)))).filter(Boolean).map((t, i) => {
    const w = PAGE * 1.32;
    const geo = new THREE.PlaneGeometry(w, w / 1.42, 8, 5); geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.5, color: 0xf0ece2 });
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    st.group.add(m);
    const home = [[-1.35, 2.0], [0.62, 1.25], [1.55, 2.55], [-0.35, 2.75], [-2.6, 1.3]][i];
    return { m, base: geo.attributes.position.array.slice(), home, p: V(home[0], 0.012, home[1]), v: V(0, 0, 0), r: new THREE.Euler(0, i * 1.9 + 0.4, 0), w: V(0, 0, 0), curl: 0, k: 0.8 + ((i * 7) % 5) * 0.12 };
  });

  /* ---- environment: the station photographs itself once per livery, so steel and glass reflect the real room ---- */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
  const cube = new THREE.CubeCamera(0.1, 60, cubeRT);
  let envRT = null;
  function photograph() {
    const vis = [train.visible, cabin.visible, tunnel.visible, dustPts.visible];
    train.visible = cabin.visible = tunnel.visible = dustPts.visible = false;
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
    [train.visible, cabin.visible, tunnel.visible, dustPts.visible] = vis;
  }

  function photographPlace(p) {
    const hide = [p.tram, p.cockpit].filter(Boolean).filter((o) => o.visible); hide.forEach((o) => { o.visible = false; });
    p.scene.environment = null;
    cube.position.set(0.6, 1.5, 1.4);
    cube.update(renderer, p.scene);
    const next = pmrem.fromCubemap(cubeRT.texture);
    p.scene.environment = next.texture; p.env?.dispose(); p.env = next;
    hide.forEach((o) => { o.visible = true; });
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
    trainT: -1, departT: -1, doors: 0, lead: 0,  // the far track
    rideS: 0, rideV: 0, cabinDoors: 1, riding: 0, D: 1, // the near track
    walk: 0, inside: 0, flash: 0, dark: 0, exposure: 1, dim: 0,
    wind: 0, time: 0, idle: 0, flick: 1,
  };
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const body = { pitch: 0, pv: 0, y: 0, yv: 0 };    // the train on its springs
  const swing = { a: 0, v: 0, b: 0, bv: 0 };         // the hanging sign
  // the stops above the tracks, built when someone first heads there
  const places = {}, builders = { 'case-studies': makeUnderpass, projects: makeStreet };
  let place = null; // null: down in the station
  function placeOf(id) {
    if (!builders[id]) return null;
    if (!places[id]) {
      const p = places[id] = builders[id](tex, byId[id]);
      p.wall.ready.then(() => { p.fresh = true; W = 0; if (still) once(); });
      p.fresh = true;
    }
    return places[id];
  }
  Object.assign(S, { tramX: 80, tramV: 0, bike: 0, bikeV: 0, bikeX: 0, lit: 0, moving: 0 });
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
    if (place) {
      const wide = 2 * (base.p.z - place.wallZ) * Math.tan((base.fov * Math.PI) / 360) * aspect;
      if (aspect < 1) base.look.y = place.kind === 'bike' ? 1.5 : 1.7; else if (place.kind === 'streetcar') base.look.y = 1.62;
      place.wall.layout(aspect < 1, wide);
      const reach = (base.p.z - 1.15) * Math.tan((base.fov * Math.PI) / 360);
      if (place.park) place.park((base.p.z - 0.8) * Math.tan((base.fov * Math.PI) / 360) * aspect, aspect < 1);
      if (place.sign) { place.sign.g.visible = aspect >= 1; place.sign.g.position.y = Math.min(3.4, base.p.y - 0.08 + reach * (1 - (2 * (BAR + 10)) / H) + 0.4); }
      // the stop pole stands under its link on the page
      if (place.pole) { // on a phone it moves across the road, clear of the name
        const z = aspect < 1 ? -4.5 : 0.95;
        place.pole.position.set((base.p.z - z) * Math.tan((base.fov * Math.PI) / 360) * aspect * (aspect < 1 ? 0.89 : 0.88), 0, z);
      }
      return;
    }
    st.setPortrait(aspect < 1, 2 * (base.p.z - HALL.wallZ) * Math.tan((base.fov * Math.PI) / 360) * aspect);
    const reach = (base.p.z - st.signZ) * Math.tan((base.fov * Math.PI) / 360);
    st.hangSign(base.p.y - 0.08 + reach * (1 - (2 * (BAR + 10)) / H));
  }

  /* ================================================================== */
  /* Physics, one step                                                  */
  /* ================================================================== */
  function step(dt) {
    S.time += dt;
    const t = S.time;
    let a = null;
    if (S.departT >= 0) a = departure(S.departT);
    else if (S.trainT >= 0) a = arrival(S.trainT);
    const v = a ? a.v : 0;
    train.visible = !!a && a.x < 95;
    if (a) {
      // carbody on air springs: it dives under braking and rocks back when it stops
      body.pv += (-body.pitch * 70 - body.pv * 5.5 + a.a * 0.028) * dt;
      body.pitch += body.pv * dt;
      body.yv += (-body.y * 210 - body.yv * 7 + (Math.random() - 0.5) * v * 1.5) * dt;
      body.y += body.yv * dt;
      train.position.set(stopX + a.x, body.y * 0.5, HALL.trackZ);
      train.rotation.z = body.pitch * 0.02;
      train.position.x += body.pitch * 0.9;
      train.openDoors(S.doors);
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
      cabinLight.position.set(0, 2.24, HALL.nearTrackZ); cabinLight.rotation.set(-Math.PI / 2, 0, 0);
      cabinLight.width = 9; cabinLight.height = 1.6; cabinLight.intensity = 1.5;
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

    /* paper: gravity, lift, drag, tumble, floor */
    for (const g of pages) {
      const gust = wind * g.k * Math.exp(-g.p.z * 0.32) * (0.75 + 0.45 * Math.sin(t * 9 + g.home[0] * 5));
      const airborne = g.p.y > 0.02;
      const flat = Math.abs(Math.cos(g.r.x) * Math.cos(g.r.z));
      const rel = gust - g.v.x;
      g.v.x += rel * (airborne ? 2.6 : gust > 2.4 ? 1.3 : 0) * dt;
      const lift = Math.max(0, gust - 2.6) * 3.4 * Math.exp(-g.p.y * 1.25);
      g.v.y += (-9.81 + lift - g.v.y * (airborne ? 3 + flat * 5.5 : 0)) * dt;
      g.v.z += ((airborne ? 0.5 * Math.sin(t * 3 + g.home[1] * 7) + (g.home[1] - g.p.z) * 0.6 : 0) - g.v.z * 1.6) * dt;
      if (airborne) {
        g.w.x += (Math.sin(t * 5.5 + g.k * 20) * gust * 1.1 - g.w.x * 2.2 - g.r.x * 3) * dt;
        g.w.z += (Math.cos(t * 4.7 + g.k * 11) * gust * 1.2 - g.w.z * 2.2 - g.r.z * 3) * dt;
        g.w.y += (gust * 0.35 * Math.sin(g.k * 40) - g.w.y * 1.2) * dt;
      } else {
        g.w.multiplyScalar(Math.max(0, 1 - dt * 9));
        g.r.x *= Math.max(0, 1 - dt * 8); g.r.z *= Math.max(0, 1 - dt * 8);
        g.v.x *= Math.max(0, 1 - dt * (gust > 2.4 ? 1 : 7));
      }
      g.p.addScaledVector(g.v, dt);
      g.r.x += g.w.x * dt; g.r.y += g.w.y * dt; g.r.z += g.w.z * dt;
      if (g.p.y < 0.012) { g.p.y = 0.012; if (g.v.y < 0) g.v.y *= -0.08; }
      g.p.z = Math.min(4.2, Math.max(0.75, g.p.z));
      if (g.p.x > 6) { g.p.x = -6; }               // it blows out of frame and comes round again
      const curl = Math.min(0.055, gust * 0.0065) + (airborne ? 0.012 : 0.003);
      g.curl += (curl - g.curl) * Math.min(1, dt * 9);
      const pos = g.m.geometry.attributes.position, b = g.base;
      for (let i = 0; i < pos.count; i++) {
        const bx = b[i * 3];
        pos.setY(i, g.curl * ((bx / 0.2) ** 2) + g.curl * 0.35 * Math.sin(t * 22 + bx * 24) * Math.min(1, gust * 0.2));
      }
      pos.needsUpdate = true;
      if (gust > 0.4 || airborne) g.m.geometry.computeVertexNormals();
      g.m.position.copy(g.p); g.m.rotation.copy(g.r);
    }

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
      const f = u.i === 2 && u.z < 1 ? S.flick : 1;
      u.m.color.copy(st.tubeColor).multiplyScalar(9 * f * (1 - S.dim));
    }
    st.rows[0].intensity = 44 * (0.94 + 0.06 * S.flick) * (1 - S.dim * 0.8);
    st.rows[1].intensity = 30 * (1 - S.dim * 0.8);

    /* the ride: you are still, the city moves */
    const riding = S.riding > 0.5;
    cabin.visible = riding; tunnel.visible = riding;
    if (riding) {
      const D = S.D;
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
    return { v, nose, tail };
  }

  /** Above ground: the streetcar, the bike, and the air they and your pointer stir up */
  function stepPlace(dt) {
    S.time += dt;
    const push = (pointer.tx - pointer.x) * 5;
    const near = Math.abs(S.tramX) < 22 ? S.tramV * 0.42 : 0;
    S.wind += (push + near + S.bikeV * 0.25 - S.wind) * Math.min(1, dt * 4);
    place.step(dt, S);
    // a pool of light follows your pointer along the wall
    const reach = (base.p.z - place.wallZ) * Math.tan((base.fov * Math.PI) / 360);
    place.lamp.position.set(pointer.x * reach * aspect * 0.8, Math.max(0.6, base.look.y - pointer.y * reach * 0.7), place.wallZ + 1.7);
    S.lit += ((pointer.used ? 1 : 0) - S.lit) * Math.min(1, dt * 3);
    place.lamp.intensity = (place.kind === 'bike' ? 9 : 6) * S.lit;
    return { v: S.tramV, nose: S.tramX + TRAM.half, tail: S.tramX - TRAM.half };
  }

  /* ================================================================== */
  /* Camera                                                             */
  /* ================================================================== */
  const eye = V(0, 0, 0), look = V(0, 0, 0);
  function aim(m) {
    const t = S.time;
    pointer.x += (pointer.tx - pointer.x) * 0.05; pointer.y += (pointer.ty - pointer.y) * 0.05;
    const drift = still ? 0 : 1 - Math.max(S.walk, S.inside);
    eye.copy(base.p); look.copy(base.look);
    let fov = base.fov;
    // a held camera: slow weave, a breath, and it turns a little toward where you point
    eye.x += drift * (Math.sin(t * 0.21) * 0.13 + pointer.x * 0.34);
    eye.y += drift * (Math.sin(t * 0.33) * 0.02 - pointer.y * 0.07);
    look.x += drift * (Math.sin(t * 0.17 + 1) * 0.1 - pointer.x * 0.2);
    // the platform trembles as the train goes by
    const rumble = Math.min(1, Math.abs(m.v) / 18) * smooth(14, 2, Math.abs(Math.min(0, m.nose))) * (train.visible ? 1 : 0);
    eye.y += Math.sin(t * 61) * 0.0045 * rumble; eye.x += Math.sin(t * 47 + 1) * 0.0035 * rumble;
    if (S.walk > 0) { // through the doors of the train in front of you
      const w = S.walk, bob = Math.sin(w * Math.PI * 5) * 0.016 * Math.sin(w * Math.PI);
      eye.lerp(V(0, 1.6 + bob, -1.25), w); eye.y += bob;
      look.lerp(V(0, 1.5, -6), w);
      fov = mix(fov, 58, w);
    }
    if (S.inside > 0) { // from the car behind the platform
      const w = S.inside, wide = aspect < 1 ? 74 : 57;
      eye.lerp(V(0, 1.5, 10.0), w);
      look.lerp(V(0, 1.32, -3.6), w);
      fov = mix(fov, wide, w * w);
      const sp = Math.min(1, Math.abs(S.rideV) / 30);
      eye.y += (Math.sin(t * 31) * 0.004 + Math.sin(t * 13.7) * 0.006) * sp * w;
      eye.x += Math.sin(t * 17.3) * 0.006 * sp * w;
      camera.up.set(Math.sin(t * 5.1) * 0.006 * sp * w, 1, 0);
    } else camera.up.set(0, 1, 0);
    if (place?.kind === 'bike') {
      place.cockpit.visible = S.bike > 0.02;
      if (S.bike > 0) { // in the saddle, looking down the lane; then you stop and turn to the wall
        const w = smooth(0, 1, S.bike), sp = Math.min(1, S.bikeV / 9);
        const lean = Math.sin(t * 5.2) * 0.012 * sp;
        eye.lerp(V(S.bikeX, 1.5 + Math.sin(t * 10.4) * 0.008 * sp, -1.1), w);
        const a = w * Math.PI / 2, far = V(eye.x + Math.sin(a) * 9, 1.28, eye.z - Math.cos(a) * 9);
        look.lerp(far, Math.min(1, w * 1.6));
        fov = mix(fov, aspect < 1 ? 78 : 62, w);
        camera.up.set(0, 1, lean);
        const c = place.cockpit;
        c.position.set(eye.x + 0.74 * w, eye.y - 0.29 - (1 - w) * 0.9, eye.z);
        c.rotation.set(0, -Math.PI / 2 + lean * 2, 0);
      }
    }
    camera.position.copy(eye);
    camera.lookAt(look);
    if (camera.fov !== fov || camera.userData.a !== aspect) { camera.fov = fov; camera.userData.a = aspect; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  }

  /* ================================================================== */
  /* Frame                                                              */
  /* ================================================================== */
  function draw(m) {
    size();
    // a shadow map is only redrawn while something that throws a shadow is moving
    renderer.shadowMap.autoUpdate = place ? !!(S.moving || place.fresh) : train.visible;
    if (place) {
      if (place.fresh) { place.fresh = false; photographPlace(place); renderer.shadowMap.needsUpdate = true; }
      aim(m);
      const fu = lens.film.material.uniforms;
      fu.uExposure.value = 1.15 * S.exposure; fu.uFlash.value = S.flash; fu.uDark.value = S.dark;
      const onBike = S.bike > 0.5;
      lens.shoot(place.scene, camera, { shift: still ? 0 : (onBike ? -S.bikeV : m.v) * SHUTTER, ride: onBike ? 2 : 0, train: [m.tail, m.nose], box: [-3.3, -0.62, -0.16, 3.6], time: S.time });
      return;
    }
    if (needEnv) { photograph(); needEnv = false; }
    aim(m);
    if (S.inside < 0.6 && S.walk < 0.7) mirror();
    const fu = lens.film.material.uniforms;
    fu.uExposure.value = 1.15 * S.exposure * (1 - S.dim * 0.35); fu.uFlash.value = S.flash; fu.uDark.value = S.dark;
    const ride = S.riding > 0.5;
    lens.shoot(scene, camera, { shift: still ? 0 : (ride ? -S.rideV : m.v) * SHUTTER, ride, train: [m.tail, m.nose + 0.05], time: S.time });
  }

  let scrolled = -1e4;
  window.addEventListener('scroll', () => { if (window.scrollY > 0) scrolled = performance.now(); }, { passive: true });
  let last = 0, slow = 0, frames = 0, skipFrame = false;
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (!visible || document.hidden || !host) { last = 0; return; }
    // while the page scrolls, the picture holds still and the page gets the whole frame
    if (!S.riding && !S.moving && now - scrolled < 140) { last = 0; return; }
    const busy = S.moving || S.riding || S.walk > 0 || (S.trainT >= 0 && S.trainT < 8) || S.departT >= 0;
    // a header at rest only needs a gentle 30 frames a second
    if (!busy) { skipFrame = !skipFrame; if (skipFrame) return; }
    const raw = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    let dt = Math.min(raw, 0.1), m;
    while (dt > 0) { const s = Math.min(dt, 1 / 90); m = place ? stepPlace(s) : step(s); dt -= s; }
    if (place) { const x = S.tramX, b = S.bikeX; if (raw > 0) { S.tramV = (x - (S.prevX ?? x)) / raw; S.bikeV = S.bike ? (b - (S.prevB ?? b)) / raw : 0; } S.prevX = x; S.prevB = b; }
    const vr = S.rideS; S.rideV = raw > 0 ? (vr - (S.prevS ?? vr)) / raw : 0; S.prevS = vr;
    draw(m);
    if (raw < 0.2) {
      frames++;
      slow = slow * 0.94 + raw * 0.06;
      if (frames > (busy ? 45 : 20) && slow > (busy ? 0.026 : 0.045) && resolution > (busy ? 0.5 : 0.62)) { resolution = Math.max(0.5, resolution * 0.8); frames = 0; slow = busy ? 0.016 : 0.033; }
    }
  }
  function play() { if (!running && !dead && !still) { running = true; last = 0; requestAnimationFrame(frame); } }
  function once() { if (host && !dead) draw(place ? stepPlace(0) : step(0)); }
  st.group.userData.changed = () => { needEnv = true; if (still) once(); };

  const io = new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; });
  io.observe(canvas);
  if (!coarse && !still) window.addEventListener('pointermove', (e) => { pointer.used = true; pointer.tx = (e.clientX / innerWidth) * 2 - 1; pointer.ty = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); dead = true; running = false; api.lost?.(); });
  window.addEventListener('resize', () => { if (still) requestAnimationFrame(once); });

  function dress(id) {
    if (skin?.id === id) return;
    skin = byId[id];
    st.setSkin(skin);
    needEnv = true;
  }

  const api = {
    canvas,
    get host() { return host; },
    /** Put the picture in this element. The same canvas, so nothing reloads or flashes. */
    mount(el, id, { inside = false } = {}) {
      host = el;
      const to = inside ? null : placeOf(id);
      if (to !== place) { place = to; W = 0; }
      if (id && !place) dress(id);
      el.prepend(canvas);
      visible = true;
      size();
      if (still) once(); else play();
    },
    dress,
    ready: (id) => st.ready(byId[id]),
    /** Build a stop above ground, and send it to the graphics card, before anyone goes there */
    async prepare(id) {
      if (places[id] || !builders[id] || dead) return;
      const p = placeOf(id);
      await p.wall.ready;
      if (!dead) await renderer.compileAsync(p.scene, camera);
    },
    leave() { host = null; canvas.remove(); },
    dispose() {
      dead = true; running = false; host = null;
      gsap.killTweensOf(S);
      io.disconnect();
      canvas.remove();
      renderer.dispose();
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    },
    board: (t) => st.setBoard(t),

    /** The train you came for. Returns a timeline; hooks fire at the moments sound and words need. */
    arrive({ onArriving, onStop, onDoors, onInside, onReveal, onDone }) {
      const A = ARRIVE.T;
      return gsap.timeline({ onComplete: onDone })
        .call(() => { st.setBoard('Arriving'); onArriving?.(); }, null, 0.01)
        .fromTo(S, { trainT: 0 }, { trainT: A, duration: A, ease: 'none', immediateRender: false }, 0)
        .to(S, { exposure: 0.8, duration: 1.6, ease: 'sine.inOut' }, A - 5.4)
        .to(S, { exposure: 1, duration: 1.4, ease: 'sine.inOut' }, A - 2.6)
        .call(() => { st.setBoard('Doors open'); onStop?.(); }, null, A + 0.1)
        .call(() => onDoors?.(), null, A + 0.3)
        .to(S, { doors: 1, duration: 0.95, ease: 'power2.inOut' }, A + 0.4)
        .to(S, { walk: 1, duration: 1.75, ease: 'power2.inOut' }, A + 1.0)
        .to(S, { flash: 2.1, duration: 0.55, ease: 'power2.in' }, A + 2.2)
        .call(() => { S.walk = 0; S.doors = 0; S.departT = 0; S.trainT = -1; st.setBoard('Departing'); onInside?.(); }, null, A + 2.78)
        .to(S, { flash: 0, duration: 0.95, ease: 'power2.out' }, A + 2.8)
        .to(S, { departT: 4.2, duration: 3.4, ease: 'none' }, A + 2.8)
        .call(() => onReveal?.(), null, A + 4.5)
        .call(() => { S.departT = -1; S.trainT = -1; st.setBoard('1 min'); }, null, A + 6.2);
    },
    /** Straight to a header: no train, camera on its mark */
    rest() {
      gsap.killTweensOf(S);
      Object.assign(S, { trainT: -1, departT: -1, doors: 0, walk: 0, inside: 0, riding: 0, flash: 0, dark: 0, exposure: 1, dim: 0, rideS: 0, tramX: 80, tramV: 0, prevX: 80, bike: 0, bikeV: 0, moving: 0 });
      train.visible = cabin.visible = tunnel.visible = false;
      st.setBoard('1 min');
      if (still) once();
    },
    S,

    /** The streetcar pulls in, opens, and leaves the street and its name to you */
    streetcar({ onStop, swap, onLeave, onDone }) {
      gsap.killTweensOf(S);
      Object.assign(S, { moving: 1, doors: 0, tramX: -34, prevX: -34, dark: 1, exposure: 1, walk: 0, inside: 0, riding: 0 });
      return gsap.timeline({ onComplete: () => { Object.assign(S, { moving: 0, tramX: 80, prevX: 80, dark: 0, doors: 0 }); onDone?.(); } })
        .to(S, { dark: 0, duration: 0.35, ease: 'none' }, 0)
        .to(S, { tramX: 0, duration: 1.9, ease: 'power2.out' }, 0.05)
        .call(() => { swap?.(); onStop?.(); }, null, 1.8)
        .to(S, { doors: 1, duration: 0.5, ease: 'power2.inOut' }, 1.95)
        .to(S, { doors: 0, duration: 0.45, ease: 'power2.inOut' }, 2.8)
        .call(() => onLeave?.(), null, 3.1)
        .to(S, { tramX: 46, duration: 2, ease: 'power2.in' }, 3.15);
    },
    /** You ride in on a bike, slow down, and turn to the wall */
    bike({ swap, onStop, onDone }) {
      gsap.killTweensOf(S);
      Object.assign(S, { moving: 1, bike: 1, bikeX: -27, prevB: -27, dark: 1, exposure: 1, walk: 0, inside: 0, riding: 0 });
      return gsap.timeline({ onComplete: () => { Object.assign(S, { moving: 0, bike: 0, bikeV: 0, dark: 0 }); onDone?.(); } })
        .to(S, { dark: 0, duration: 0.35, ease: 'none' }, 0)
        .to(S, { bikeX: 0, duration: 3.1, ease: 'power2.out' }, 0.05)
        .call(() => swap?.(), null, 1.2)
        .call(() => onStop?.(), null, 2.2)
        .to(S, { bike: 0, duration: 1.5, ease: 'power2.inOut' }, 2.2);
    },

    /** From one station to another, seen from inside the car. */
    ride(fromId, toId, { fromPlatform, onDoorsShut, onMove, swap, onArrive, onStep, onDone }) {
      gsap.killTweensOf(S);
      const LENGTH = HALL.half * 2 + tunnel.userData.LEN;
      Object.assign(S, { D: LENGTH, rideS: 0, prevS: 0, riding: 1, cabinDoors: 1, trainT: -1, departT: -1, walk: 0, doors: 0, flash: 0, dim: 0, exposure: 1, inside: fromPlatform ? 0 : 1 });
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
  train.visible = cabin.visible = tunnel.visible = true;
  train.position.x = stopX;
  renderer.setRenderTarget(lens.scene);
  await renderer.compileAsync(scene, camera);           // without reflections, for the self-portrait
  photograph(); needEnv = false;
  train.visible = cabin.visible = tunnel.visible = true;
  renderer.setRenderTarget(lens.scene);
  await renderer.compileAsync(scene, camera);
  renderer.setRenderTarget(null);
  const culled = [];
  scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
  camera.position.copy(base.p); camera.lookAt(base.look); camera.updateMatrixWorld();
  mirror();
  lens.shoot(scene, camera, { shift: 0.1, train: [-40, 40] });
  culled.forEach((o) => { o.frustumCulled = true; });
  train.visible = cabin.visible = tunnel.visible = false;
  W = H = 0;
  // the other stations' names and posters follow when the page is quiet
  const quiet = window.requestIdleCallback || ((fn) => setTimeout(fn, 400));
  const queue = ['social', 'art', 'contact', 'case-studies', 'projects', 'shrine'];
  const next = () => {
    const id = queue.shift();
    if (dead) return;
    if (!id) { api.prepare('case-studies').then(() => quiet(() => api.prepare('projects'))); return; }
    st.textures(byId[id]).then((ts) => {
      const one = () => { const t = ts.shift(); if (t && !dead) { renderer.initTexture(t); quiet(one); } else quiet(next); };
      one();
    });
  };
  setTimeout(next, 1500);
  return api;
}
