import * as THREE from 'three';
import { wallMaterial } from './station.js';
import { TILE, tileMaps, brickMaps, canvasTexture, softShadow, image, grain, nameMask } from './textures.js';

/**
 * The two stops above the tracks, in the same world as the stations: a tiled underpass with a green
 * bike lane, and a street at dusk with streetcar rails. Metres; you stand on the near sidewalk at z > 0.
 */
const FONT = '"Jost Variable", Jost, sans-serif';
const std = (o) => new THREE.MeshStandardMaterial(o);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const UP = new THREE.Vector3(0, 1, 0);

/** Helpers that build into one group */
function kit(group) {
  const add = (geo, mat, x = 0, y = 0, z = 0, cast = false) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; group.add(m); return m;
  };
  const box = (w, h, d, mat, x, y, z, cast) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, cast);
  const rod = (a, b, r, mat) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
    const m = add(new THREE.CylinderGeometry(r, r, d.length(), 10), mat, 0, 0, 0, true);
    m.position.copy(A).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(UP, d.normalize());
    return m;
  };
  /** flat ground, textured in metres */
  const ground = (w, d, mat, x, y, z, k = 0.4) => {
    const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + x) * k, (p.getZ(i) + z) * k);
    return add(g, mat, x, y, z);
  };
  const decal = (tex, w, d, x, y, z) => {
    const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
    const m = add(g, std({ map: tex, transparent: true, roughness: 0.75, depthWrite: false, envMapIntensity: 0.4 }), x, y, z); m.renderOrder = 1; return m;
  };
  return { add, box, rod, ground, decal };
}

/** A real wall with the name painted on it and Liam's work framed either side */
function nameWall(group, { maps, tex, skin, z, low, high, half, trimLow, uv, oneLine, twoLine, y, cap, maxW, posters, reach, tall }) {
  const mat = wallMaterial(maps, tex, { trimLow });
  const u = mat.userData.u;
  u.uWall.value = new THREE.Color(skin.wall); u.uTrim.value = new THREE.Color(skin.trim); u.uInk.value = new THREE.Color(skin.ink);
  const g = new THREE.PlaneGeometry(half * 2, high - low); g.translate(0, (low + high) / 2, 0);
  const p = g.attributes.position, t = g.attributes.uv;
  for (let i = 0; i < p.count; i++) t.setXY(i, p.getX(i) / uv[0], (p.getY(i) - trimLow) / uv[1]);
  const wall = new THREE.Mesh(g, mat); wall.position.z = z; wall.receiveShadow = true; group.add(wall);
  const frame = std({ color: 0xd2d3d2, metalness: 0.9, roughness: 0.4 });
  const blob = softShadow();
  const hung = posters.map((src, i) => {
    const h = new THREE.Group(); h.visible = false; group.add(h);
    const ready = image(src).then((map) => {
      const a = map.image.width / map.image.height;
      const art = new THREE.Mesh(new THREE.PlaneGeometry(a, 1), std({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.28, roughness: 0.2 }));
      art.position.z = 0.05;
      const rim = new THREE.Mesh(new THREE.BoxGeometry(a + 0.06, 1.06, 0.045), frame); rim.position.z = 0.025;
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(a * 1.5, 1.4), new THREE.MeshBasicMaterial({ map: blob, transparent: true, opacity: 0.5, depthWrite: false }));
      sh.position.set(0, -0.04, 0.012);
      h.add(sh, rim, art); h.userData.a = a; h.visible = true;
    }).catch(() => {});
    h.position.z = z; h.userData.i = i; h.userData.ready = ready;
    return h;
  });
  return {
    wall, mat, ready: Promise.all(hung.map((h) => h.userData.ready)),
    layout(portrait, span) {
      const n = portrait ? twoLine : oneLine;
      const w = Math.min(portrait ? span * tall.w : maxW, span * 0.8, (portrait ? 1.9 : cap) * n.aspect), h = w / n.aspect;
      const at = portrait ? tall.y : y;
      u.uName.value = n; u.uRect.value.set(-w / 2, at - h / 2, w, h);
      hung.forEach((m, i) => {
        const side = i % 2 ? 1 : -1, a = m.userData.a || 0.75;
        const hh = portrait ? Math.min(1.25, (span * 0.36) / a) : Math.min(1.95, 1.9 / a);
        m.scale.set(hh, hh, 1);
        if (portrait) m.position.set(side * span * 0.21, at - h / 2 - 0.35 - hh / 2, z);
        else m.position.set(side * (w / 2 + 0.75 + (hh * a) / 2 + reach), y, z);
        // on a squarish window there is only room for the name
        if (m.userData.a) m.visible = portrait ? tall.posters : w / 2 + 0.75 + hh * a + reach < span / 2;
      });
    },
  };
}

const cached = new Map();
const mask = (text) => { if (!cached.has(text)) cached.set(text, nameMask(text)); return cached.get(text); };

function bikeStencil() {
  return canvasTexture(1024, 512, (x) => {
    x.strokeStyle = '#f4f4ee'; x.lineWidth = 30; x.lineCap = 'round'; x.lineJoin = 'round';
    for (const cx of [250, 770]) { x.beginPath(); x.arc(cx, 330, 140, 0, 7); x.stroke(); }
    x.beginPath(); x.moveTo(250, 330); x.lineTo(400, 140); x.lineTo(670, 140); x.lineTo(490, 330); x.closePath(); x.stroke();
    x.beginPath(); x.moveTo(490, 330); x.lineTo(375, 80); x.moveTo(320, 80); x.lineTo(440, 80); x.moveTo(770, 330); x.lineTo(655, 60); x.lineTo(740, 60); x.stroke();
    // tires have been over it
    x.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 1500; i++) { x.globalAlpha = 0.5; x.beginPath(); x.arc((i * 397.3) % 1024, (i * 211.7) % 512, 0.8 + (i % 4), 0, 7); x.fill(); }
  });
}
function arrowDecal() {
  return canvasTexture(512, 256, (x) => { x.fillStyle = '#f4f4ee'; x.beginPath(); x.moveTo(500, 128); x.lineTo(330, 20); x.lineTo(330, 92); x.lineTo(12, 92); x.lineTo(12, 164); x.lineTo(330, 164); x.lineTo(330, 236); x.fill(); });
}

/** A city bicycle, side on: front wheel at +x */
function makeBike(paint) {
  const g = new THREE.Group(), { add, rod } = kit(g);
  const rubber = std({ color: 0x131313, roughness: 0.85 }), metal = std({ color: 0xc9ccd0, metalness: 0.95, roughness: 0.28 });
  const frame = std({ color: paint, roughness: 0.26, metalness: 0.15 }), tan = std({ color: 0x7a4a2a, roughness: 0.6 });
  const R = 0.34, bx = -0.52, fx = 0.54;
  const wheels = [bx, fx].map((x) => {
    const w = new THREE.Group(); w.position.set(x, R, 0); g.add(w);
    const tire = new THREE.Mesh(new THREE.TorusGeometry(R - 0.02, 0.021, 10, 56), rubber), rim = new THREE.Mesh(new THREE.TorusGeometry(R - 0.048, 0.011, 6, 56), metal);
    tire.castShadow = true; w.add(tire, rim);
    const spokes = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0016, 0.0016, R - 0.05, 3), metal, 28), m = new THREE.Matrix4();
    for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; spokes.setMatrixAt(i, m.makeRotationZ(a).multiply(new THREE.Matrix4().makeTranslation(0, (R - 0.05) / 2, i % 2 ? 0.012 : -0.012))); }
    w.add(spokes);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 10), metal); hub.rotation.x = Math.PI / 2; w.add(hub);
    return w;
  });
  const bb = [-0.08, 0.29, 0], seat = [-0.24, 0.8, 0], headT = [0.36, 0.86, 0], headB = [0.4, 0.7, 0];
  rod(bb, seat, 0.017, frame); rod(seat, headT, 0.016, frame); rod(bb, headB, 0.02, frame); rod(headT, headB, 0.021, frame);
  for (const s of [-0.045, 0.045]) { rod([bx, R, s], [bb[0], bb[1], s * 0.6], 0.009, frame); rod([bx, R, s], [seat[0], seat[1] - 0.04, s * 0.4], 0.008, frame); rod([fx, R, s], [0.41, 0.68, s * 0.8], 0.011, frame); }
  rod(seat, [-0.27, 0.92, 0], 0.013, metal);
  const saddle = add(new THREE.SphereGeometry(0.13, 20, 12), tan, -0.28, 0.94, 0, true); saddle.scale.set(1.15, 0.26, 0.6);
  rod(headT, [0.34, 1.0, 0], 0.012, metal); rod([0.34, 1.0, -0.27], [0.34, 1.0, 0.27], 0.011, metal);
  for (const s of [-1, 1]) { rod([0.34, 1.0, s * 0.27], [0.24, 1.02, s * 0.3], 0.011, metal); rod([0.25, 1.018, s * 0.297], [0.14, 1.02, s * 0.31], 0.017, tan); }
  const ring = add(new THREE.TorusGeometry(0.085, 0.008, 6, 32), metal, bb[0], bb[1], 0.05);
  ring.castShadow = true; rod([bb[0], bb[1], 0.06], [0.05, 0.19, 0.06], 0.009, metal); rod([bb[0], bb[1], -0.06], [-0.21, 0.39, -0.06], 0.009, metal);
  rod([bb[0], bb[1] + 0.085, 0.05], [bx, R + 0.035, 0.05], 0.004, rubber); rod([bb[0], bb[1] - 0.085, 0.05], [bx, R - 0.035, 0.05], 0.004, rubber);
  for (const [x, a] of [[bx, 0.25], [fx, 0.5]]) { const f = add(new THREE.TorusGeometry(R + 0.028, 0.016, 5, 28, Math.PI * 0.75), frame, x, R, 0, true); f.rotation.z = a; }
  const lamp = add(new THREE.SphereGeometry(0.035, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.6, 3.8) }), 0.42, 0.9, 0); lamp.scale.x = 0.6;
  g.userData.wheels = wheels;
  return g;
}

/** What you see while you ride: the bars, a bell, the front wheel turning below */
function makeCockpit() {
  const g = new THREE.Group(), { add, rod } = kit(g);
  const metal = std({ color: 0xc9ccd0, metalness: 0.95, roughness: 0.25 }), black = std({ color: 0x161616, roughness: 0.55 }), tan = std({ color: 0x7a4a2a, roughness: 0.6 }), green = std({ color: 0x178a48, roughness: 0.3 });
  const arc = new THREE.CatmullRomCurve3([[-0.33, 0, 0.12], [-0.24, 0.01, 0.0], [-0.1, 0, -0.05], [0, 0, -0.06], [0.1, 0, -0.05], [0.24, 0.01, 0.0], [0.33, 0, 0.12]].map((p) => new THREE.Vector3(...p)));
  add(new THREE.TubeGeometry(arc, 48, 0.012, 12), metal);
  for (const s of [-1, 1]) { rod([s * 0.275, 0.003, 0.035], [s * 0.335, 0, 0.125], 0.018, tan); rod([s * 0.2, -0.006, -0.05], [s * 0.3, -0.012, 0.0], 0.006, black); }
  rod([0, 0, -0.06], [0, -0.2, 0.02], 0.016, metal); rod([0, -0.18, 0.01], [0, -0.42, -0.12], 0.022, green);
  const bell = add(new THREE.SphereGeometry(0.028, 20, 12, 0, 7, 0, 1.6), std({ color: 0xffc72c, metalness: 0.6, roughness: 0.2 }), 0.11, 0.012, -0.05);
  const wheel = new THREE.Group(); wheel.position.set(0, -0.72, -0.34); g.add(wheel);
  const t = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.021, 10, 48), black); t.rotation.y = Math.PI / 2; wheel.add(t);
  const fender = add(new THREE.TorusGeometry(0.365, 0.022, 6, 28, Math.PI * 0.8), green, 0, -0.72, -0.34); fender.rotation.set(0, Math.PI / 2, 0); fender.rotation.order = 'YXZ'; fender.rotation.z = 0.5;
  g.userData = { bell, wheel };
  return g;
}

/** Fallen leaves: they lie still until something moves the air */
function makeLeaves(group, floorAt) {
  const s = new THREE.Shape(); const pts = [[0, -0.5], [0.05, -0.16], [0.34, -0.26], [0.26, -0.08], [0.5, 0.1], [0.4, 0.14], [0.42, 0.3], [0.2, 0.2], [0.14, 0.26], [0.16, 0.44], [0, 0.6]];
  s.moveTo(...pts[0]); pts.slice(1).forEach((p) => s.lineTo(...p)); [...pts].reverse().slice(1).forEach(([x, y]) => s.lineTo(-x, y));
  const geo = new THREE.ShapeGeometry(s); geo.scale(0.12, 0.12, 0.12); geo.rotateX(-Math.PI / 2);
  const N = 34, m = new THREE.InstancedMesh(geo, std({ side: THREE.DoubleSide, roughness: 0.8 }), N);
  const tones = [0xc8401c, 0xe08a1e, 0xa52c18, 0xd9a02a], o = new THREE.Object3D();
  const all = Array.from({ length: N }, (_, i) => { m.setColorAt(i, new THREE.Color(tones[i % 4])); const z = ((i * 0.618) % 1) * 7.6 - 3.2; return { x: ((i * 0.381) % 1) * 15 - 7.5, y: 0, z, r: i * 2.1, t: 0, vx: 0, vy: 0, k: 0.7 + ((i * 7) % 10) / 14 }; });
  m.castShadow = true; m.frustumCulled = false; group.add(m);
  return (dt, wind, time) => {
    all.forEach((l, i) => {
      const gust = wind * l.k * Math.exp(-Math.max(0, l.z + 1.5) * 0.22), up = l.y > 0.002;
      l.vx += (gust - l.vx) * Math.min(1, dt * (up ? 2.4 : Math.abs(gust) > 0.9 ? 1.6 : 7));
      l.vy += (Math.max(0, Math.abs(gust) - 1.1) * 3.6 * Math.exp(-l.y * 1.6) - (up ? 3.4 : 0) - l.vy * 2.4) * dt;
      l.x += l.vx * dt; l.y = Math.max(0, l.y + l.vy * dt); if (l.y === 0 && l.vy < 0) l.vy = 0;
      l.r += l.vx * dt * 1.3; l.t += ((up ? Math.sin(time * 6 + i) * 1.1 : 0) - l.t) * Math.min(1, dt * 6);
      if (l.x > 8.5) l.x -= 17; if (l.x < -8.5) l.x += 17;
      o.position.set(l.x, floorAt(l.z) + 0.012 + l.y, l.z); o.rotation.set(l.t, l.r, l.t * 0.6); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  };
}

/** A hanging sign on two rods, a real pendulum */
function hangingSign(group, draw, y, z, w = 2.3) {
  const t = canvasTexture(1280, 160, draw), g = new THREE.Group(), dark = std({ color: 0x0d0d0e, roughness: 0.35 });
  const face = std({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.25 });
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, w / 8, 0.08), [dark, dark, dark, dark, face, face]); b.position.y = -0.55; g.add(b);
  for (const x of [-0.8, 0.8]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1, 6), dark); r.position.set(x, 0, 0); g.add(r); }
  g.position.set(0, y, z); group.add(g);
  let a = 0, v = 0;
  return { g, swing(dt, wind) { v += (-a * 15 - v * 0.6 + wind * 0.24) * dt; a += v * dt; g.rotation.z = a * 0.3; g.rotation.x = a * 0.6; } };
}

/* ================================================================== */
/* The underpass: glazed tile, a green lane, bikes locked to the rings  */
/* ================================================================== */
export function makeUnderpass(tex, skin) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x07090a); scene.fog = new THREE.FogExp2(0x10140f, 0.012);
  const { box, rod, ground, decal, add } = kit(scene);
  const HALF = 34, W = HALF * 2, wallZ = -3.6;
  const wall = nameWall(scene, {
    maps: tileMaps(), tex, skin: { wall: '#2b9a5c', trim: '#0f4a2a', ink: '#f7f7f1' }, z: wallZ, low: -0.2, high: 3.55, half: HALF, trimLow: 2.96, uv: [TILE.w * TILE.cols, TILE.h * TILE.rows],
    oneLine: mask(skin.name), twoLine: mask(skin.name.replace(' ', '\n')), y: 1.55, cap: 1.2, maxW: 6.9, reach: 0, tall: { w: 0.86, y: 1.72, posters: false },
    posters: ['/media/port-lands-2025.jpg', '/media/art-yzd-experience-centre.jpg'],
  });
  const conc = std({ map: tex.concrete, color: 0xa9a7a0, roughness: 0.9, envMapIntensity: 0.4 }), dark = std({ map: tex.concrete, color: 0x3b3c38, roughness: 0.95, envMapIntensity: 0.25 });
  const g1 = grain(11), paint = std({ map: g1, bumpMap: g1, bumpScale: 1.2, color: 0x1c8f4c, roughness: 0.62, envMapIntensity: 0.8 }), white = std({ map: g1, color: 0xf2f2ea, roughness: 0.6 });
  // near sidewalk, kerb, lane, far kerb
  ground(W, 9, conc, 0, 0, 4.5, 0.24); box(W, 0.16, 0.18, conc, 0, -0.075, 0.02);
  for (let x = -HALF; x < HALF; x += 1.6) box(0.014, 0.004, 9, dark, x, 0, 4.6);
  ground(W, 3.2, paint, 0, -0.13, -1.7, 0.5); box(W, 0.18, 0.34, conc, 0, -0.05, wallZ + 0.17);
  for (const z of [-0.3, -3.1]) ground(W, 0.11, white, 0, -0.127, z);
  for (let x = -HALF; x < HALF; x += 2) ground(1, 0.09, white, x, -0.127, -1.7);
  const st = bikeStencil(), ar = arrowDecal();
  for (let i = -2; i <= 2; i++) { decal(st, 2.0, 1.0, i * 12 - 3.9, -0.12, -1.02); decal(ar, 1.7, 0.7, i * 12 + 3.9, -0.12, -1.02); }
  // ceiling: slab and steel girders
  const top = new THREE.PlaneGeometry(W, 16); top.rotateX(Math.PI / 2); add(top, dark, 0, 3.55, 4);
  const steel = std({ map: tex.steel, color: 0x4a5a50, metalness: 0.4, roughness: 0.6 });
  for (let i = -12; i <= 12; i++) { box(0.32, 0.05, 15, steel, i * 2.7, 3.16, 4); box(0.05, 0.4, 15, steel, i * 2.7, 3.36, 4); }
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8.7, 7.9) }), cap = std({ color: 0xb9b9b4, roughness: 0.45 });
  const tube = new THREE.CapsuleGeometry(0.026, 1.62, 4, 8); tube.rotateZ(Math.PI / 2);
  for (const z of [0.3, 5]) for (let i = -16; i <= 16; i++) { add(tube, glow, i * 2.05, 3.0, z); box(1.9, 0.05, 0.2, cap, i * 2.05, 3.05, z); }
  for (const [z, k] of [[0.3, 46], [5, 30]]) { const l = new THREE.RectAreaLight(0xfff6e2, k, 36, 0.2); l.position.set(0, 2.96, z); l.rotation.x = -Math.PI / 2; scene.add(l); }
  const wash = new THREE.RectAreaLight(0xfff4dc, 7, 30, 0.5); wash.position.set(0, 2.9, -0.9); wash.lookAt(0, 1.3, wallZ); scene.add(wash);
  // daylight where the underpass opens
  const day = canvasTexture(256, 128, (x) => { const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#f3d9b0'); g.addColorStop(0.6, '#f7ead2'); g.addColorStop(1, '#8a9c86'); x.fillStyle = g; x.fillRect(0, 0, 256, 128); });
  for (const s of [-1, 1]) { const p = add(new THREE.PlaneGeometry(16, 3.7), new THREE.MeshBasicMaterial({ map: day, color: new THREE.Color(2.2, 2.2, 2.2), fog: false }), s * HALF, 1.7, 4); p.rotation.y = -s * Math.PI / 2; }
  // flexible posts along the kerb, on the edge of the picture
  const post = std({ color: 0x1c8f4c, roughness: 0.5 }), band = std({ color: 0xf6f6ef, roughness: 0.3, emissive: 0xffffff, emissiveIntensity: 0.12 });
  for (let i = -10; i <= 10; i++) { const x = i * 3 + (i < 0 ? -0.1 : 0.1) * 0; if (i === 0) continue; add(new THREE.CylinderGeometry(0.04, 0.045, 0.78, 14), post, x, 0.27, -0.42, true); for (const y of [0.45, 0.57]) add(new THREE.CylinderGeometry(0.043, 0.043, 0.06, 14), band, x, y, -0.42); }
  // ring-and-post racks and the bikes locked to them
  const iron = std({ map: tex.steel, color: 0xb5b8b8, metalness: 0.9, roughness: 0.5 }), blob = softShadow(), bikes = [], racks = [];
  [[-3.15, 0x1d1f22, 0.12], [3.25, 0xf2b61f, -0.1]].forEach(([x, c, r], i) => {
    const rack = new THREE.Group(); scene.add(rack); racks.push(rack); const { add } = kit(rack); x = 0;
    add(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 12), iron, x, 0.47, 0.62, true); add(new THREE.TorusGeometry(0.2, 0.02, 10, 32), iron, x, 0.72, 0.62, true);
    const b = makeBike(c); b.position.set(x, 0, 0.8); b.rotation.set(-0.06, r + (i ? Math.PI : 0), 0); rack.add(b); bikes.push(b);
    const s = new THREE.PlaneGeometry(2, 0.55); s.rotateX(-Math.PI / 2); const sm = add(s, new THREE.MeshBasicMaterial({ map: blob, transparent: true, opacity: 0.7, depthWrite: false }), x, 0.006, 0.8); sm.renderOrder = 1;
  });
  const sign = hangingSign(scene, (x, w, h) => {
    x.fillStyle = '#0c6b36'; x.fillRect(0, 0, w, h); x.strokeStyle = '#fff'; x.lineWidth = 6; x.strokeRect(10, 10, w - 20, h - 20);
    x.lineWidth = 7; for (const c of [80, 160]) { x.beginPath(); x.arc(c, 96, 26, 0, 7); x.stroke(); }
    x.beginPath(); x.moveTo(80, 96); x.lineTo(104, 58); x.lineTo(146, 58); x.lineTo(118, 96); x.closePath(); x.moveTo(118, 96); x.lineTo(98, 46); x.moveTo(86, 46); x.lineTo(110, 46); x.moveTo(160, 96); x.lineTo(142, 42); x.lineTo(158, 42); x.stroke();
    x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.font = `600 58px ${FONT}`; x.fillText('Bike lane', 226, 85); x.textAlign = 'right'; x.fillText('Case studies', w - 40, 85);
  }, 3.4, 1.15);
  const lamp = new THREE.PointLight(0xfff0cf, 0, 7, 1.5); scene.add(lamp);
  const cockpit = makeCockpit(); cockpit.visible = false; scene.add(cockpit);
  const leaves = makeLeaves(scene, (z) => (z < -0.1 ? -0.13 : 0));
  return {
    scene, wall, lamp, sign, cockpit, kind: 'bike', wallZ,
    /** the bikes stand just inside the picture, whatever its width */
    park(edge, tall) { racks.forEach((r, i) => { r.visible = !tall || i === 1; r.position.x = tall ? edge * 0.16 : (i ? 1 : -1) * Math.min(4.6, edge - 1.12); }); },
    step(dt, S) { sign.swing(dt, S.wind); leaves(dt, S.wind, S.time); cockpit.userData.wheel.rotation.x -= (S.bikeV * dt) / 0.34; bikes.forEach((b, i) => { b.userData.wheels[1].rotation.z -= S.wind * dt * (i ? -1.2 : 1.2); }); },
  };
}

/* ================================================================== */
/* The street: glazed brick, rails in the road, the city behind         */
/* ================================================================== */
function skyline() {
  return canvasTexture(4096, 1024, (x, W, H) => {
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#152445'); g.addColorStop(0.45, '#4a4a78'); g.addColorStop(0.75, '#c8705a'); g.addColorStop(1, '#f0a860'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    let s = 9; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (const [tone, low, high] of [['#3b3a5e', 330, 600], ['#20223c', 180, 430]]) {
      for (let c = -20; c < W;) {
        const w = 60 + r() * 130, h = low + r() * (high - low); x.fillStyle = tone; x.fillRect(c, H - h, w, h);
        if (r() > 0.7) x.fillRect(c + w * 0.45, H - h - 50, 5, 50);
        for (let a = c + 10; a < c + w - 12; a += 14) for (let b = H - h + 14; b < H - 20; b += 19) if (r() > 0.66) { x.fillStyle = r() > 0.3 ? 'rgba(255,214,140,.85)' : 'rgba(190,215,255,.6)'; x.fillRect(a, b, 7, 9); }
        c += w + (r() > 0.75 ? r() * 60 : 2);
      }
      if (tone === '#3b3a5e') { // the CN Tower
        const c = 2620; x.fillStyle = '#2b2c4c'; x.beginPath(); x.moveTo(c - 26, H); x.lineTo(c - 8, H - 720); x.lineTo(c + 8, H - 720); x.lineTo(c + 26, H); x.fill();
        x.beginPath(); x.ellipse(c, H - 700, 46, 22, 0, 0, 7); x.fill(); x.fillRect(c - 30, H - 740, 60, 40); x.fillRect(c - 7, H - 830, 14, 110); x.fillRect(c - 3, H - 970, 6, 150);
        x.fillStyle = '#ff5a48'; for (const y of [700, 742, 830, 966]) x.fillRect(c - (y < 750 ? 40 : 4), H - y, y < 750 ? 80 : 8, 5);
      }
    }
  });
}

export const TRAM = { half: 15.1, z: -1.95, W: 2.5, doors: [-9.4, -3.1, 3.1, 9.4], HALFDOOR: 0.66 };
function makeStreetcar(tex) {
  const g = new THREE.Group(), { box, add, rod } = kit(g); const Z = TRAM.W / 2, L = 27.4;
  const red = std({ color: 0xc8161c, roughness: 0.22, metalness: 0.1, envMapIntensity: 1.3 }), white = std({ color: 0xf2f2ee, roughness: 0.28 }), black = std({ color: 0x0c0d0f, roughness: 0.16, envMapIntensity: 1.5 }), grey = std({ color: 0x54575a, roughness: 0.6 }), rubber = std({ color: 0x17181a, roughness: 0.9 });
  const cream = std({ color: 0xe9e6dc, roughness: 0.6, emissive: 0xfff0d4, emissiveIntensity: 0.07 }), seat = std({ color: 0xb0232a, roughness: 0.7, emissive: 0x500508, emissiveIntensity: 0.5 }), yellow = std({ color: 0xf3c300, roughness: 0.35, emissive: 0x6a4d00, emissiveIntensity: 0.6 });
  const glass = std({ color: 0x0b0f12, transparent: true, opacity: 0.34, roughness: 0.05, metalness: 0.2, envMapIntensity: 1.6, depthWrite: false });
  // body between the doors, so the doorways are real openings
  const D = TRAM.doors, h = TRAM.HALFDOOR, cuts = [-L / 2, ...D.flatMap((d) => [d - h, d + h]), L / 2];
  for (let i = 0; i < cuts.length; i += 2) {
    const a = cuts[i], b = cuts[i + 1], w = b - a, c = (a + b) / 2;
    box(w, 0.82, 0.07, red, c, 0.6, Z - 0.035, true); box(w, 0.07, 0.075, white, c, 1.04, Z - 0.034); box(w, 0.36, 0.07, black, c, 2.62, Z - 0.035, true);
    box(w, 1.38, 0.02, glass, c, 1.76, Z - 0.02);
    for (let k = 0; k <= Math.max(1, Math.round(w / 1.5)); k++) box(0.09, 1.4, 0.06, black, a + 0.045 + (k * (w - 0.09)) / Math.max(1, Math.round(w / 1.5)), 1.76, Z - 0.035);
    if (w > 3) for (let k = -1; k <= 1; k++) { box(0.5, 0.5, 0.5, seat, c + k * 1.2, 1.15, 0.45); box(0.1, 0.62, 0.5, seat, c + k * 1.2 - 0.24, 1.55, 0.45); }
  }
  box(L, 0.05, 2.36, grey, 0, 0.32, 0); box(L, 0.85, 0.06, cream, 0, 0.72, -Z + 0.05); box(L, 0.42, 0.06, cream, 0, 2.55, -Z + 0.05); box(L, 0.05, 2.3, cream, 0, 2.74, 0); box(L, 1.2, 0.02, glass, 0, 1.74, -Z + 0.05); for (let x = -13; x <= 13; x += 1.55) box(0.09, 1.2, 0.06, black, x, 1.74, -Z + 0.06); for (const z of [-0.45, 0.45]) rod([-13, 2.28, z], [13, 2.28, z], 0.014, yellow);
  box(L, 0.26, 2.46, red, 0, 2.94, 0, true); box(L, 0.08, 2.5, white, 0, 2.8, 0); box(L, 0.24, 2.3, rubber, 0, 0.14, 0);
  for (const x of [-10, -6, 0.5, 7, 11]) box(2.6, 0.3, 1.7, grey, x, 3.2, 0);
  for (const x of [-6.25, 0, 6.25]) for (let k = -3; k <= 3; k++) box(0.03, 2.66, k % 2 ? 2.54 : 2.44, k % 2 ? grey : rubber, x + k * 0.032, 1.66, 0.002);
  for (const d of D) { rod([d, 0.35, 0.4], [d, 2.7, 0.4], 0.02, yellow); box(h * 2 + 0.12, 0.12, 0.08, black, d, 2.52, Z - 0.03); }
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.8, 4.2) }); for (const z of [-0.4, 0.4]) box(L - 1, 0.02, 0.12, glow, 0, 2.7, z);
  // sliding doors
  const leaves = D.flatMap((d) => [-1, 1].map((s) => {
    const l = new THREE.Group(); const w = h - 0.015; g.add(l);
    const p = (ww, hh, dd, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(ww, hh, dd), m); b.position.set(x, y, z); l.add(b); };
    p(w, 0.5, 0.05, red, 0, 0.62, 0); p(w, 0.12, 0.05, black, 0, 2.4, 0); for (const e of [-1, 1]) p(0.07, 2.1, 0.05, black, e * (w / 2 - 0.035), 1.4, 0); p(w - 0.1, 1.5, 0.02, glass, 0, 1.6, 0); p(0.03, 1.1, 0.07, yellow, -s * (w / 2 - 0.12), 1.4, 0.03);
    return { l, x: d + (s * h) / 2, s };
  }));
  // noses: the body, drawn in and laid back
  for (const s of [-1, 1]) {
    const shape = (len, hh, w, y, m, lean) => {
      const b = new THREE.BoxGeometry(len, hh, w, 8, 6, 10), p = b.attributes.position;
      for (let i = 0; i < p.count; i++) { const t = p.getX(i) / len + 0.5, u = p.getY(i) + y; p.setZ(i, p.getZ(i) * (1 - 0.34 * t * t)); p.setX(i, p.getX(i) - Math.max(0, u - 0.9) * lean * t); }
      b.computeVertexNormals(); const n = add(b, m, s * (L / 2 + len / 2), y, 0, true); if (s < 0) n.rotation.y = Math.PI; return n;
    };
    shape(1.5, 1.0, 2.5, 0.66, red, 0.32); shape(1.44, 1.72, 2.47, 1.98, black, 0.32); shape(0.9, 0.26, 2.44, 2.94, red, 0.3);
    for (const z of [-0.62, 0.62]) { const l = add(new THREE.SphereGeometry(0.09, 16, 10), new THREE.MeshBasicMaterial({ color: s > 0 ? new THREE.Color(9, 8.4, 7) : new THREE.Color(4, 0.25, 0.15) }), s * (L / 2 + 1.44), 0.86, z); l.scale.x = 0.5; }
  }
  const words = (w, hh, draw, x, y, W2, glowK = 0) => { const t = canvasTexture(w, hh, draw); const m = new THREE.Mesh(new THREE.PlaneGeometry(W2, (W2 * hh) / w), glowK ? new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(glowK, glowK, glowK) }) : std({ map: t, transparent: true, roughness: 0.3 })); m.position.set(x, y, Z + 0.006); g.add(m); };
  for (const x of [-6.25 + 3.2 - 1.6, 6.25 - 1.6]) words(1024, 128, (c, w, hh) => { c.fillStyle = '#060606'; c.fillRect(0, 0, w, hh); c.fillStyle = '#ffa31a'; c.font = `600 88px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('504  PROJECTS', w / 2, 68); }, x, 2.62, 1.9, 1.7);
  for (const x of [-12, -4.7, 1.55, 11.6]) words(512, 160, (c) => { c.fillStyle = '#fff'; c.font = `700 italic 140px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('TTC', 256, 88); }, x, 0.62, 0.95);
  rod([0.4, 3.3, 0], [1.4, 3.9, 0], 0.03, grey); rod([1.4, 3.9, 0], [0.7, 4.5, 0], 0.025, grey); rod([0.7, 4.5, -0.6], [0.7, 4.5, 0.6], 0.025, grey);
  g.userData.open = (k) => leaves.forEach(({ l, x, s }) => { l.position.set(x + s * k * (h - 0.05), 0, Z - 0.03 + Math.min(1, k * 6) * 0.06); });
  g.userData.open(0);
  return g;
}

export function makeStreet(tex, skin) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x2b3054); scene.fog = new THREE.FogExp2(0x3a3148, 0.008);
  const { box, rod, ground, add } = kit(scene);
  const HALF = 26, W = HALF * 2, wallZ = -5.4, TOP = 4.05;
  const sky = add(new THREE.PlaneGeometry(76, 19), new THREE.MeshBasicMaterial({ map: skyline(), fog: false, color: 0xd8d8d8 }), -6.4, 13.6, -32);
  sky.receiveShadow = false;
  const wall = nameWall(scene, {
    maps: brickMaps(), tex, skin: { wall: '#c22a20', trim: '#571410', ink: '#f7f3ea' }, z: wallZ, low: 0, high: TOP, half: HALF, trimLow: 3.6, uv: [2.4, 1.6],
    oneLine: mask(skin.name), twoLine: mask(skin.name), y: 1.85, cap: 1.65, maxW: 7, reach: 0.15, tall: { w: 0.76, y: 2.6, posters: true },
    posters: ['/media/art-action-live-painting.jpg', '/media/reels/DYXmxBVxKOs.jpg'],
  });
  const conc = std({ map: tex.concrete, color: 0x9a968e, roughness: 0.9, envMapIntensity: 0.45 }), dark = std({ map: tex.concrete, color: 0x3c3a38, roughness: 0.95 });
  box(W, 0.18, 0.5, conc, 0, TOP + 0.09, wallZ + 0.05, true); box(W, 0.3, 0.12, dark, 0, 0.15, wallZ + 0.05);
  // road: damp asphalt between two sidewalks, rails set in a concrete track bed
  const g1 = grain(5), asphalt = std({ map: g1, bumpMap: g1, bumpScale: 2, color: 0x4a494c, roughness: 0.5, envMapIntensity: 1.1 });
  ground(W, 9, conc, 0, 0, 4.5, 0.24); ground(W, 1.5, conc, 0, 0, wallZ + 0.75, 0.24);
  for (let x = -HALF; x < HALF; x += 1.6) box(0.014, 0.004, 9, dark, x, 0, 4.6);
  for (const z of [0.02, wallZ + 1.52]) box(W, 0.18, 0.18, conc, 0, -0.085, z);
  ground(W, 4, asphalt, 0, -0.15, -1.95, 0.5);
  const bed = std({ map: tex.concrete, color: 0x6d6a66, roughness: 0.7, envMapIntensity: 0.9 }); ground(W, 2.3, bed, 0, -0.147, TRAM.z, 0.3);
  const rail = std({ color: 0xc4bdb4, metalness: 1, roughness: 0.22, envMapIntensity: 1.8 }), slot = std({ color: 0x101010, roughness: 0.9 });
  for (const s of [-0.75, 0.75]) { box(W, 0.012, 0.07, rail, 0, -0.14, TRAM.z + s); box(W, 0.012, 0.045, slot, 0, -0.141, TRAM.z + s + 0.058); }
  const strip = std({ color: 0xe0a400, roughness: 0.55 }); ground(W, 0.42, strip, 0, 0.004, 0.36);
  // gooseneck lamps washing the name
  const iron = std({ color: 0x17181a, roughness: 0.4, metalness: 0.5 }), hot = new THREE.MeshBasicMaterial({ color: new THREE.Color(11, 8.6, 5.4) });
  for (let i = -5; i <= 5; i++) {
    const x = i * 2.6; rod([x, TOP + 0.1, wallZ], [x, TOP + 0.34, wallZ + 0.45], 0.022, iron); rod([x, TOP + 0.34, wallZ + 0.45], [x, TOP + 0.12, wallZ + 0.85], 0.022, iron);
    const c = add(new THREE.ConeGeometry(0.2, 0.2, 24, 1, true), iron, x, TOP + 0.04, wallZ + 0.87); c.material.side = THREE.DoubleSide; add(new THREE.SphereGeometry(0.06, 12, 8), hot, x, TOP - 0.01, wallZ + 0.87);
  }
  const wash = new THREE.RectAreaLight(0xffd9a4, 34, 28, 0.3); wash.position.set(0, TOP - 0.05, wallZ + 0.95); wash.lookAt(0, 1.7, wallZ); scene.add(wash);
  scene.add(new THREE.HemisphereLight(0x8d9ad8, 0x3a2a24, 1.1));
  const key = new THREE.SpotLight(0xffd8a0, 190, 26, 0.95, 0.8, 1.6); key.position.set(-5.4, 6.2, 3.4); key.target.position.set(0.4, 0, -1.6); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0006; key.shadow.radius = 5; scene.add(key, key.target);
  // the stop: a TTC pole
  const pole = new THREE.Group(); scene.add(pole);
  {
    const k = kit(pole), t = canvasTexture(384, 640, (x, w, h) => {
      x.fillStyle = '#d8232a'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.fillRect(0, 170, w, 300); x.font = `700 italic 128px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('TTC', w / 2, 92);
      x.fillStyle = '#d8232a'; x.beginPath(); x.roundRect(112, 212, 160, 176, 26); x.fill(); x.fillStyle = '#fff'; x.fillRect(132, 240, 120, 72); x.beginPath(); x.arc(150, 350, 13, 0, 7); x.arc(234, 350, 13, 0, 7); x.fill(); x.strokeStyle = '#d8232a'; x.lineWidth = 10; x.beginPath(); x.moveTo(150, 392); x.lineTo(126, 430); x.moveTo(234, 392); x.lineTo(258, 430); x.moveTo(192, 210); x.lineTo(230, 186); x.stroke();
      x.fillStyle = '#fff'; x.font = `600 84px ${FONT}`; x.fillText('504', w / 2, 560);
    });
    k.rod([0, 0, 0], [0, 2.75, 0], 0.032, iron); k.box(0.42, 0.7, 0.03, [iron, iron, iron, iron, 0, 0].map((m) => m || std({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 0.3 })), 0, 2.36, 0.05, true);
    k.add(new THREE.CylinderGeometry(0.11, 0.13, 0.06, 20), iron, 0, 0.03, 0);
  }
  pole.position.z = 0.95;
  for (const z of [TRAM.z - 0.3, TRAM.z + 0.3]) rod([-HALF, 4.55, z], [HALF, 4.55, z], 0.012, iron);
  const tram = makeStreetcar(tex); tram.position.set(-80, -0.14, TRAM.z); tram.visible = false; scene.add(tram);
  const spill = new THREE.RectAreaLight(0xfff0d8, 0, 24, 1); scene.add(spill);
  const lamp = new THREE.PointLight(0xffe2b4, 0, 8, 1.5); scene.add(lamp);
  const leaves = makeLeaves(scene, (z) => (z < -0.1 && z > wallZ + 1.5 ? -0.15 : 0));
  return {
    scene, wall, lamp, pole, tram, kind: 'streetcar', wallZ,
    step(dt, S) {
      const on = Math.abs(S.tramX) < 46; tram.visible = on; tram.position.x = S.tramX; tram.userData.open(S.doors);
      tram.position.y = -0.14 + Math.sin(S.time * 23) * 0.0015 * Math.min(1, Math.abs(S.tramV) / 4);
      const l = Math.max(-13, S.tramX - 13), r = Math.min(13, S.tramX + 13), w = Math.max(0, r - l);
      spill.width = Math.max(0.01, w); spill.position.set((l + r) / 2, 1.7, TRAM.z + TRAM.W / 2 + 0.05); spill.rotation.y = Math.PI; spill.intensity = on && w > 0 ? 2.6 : 0;
      leaves(dt, S.wind, S.time);
    },
  };
}
export { smooth };
