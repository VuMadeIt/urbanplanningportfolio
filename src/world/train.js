import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { cabFace, panelNormal, trainDecals, image, velour, peelNormal, fleckFloor } from './textures.js';
import { breathe } from './pictures.js';

/**
 * A Toronto Rocket, in metres: stainless body, open gangways, four double doors a side, red seats, and a
 * row of car cards above the windows. The same car is the train you watch arrive and the car you ride in.
 * Local axes: x along the train, y = 0 at floor (platform) level, sides at z = +/- HALF.
 */
export const CAR = { L: 23, pitch: 23.5, HALF: 1.52, doors: [-8.1, -2.7, 2.7, 8.1], doorW: 1.56, doorH: 1.98, sideTop: 2.22 };
export const NOSE = CAR.pitch + CAR.L / 2 + 1.23; // how far the front of the train is from its middle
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
      if (['cream', 'ceiling', 'rubberFloor'].includes(name)) geos.forEach((g) => grain(g, 1.25));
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

/** A cushion with soft edges, its cloth laid on in metres from whichever side it faces */
function cushion(w, h, d, x) {
  const g = new RoundedBoxGeometry(w, h, d, 3, Math.min(h, d) * 0.42);
  const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    if (nx > ny && nx > nz) u.setXY(i, p.getZ(i) * 2, p.getY(i) * 2);
    else u.setXY(i, (p.getX(i) + x) * 2, (ny > nz ? p.getZ(i) : p.getY(i)) * 2 + x);
  }
  return g;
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
    // Four to every door, so the grab poles stand in the gaps between them.
    for (let i = 0; i < 16; i++) {
      const n = (i * 3 + (side > 0 ? 0 : 5)) % 8, c = n % 2, r = Math.floor(n / 2);
      k.card('cards', 1.216, 0.38, -10.125 + i * 1.35, 2.12, z - side * 0.3, side > 0 ? Math.PI : 0, [c / 2, 1 - (r + 1) / 4, (c + 1) / 2, 1 - r / 4], 0.55);
    }
    k.box('cream', L, 0.42, 0.02, 0, 2.125, z - side * 0.28, -side * 0.55);
    k.box('strip', L - 0.6, 0.05, 0.24, 0, 2.31, side * 0.86);
    for (const [x, w] of WINDOWS) {
      if (w < 2) continue;
      for (let i = 0; i < 4; i++) {
        const sx = x + (i - 1.5) * 0.61;
        // velour cushions in a moulded grey shell, clear of the wall and the window frame behind
        k.add('seat', cushion(0.58, 0.085, 0.42, sx), sx, 0.462, z - side * 0.49);
        k.add('seat', cushion(0.58, 0.46, 0.075, sx), sx, 0.725, z - side * 0.275, 0, side * 0.12);
        k.box('shell', 0.605, 0.035, 0.44, sx, 0.408, z - side * 0.48);
        k.box('shell', 0.605, 0.53, 0.03, sx, 0.725, z - side * 0.242, side * 0.12);
      }
      k.box('cream', 2.44, 0.39, 0.3, x, 0.195, z - side * 0.42);
      // a glass screen at each end of the bench, held by a pole from floor to ceiling, and a rail between the poles
      for (const e of [-1, 1]) {
        const at = x + e * 1.48;
        k.rod('red', 0.017, 2.33, at, 1.165, z - side * 0.57);
        k.add('glassPane', new THREE.PlaneGeometry(0.38, 0.94), at, 0.95, z - side * 0.365, Math.PI / 2);
        for (const y of [0.48, 1.42]) k.rod('steelDark', 0.011, 0.38, at, y, z - side * 0.365, 'z');
        k.rod('steelDark', 0.011, 0.96, at, 0.95, z - side * 0.175);
      }
      k.rod('red', 0.014, 2.96, x, 1.86, z - side * 0.57, 'x');
    }
  }
  k.box('steel', L, 0.03, 1.86, 0, sideTop + 0.49, 0);
  k.box('ceiling', L, 0.02, 1.5, 0, 2.36, 0);
  // the coves come down to the top of the cards
  for (const s of [1, -1]) k.box('ceiling', L, 0.02, 0.43, 0, 2.335, s * 0.945, s * 0.127);
  k.box('rubberFloor', L, 0.05, HALF * 2 - 0.1, 0, -0.03, 0);
  k.box('red', L, 0.004, 0.07, 0, 0.0, 0);
  k.rod('chrome', 0.017, L, 0, 2.14, 0, 'x');
  for (let x = -10.8; x < 11; x += 1.35) {
    k.box('shell', 0.034, 0.1, 0.012, x, 2.1, 0);
    k.add('red', new THREE.TorusGeometry(0.066, 0.011, 8, 24), x, 1.99, 0);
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
  await breathe();
  dents.repeat.set(0.16, 0.9);
  const std = (o) => new THREE.MeshStandardMaterial(o);
  // the inside is lit by its own strips: a little of each surface's colour is baked in as glow.
  // `shade` is GLSL for how much of that light reaches a point (p: metres from the middle of the car)
  const lit = (color, glow, o = {}, shade = '1.') => {
    const m = std({ color, emissive: color, emissiveIntensity: glow, roughness: 0.62, ...o });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCar;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCar;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec3 p = vec3(vCar.x, vCar.y, abs(vCar.z));
          float reach = ${shade};
          diffuseColor.rgb *= reach;`)
        .replace('#include <emissivemap_fragment>', `
          totalEmissiveRadiance *= reach;
          #ifdef USE_MAP
            totalEmissiveRadiance *= sampledDiffuseColor.rgb;
          #endif
          #ifdef FUZZ
          { // pile catches the light at its tips, most of all where you look along it
            float edge = pow(1. - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0., 1.), 2.2);
            totalEmissiveRadiance += vec3(.95, .3, .26) * edge * reach * sampledDiffuseColor.r * .8;
          }
          #endif`);
    };
    m.customProgramCacheKey = () => shade + (o.defines ? 'f' : '');
    return m;
  };
  const cloth = velour();
  await breathe();
  const peel = peelNormal(), fleck = fleckFloor();
  await breathe();
  const mats = {
    steel: std({ map: tex.steel, roughnessMap: tex.steelRough, normalMap: dents, normalScale: new THREE.Vector2(0.5, 0.16), color: new THREE.Color(1.85, 1.82, 1.74), metalness: 0.42, roughness: 0.5, envMapIntensity: 3 }),
    steelDark: std({ color: 0x85888b, metalness: 0.7, roughness: 0.42, envMapIntensity: 1.8 }),
    rubber: std({ color: 0x0d0e0f, roughness: 0.7 }),
    glass: std({ color: 0x0b1013, transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0.1, envMapIntensity: 1.6 }),
    glassPane: std({ color: 0xcfe0dc, transparent: true, opacity: 0.16, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false }),
    cream: lit(0xdedcd6, 0.17, { normalMap: peel, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.42 }, 'mix(.42, 1., smoothstep(-.05, .75, p.y)) * mix(1., .72, smoothstep(1.7, 1.98, p.y) * step(p.y, 2.0))'),
    ceiling: lit(0xd6d5cf, 0.14, { normalMap: peel, normalScale: new THREE.Vector2(0.25, 0.25), roughness: 0.5 }, 'mix(1., .7, smoothstep(.7, .05, p.z))'),
    strip: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.45, 1.36) }),
    seat: lit(0xc4161f, 0.24, { map: cloth.map, normalMap: cloth.normal, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 1, envMapIntensity: 0.25, defines: { STANDARD: '', FUZZ: '' } },
      'mix(.38, 1., smoothstep(.0, .2, length(vec2(p.z - 1.21, p.y - .5)))) * mix(.45, 1., smoothstep(.41, .47, p.y))'),
    shell: lit(0x6f7174, 0.1, { roughness: 0.45, metalness: 0.2 }),
    red: lit(0xb0161c, 0.3, { roughness: 0.35 }),
    chrome: std({ color: 0xd6d8da, metalness: 1, roughness: 0.24, emissive: 0x3a3a38 }),
    rubberFloor: lit(0x8c8d92, 0.2, { map: fleck, roughness: 0.46 }, 'mix(1., .5, smoothstep(.75, 1.4, p.z))'),
    cards: std({ map: cards, emissiveMap: cards, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.75, envMapIntensity: 0.3 }),
    decal: std({ map: decals, emissiveMap: decals, emissive: 0xffffff, emissiveIntensity: 0.32, transparent: true, alphaTest: 0.3, roughness: 0.5 }),
    under: std({ color: 0x141414, roughness: 0.85, metalness: 0.3 }),
    wheel: std({ color: 0x55504a, metalness: 0.9, roughness: 0.4 }),
  };
  const kit = carBody();
  await breathe();
  const body = kit.build(mats);
  await breathe();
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

  await breathe();
  // cars whose doors stay shut (the passing train, the cars next door): doors and body in one piece per surface
  const shut = new THREE.Group();
  for (const m of body.children) {
    const same = Object.values(doors).flatMap((d) => d.children.filter((c) => c.material === m.material));
    const one = m.clone();
    if (same.length) one.geometry = mergeGeometries([m.geometry, ...same.map((c) => c.geometry)]);
    shut.add(one);
  }
  /** The car next door, seen through the open gangway */
  const makeNeighbour = () => shut.clone();
  // the arriving train: a cab car leading two more
  const train = new THREE.Group();
  for (const i of [1, 0, -1]) { const c = shut.clone(); c.position.x = i * CAR.pitch; train.add(c); }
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
  return { train, makeCar, makeNeighbour };
}
