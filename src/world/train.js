import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { cabFace, panelNormal, trainDecals, image } from './textures.js';

/**
 * A Toronto Rocket, in metres: stainless body, open gangways, four double doors a side, red seats, and a
 * row of car cards above the windows. The same car is the train you watch arrive and the car you ride in.
 * Local axes: x along the train, y = 0 at floor (platform) level, sides at z = +/- HALF.
 */
export const CAR = { L: 23, pitch: 23.5, HALF: 1.52, doors: [-8.1, -2.7, 2.7, 8.1], doorW: 1.56, doorH: 1.98, sideTop: 2.22 };
const WINDOWS = [[-10.35, 1.0], [-5.4, 2.3], [0, 2.3], [5.4, 2.3], [10.35, 1.0]];
const WIN = { y: 0.92, h: 0.95 };

function rounded(target, x, y, w, h, r) {
  target.moveTo(x + r, y);
  target.lineTo(x + w - r, y); target.quadraticCurveTo(x + w, y, x + w, y + r);
  target.lineTo(x + w, y + h - r); target.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  target.lineTo(x + r, y + h); target.quadraticCurveTo(x, y + h, x, y + h - r);
  target.lineTo(x, y + r); target.quadraticCurveTo(x, y, x + r, y);
  return target;
}
const plate = (shape, depth) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 5 });
const frame = (x, y, w, h, r, t) => {
  const s = rounded(new THREE.Shape(), x - t, y - t, w + 2 * t, h + 2 * t, r + t);
  s.holes.push(rounded(new THREE.Path(), x, y, w, h, r));
  return s;
};

class Kit {
  constructor() { this.parts = {}; }
  add(mat, geo, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    (this.parts[mat] ||= []).push(g);
    return this;
  }
  box(mat, w, h, d, x, y, z, rx = 0, rz = 0) { return this.add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, 0, rx, rz); }
  rod(mat, r, len, x, y, z, axis = 'y', tilt = 0) {
    const g = new THREE.CylinderGeometry(r, r, len, 10, 1);
    return this.add(mat, g, x, y, z, 0, axis === 'z' ? Math.PI / 2 : tilt, axis === 'x' ? Math.PI / 2 : 0);
  }
  /** a flat picture from an atlas region (u0,v0,u1,v1) */
  card(mat, w, h, x, y, z, ry, uv, rx = 0) {
    const g = new THREE.PlaneGeometry(w, h);
    const a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setXY(i, uv[0] + a.getX(i) * (uv[2] - uv[0]), uv[1] + a.getY(i) * (uv[3] - uv[1]));
    return this.add(mat, g, x, y, z, ry, rx);
  }
  build(mats, group = new THREE.Group(), { cast = true } = {}) {
    for (const [name, geos] of Object.entries(this.parts)) {
      const m = new THREE.Mesh(mergeGeometries(geos), mats[name]);
      m.castShadow = cast && !['glass', 'strip', 'decal', 'cards'].includes(name);
      m.receiveShadow = false;
      m.name = name;
      group.add(m);
    }
    return group;
  }
}

/** Metres to UVs, so every steel part carries the same grain. */
function grain(geo, k = 0.5) {
  const p = geo.attributes.position, u = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) * k, (p.getY(i) + p.getZ(i)) * k);
  return geo;
}

function carBody() {
  const k = new Kit();
  const { L, HALF, doors, doorW, doorH, sideTop } = CAR;
  const skin = () => {
    const s = new THREE.Shape();
    s.moveTo(-L / 2, -0.3); s.lineTo(L / 2, -0.3); s.lineTo(L / 2, sideTop); s.lineTo(-L / 2, sideTop); s.closePath();
    for (const d of doors) s.holes.push(rounded(new THREE.Path(), d - doorW / 2, 0.0, doorW, doorH, 0.05));
    for (const [x, w] of WINDOWS) s.holes.push(rounded(new THREE.Path(), x - w / 2, WIN.y, w, WIN.h, 0.12));
    return s;
  };
  for (const side of [1, -1]) {
    const z = side * HALF;
    k.add('steel', grain(plate(skin(), 0.035)), 0, 0, side > 0 ? z - 0.035 : z);
    k.add('cream', plate(skin(), 0.03), 0, 0, side > 0 ? z - 0.16 : z + 0.13);
    for (const [x, w] of WINDOWS) {
      k.add('rubber', plate(frame(x - w / 2, WIN.y, w, WIN.h, 0.12, 0.045), 0.2), 0, 0, side > 0 ? z - 0.185 : z - 0.015);
      k.add('glass', new THREE.PlaneGeometry(w + 0.04, WIN.h + 0.04), x, WIN.y + WIN.h / 2, z - side * 0.03, side > 0 ? 0 : Math.PI);
    }
    for (const d of doors) {
      // the frame round each doorway, and a brushed threshold
      k.add('steelDark', plate(frame(d - doorW / 2, 0.0, doorW, doorH, 0.05, 0.05), 0.21), 0, 0, side > 0 ? z - 0.19 : z - 0.02);
      k.box('steelDark', doorW, 0.03, 0.22, d, 0.0, z - side * 0.08);
    }
    // seams and rub rails
    for (const x of [-9.35, -6.85, -4.0, -1.45, 1.45, 4.0, 6.85, 9.35]) k.box('steelDark', 0.012, sideTop + 0.28, 0.006, x, (sideTop - 0.3) / 2, z + side * 0.002);
    k.box('steelDark', L, 0.03, 0.02, 0, sideTop + 0.0, z);
    k.box('steelDark', L, 0.05, 0.02, 0, -0.28, z);
    // roof shoulder: the curve from side to top
    const c = new THREE.CylinderGeometry(0.62, 0.62, L, 10, 1, true, 0, Math.PI / 2);
    c.rotateZ(Math.PI / 2); c.rotateX(side > 0 ? -Math.PI / 2 : 0);
    k.add('steel', grain(c), 0, sideTop - 0.12, side * (HALF - 0.62));
    // numbers, logo and the amber side board
    const ry = side > 0 ? 0 : Math.PI, out = z + side * 0.006;
    k.card('decal', 1.0, 0.13, 0.35, WIN.y + WIN.h - 0.1, z - side * 0.02, ry, [0, 0.75, 1, 1]);
    k.card('decal', 0.42, 0.18, -1.52, 0.55, out, ry, [0.04, 0.48, 0.29, 0.71]);
    k.card('decal', 0.4, 0.18, 9.3, 1.75, out, ry, [0.37, 0.48, 0.63, 0.71]);
    for (const x of [-3.8, 6.98]) k.card('decal', 0.17, 0.17, x, 1.5, out, ry, [0.781, 0.469, 0.906, 0.719]);

    // inside: cards of Liam's work, light strip, seats, poles, glass by the doors
    // Each card is one cell of cards.webp (two columns, four rows), at its own 3.2 : 1 shape: never stretched.
    for (let i = 0; i < 18; i++) {
      const n = (i * 3 + (side > 0 ? 0 : 5)) % 8, c = n % 2, r = Math.floor(n / 2);
      k.card('cards', 1.152, 0.36, -10.37 + i * 1.22, 2.12, z - side * 0.3, side > 0 ? Math.PI : 0, [c / 2, 1 - (r + 1) / 4, (c + 1) / 2, 1 - r / 4], 0.55);
    }
    k.box('cream', L, 0.4, 0.02, 0, 2.13, z - side * 0.275, -side * 0.55);
    k.box('strip', L - 0.6, 0.05, 0.24, 0, 2.31, side * 0.86);
    for (const [x, w] of WINDOWS) {
      if (w < 2) continue;
      for (let i = 0; i < 4; i++) {
        const sx = x - w / 2 + 0.29 + i * 0.575;
        k.box('seat', 0.565, 0.07, 0.42, sx, 0.46, z - side * 0.42);
        k.box('seat', 0.565, 0.48, 0.05, sx, 0.72, z - side * 0.2, side * 0.12);
      }
      k.box('cream', w, 0.4, 0.3, x, 0.2, z - side * 0.36);
      for (const e of [-1, 1]) {
        k.rod('red', 0.017, 1.55, x + e * (w / 2 + 0.16), 1.45, z - side * 0.62, 'y', -side * 0.22);
        k.rod('chrome', 0.017, 0.62, x + e * (w / 2 + 0.16), 0.52, z - side * 0.46);
        k.add('glassPane', new THREE.PlaneGeometry(0.42, 0.72), x + e * (w / 2 + 0.16), 1.0, z - side * 0.4, Math.PI / 2);
      }
      k.rod('chrome', 0.017, w + 0.3, x, 2.02, z - side * 0.62, 'x');
    }
  }
  k.box('steel', L, 0.03, 1.86, 0, sideTop + 0.49, 0);
  k.box('ceiling', L, 0.02, 1.5, 0, 2.36, 0);
  k.box('ceiling', L, 0.02, 0.5, 0, 2.29, 1.22, -0.35);
  k.box('ceiling', L, 0.02, 0.5, 0, 2.29, -1.22, 0.35);
  k.box('rubberFloor', L, 0.05, HALF * 2 - 0.1, 0, -0.03, 0);
  k.box('red', L, 0.004, 0.07, 0, 0.0, 0);
  k.rod('chrome', 0.017, L, 0, 2.14, 0, 'x');
  for (let x = -10.8; x < 11; x += 1.35) {
    k.add('red', new THREE.TorusGeometry(0.075, 0.013, 6, 12), x, 2.02, 0, Math.PI / 2);
  }
  // the open end: gangway bellows
  for (const e of [-1, 1]) {
    k.box('rubber', 0.3, 0.32, 2.7, e * (L / 2 + 0.1), 2.38, 0);
    for (const s of [1, -1]) k.box('rubber', 0.3, 2.6, 0.5, e * (L / 2 + 0.1), 1.05, s * 1.16);
  }
  // underframe, bogies and wheels
  k.box('under', L - 0.6, 0.42, 2.5, 0, -0.55, 0);
  for (const e of [-1, 1]) {
    k.box('under', 2.7, 0.3, 2.4, e * 7.6, -0.72, 0);
    for (const w of [-1, 1]) for (const s of [1, -1]) k.rod('wheel', 0.36, 0.12, e * 7.6 + w * 0.95, -0.72, s * 0.74, 'z');
  }
  for (const x of [-3, 0.6, 3.6]) k.box('under', 1.7, 0.5, 2.7, x, -0.62, 0);
  return k;
}

/** One half of every doorway on one side; slide the group to open them all. */
function leaves(side, half) {
  const k = new Kit();
  const { HALF, doors, doorW, doorH } = CAR;
  const w = doorW / 2;
  for (const d of doors) {
    const x0 = half < 0 ? d - w : d;
    const s = new THREE.Shape();
    s.moveTo(x0, 0.01); s.lineTo(x0 + w, 0.01); s.lineTo(x0 + w, doorH - 0.01); s.lineTo(x0, doorH - 0.01); s.closePath();
    const wx = x0 + (half < 0 ? 0.13 : 0.15), ww = w - 0.28;
    s.holes.push(rounded(new THREE.Path(), wx, 0.92, ww, 0.86, 0.1));
    const z = side * (HALF - 0.09);
    k.add('steel', grain(plate(s, 0.035)), 0, 0, z - 0.0175);
    k.add('rubber', plate(frame(wx, 0.92, ww, 0.86, 0.1, 0.035), 0.055), 0, 0, z - 0.0275);
    k.add('glass', new THREE.PlaneGeometry(ww + 0.03, 0.89), wx + ww / 2, 1.35, z, side > 0 ? 0 : Math.PI);
    k.box('rubber', 0.045, doorH - 0.02, 0.05, half < 0 ? d - 0.024 : d + 0.024, doorH / 2, z);
    const st = [0, 0.24, 1, 0.41];
    k.card('decal', ww, 0.085, wx + ww / 2, 0.98, z + side * 0.031, side > 0 ? 0 : Math.PI, st);
    k.card('decal', ww, 0.085, wx + ww / 2, 0.98, z - side * 0.031, side > 0 ? Math.PI : 0, st);
  }
  return k;
}

function nose() {
  const { HALF } = CAR;
  const D = 1.25, y0 = -0.5, y1 = 2.72;
  const g = new THREE.BoxGeometry(D, y1 - y0, HALF * 2, 10, 14, 14);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = (p.getX(i) + D / 2) / D;
    const v = (p.getY(i) + (y1 - y0) / 2) / (y1 - y0);
    const b = (p.getZ(i) / HALF);
    p.setZ(i, p.getZ(i) * (1 - 0.13 * t * t) * (1 - 0.2 * Math.max(0, v - 0.75) * 4 * 0.5));
    // raked windshield, bowed from side to side
    p.setX(i, p.getX(i) - t * (0.5 * Math.max(0, v - 0.35) ** 1.5 + 0.34 * b * b));
    if (v > 0.8) p.setY(i, p.getY(i) - 0.5 * (v - 0.8) * (t * 0.8 + b * b * 0.8));
  }
  g.computeVertexNormals();
  return { geo: g, x: CAR.L / 2 + D / 2 - 0.02, y: (y0 + y1) / 2 };
}

export async function makeTrain(tex) {
  const cards = await image('/world/cards.webp');
  const decals = trainDecals();
  const dents = panelNormal();
  dents.repeat.set(0.16, 0.9);
  const std = (o) => new THREE.MeshStandardMaterial(o);
  // the inside is lit by its own strips: a little of each surface's colour is baked in as glow
  const lit = (color, glow, o = {}) => std({ color, emissive: color, emissiveIntensity: glow, roughness: 0.62, ...o });
  const mats = {
    steel: std({ map: tex.steel, roughnessMap: tex.steelRough, normalMap: dents, normalScale: new THREE.Vector2(0.5, 0.16), color: new THREE.Color(1.85, 1.82, 1.74), metalness: 0.42, roughness: 0.5, envMapIntensity: 3 }),
    steelDark: std({ color: 0x85888b, metalness: 0.7, roughness: 0.42, envMapIntensity: 1.8 }),
    rubber: std({ color: 0x0d0e0f, roughness: 0.7 }),
    glass: std({ color: 0x0b1013, transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0.1, envMapIntensity: 1.6 }),
    glassPane: std({ color: 0xbfe0d4, transparent: true, opacity: 0.22, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false }),
    cream: lit(0xd2d0c8, 0.12),
    ceiling: lit(0xcfcec8, 0.1),
    strip: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.45, 1.36) }),
    seat: lit(0xa8141c, 0.3, { roughness: 0.5 }),
    red: lit(0xb0161c, 0.3, { roughness: 0.35 }),
    chrome: std({ color: 0xd6d8da, metalness: 1, roughness: 0.24, emissive: 0x3a3a38 }),
    rubberFloor: lit(0x74757a, 0.22, { roughness: 0.5 }),
    cards: std({ map: cards, emissiveMap: cards, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.75, envMapIntensity: 0.3 }),
    decal: std({ map: decals, emissiveMap: decals, emissive: 0xffffff, emissiveIntensity: 0.32, transparent: true, alphaTest: 0.3, roughness: 0.5 }),
    under: std({ color: 0x141414, roughness: 0.85, metalness: 0.3 }),
    wheel: std({ color: 0x55504a, metalness: 0.9, roughness: 0.4 }),
  };
  const body = carBody().build(mats);
  const doors = {};
  for (const side of [1, -1]) for (const half of [1, -1]) doors[`${side}${half}`] = leaves(side, half).build(mats);

  const makeCar = () => {
    const car = new THREE.Group();
    car.add(body.clone());
    car.leaves = {};
    for (const key of Object.keys(doors)) { const d = doors[key].clone(); car.leaves[key] = d; car.add(d); }
    /** o: 0 shut, 1 open */
    car.openDoors = (side, o) => {
      const s = o * (CAR.doorW / 2 - 0.06);
      car.leaves[`${side}1`].position.x = s;
      car.leaves[`${side}-1`].position.x = -s;
    };
    return car;
  };

  /** The car next door, seen through the open gangway */
  const makeNeighbour = () => {
    const car = new THREE.Group();
    car.add(body.clone(), ...Object.values(doors).map((d) => d.clone()));
    return car;
  };
  // the arriving train: a cab car leading two more
  const train = new THREE.Group();
  const cars = [1, 0, -1].map((i) => { const c = makeCar(); c.position.x = i * CAR.pitch; train.add(c); return c; });
  const n = nose();
  const face = cabFace();
  const faceMat = std({ map: face, emissiveMap: face, emissive: 0xffffff, emissiveIntensity: 0.12, roughness: 0.18, envMapIntensity: 1.4 });
  const mask = std({ color: 0x0b0c0d, roughness: 0.32 });
  const cap = new THREE.Mesh(n.geo, [faceMat, mats.under, mask, mats.under, mats.steel, mats.steel]);
  cap.castShadow = true;
  cap.position.set(CAR.pitch + n.x, n.y, 0);
  train.add(cap);
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(26, 24, 20) });
  const lamps = [];
  for (const s of [1, -1]) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 8), lampMat);
    l.position.set(CAR.pitch + CAR.L / 2 + 0.98, 0.2, s * 0.98);
    train.add(l); lamps.push(l);
  }
  // the same cab closes the far end, showing red
  const tail = cap.clone(); tail.rotation.y = Math.PI; tail.position.x = -cap.position.x; train.add(tail);
  const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 0.35, 0.2) });
  for (const s of [1, -1]) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), red);
    l.position.set(-(CAR.pitch + CAR.L / 2 + 0.72), 2.2, s * 0.86); train.add(l);
  }
  train.openDoors = (o) => cars.forEach((c) => c.openDoors(1, o));
  train.noseX = CAR.pitch + CAR.L / 2 + 1.23;
  train.tailX = -train.noseX;
  train.cars = cars;
  return { train, makeCar, makeNeighbour, mats };
}
