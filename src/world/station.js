import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TILE, tileMaps, tactileNormal, nameMask, softShadow, canvasTexture, drawPlatformSign, columnSign, image } from './textures.js';
import { breathe } from './pictures.js';

/**
 * An island platform, like Eglinton or Union: you stand between two tracks and read the name on the
 * far wall. In metres. x runs along the track, the platform edge is z = 0, its floor is y = 0.
 */
export const HALL = { half: 18, wallZ: -3.6, trackZ: -1.75, depth: 7, nearTrackZ: 8.75, ceil: 3.55, trimLow: 2.96, bed: -1.25 };

/** Liam's work, framed on the wall. The two that hang either side of the name come first. */
const POSTERS = {
  home: ['/media/art-sneaky-dees.jpg', '/media/reels/Db52C25Sbgu.jpg', '/media/art-yonge-dundas-workshop.jpg', '/media/art-duncan-portrait.jpg'],
  social: ['/media/reels/DYXmxBVxKOs.jpg', '/media/reels/Ddr26Xez5Mc.jpg', '/media/reels/DaLjq-hikR0.jpg', '/media/reels/DcOkmuiymGW.jpg'],
  'case-studies': ['/media/art-yzd-experience-centre.jpg', '/media/reels/DaLjq-hikR0.jpg', '/media/trca-wetland.jpg', '/media/reels/DZ1i4ONktqW.jpg'],
  projects: ['/media/reels/DcOkmuiymGW.jpg', '/media/podcast-plannerama.jpg', '/media/art-yonge-dundas-workshop.jpg', '/media/reels/DZ51Bq-R6Ep.jpg'],
  art: ['/media/art-duncan-portrait.jpg', '/media/art-reference-library.jpg', '/media/art-sneaky-dees.jpg', '/media/art-yonge-dundas-workshop.jpg'],
  contact: ['/media/liam-podium.jpg', '/media/liam-headshot.jpg', '/media/art-action-live-painting.jpg', '/media/reels/DZ51Bq-R6Ep.jpg'],
};
export const postersFor = (id) => POSTERS[id] || POSTERS.home;

const srgb = (c) => new THREE.Color(c);

/** The tile wall: colours, trim band, painted name and grime, all in one material. */
function wallMaterial(maps, tex) {
  const u = {
    uWall: { value: srgb('#dcd8dc') }, uTrim: { value: srgb('#1c1c1e') }, uInk: { value: srgb('#1c1c1e') },
    uName: { value: null }, uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uPaint: { value: 1 }, uInfo: { value: maps.info }, uGrime: { value: tex.terrazzoRough }, uTrimLow: { value: HALL.trimLow },
  };
  const m = new THREE.MeshStandardMaterial({ normalMap: maps.normal, roughness: 0.1, metalness: 0, envMapIntensity: 1.5 });
  m.normalScale.set(0.42, 0.42);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vAt;
      uniform vec3 uWall, uTrim, uInk; uniform sampler2D uName, uInfo, uGrime; uniform vec4 uRect; uniform float uTrimLow, uPaint;
      float paint(vec2 p) {
        vec2 q = (p - uRect.xy) / uRect.zw;
        return (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) ? 0. : texture2D(uName, q).r * uPaint;
      }`)
      .replace('#include <map_fragment>', `
        vec4 tileInfo = texture2D(uInfo, vNormalMapUv);
        vec2 lean = (vec2(tileInfo.b, fract(tileInfo.b * 7.3)) - .5) * .007;   // each slab bends the paint behind it
        float ink = paint(vAt.xy + lean);
        float trim = step(uTrimLow, vAt.y);
        float grime = texture2D(uGrime, vec2(vAt.x * .11, vAt.y * .19)).r;
        float low = smoothstep(1.0, -1.2, vAt.y);
        vec3 c = mix(uWall, uTrim, trim) * (.97 + .05 * tileInfo.r);
        c = mix(c, uInk * (.9 + .2 * tileInfo.r), ink);
        c = mix(c, mix(vec3(.44, .43, .41), uTrim * .55, trim), tileInfo.g * .8);
        c *= mix(1., .96, smoothstep(.25, .6, grime)) * mix(1., .5, low);
        c *= mix(1., .8, smoothstep(.34, 0., abs(vAt.y - uTrimLow - .02)) * step(vAt.y, uTrimLow));   // the trim shades the first row
        diffuseColor.rgb = c;`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = roughness + ink * .5 + tileInfo.g * .6 + smoothstep(.25, .7, grime) * .16 + low * .25;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 e = vec2(.012, 0.);
        vec2 slope = vec2(paint(vAt.xy + lean + e.xy) - paint(vAt.xy + lean - e.xy), paint(vAt.xy + lean + e.yx) - paint(vAt.xy + lean - e.yx));
        normal = normalize(normal + mat3(viewMatrix) * vec3(slope * .35, 0.));`);
  };
  m.userData.u = u;
  return m;
}

/** Polished terrazzo in 60 cm tiles, with a real mirror image of the station in its shine. */
function floorMaterial(tex) {
  const u = { uMirror: { value: null }, uMirrorMatrix: { value: new THREE.Matrix4() }, uShine: { value: 1 } };
  const m = new THREE.MeshStandardMaterial({ map: tex.terrazzo, roughnessMap: tex.terrazzoRough, color: 0xb8aea0, roughness: 0.85, envMapIntensity: 0.5 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec4 vMir; uniform mat4 uMirrorMatrix;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.)).xyz; vMir = uMirrorMatrix * vec4(vAt, 1.);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vAt; varying vec4 vMir; uniform sampler2D uMirror; uniform float uShine;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.40, .36, .31), .45);
        vec2 g = abs(fract(vMapUv * .8) - .5);
        float joint = smoothstep(.4925, .4965, max(g.x, g.y));
        vec2 slab = floor(vMapUv * .8);
        float tone = fract(sin(dot(slab, vec2(12.9, 78.2))) * 43758.5);
        diffuseColor.rgb *= (.86 + .2 * tone) * mix(1., .4, joint);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          float rough = roughnessFactor + joint * .5;
          vec2 muv = vMir.xy / vMir.w;
          vec2 grit = (vec2(tone, fract(tone * 9.7)) - .5) * .008;
          float away = clamp(length(vViewPosition) * .12, .4, 1.4);
          float lod = .8 + rough * 5.5;
          vec3 r = vec3(0.);
          // tall, soft streaks: a rough floor smears a reflection toward you
          for (int i = 0; i < 5; i++) {
            float o = float(i) - 2.;
            r += min(textureLod(uMirror, muv + grit + vec2(0., o * rough * .034 / away), lod).rgb, vec3(9.));
          }
          r /= 5.;
          float ndv = clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
          float fres = .09 + .91 * pow(1. - ndv, 3.4);
          reflectedLight.directSpecular *= .3;
          reflectedLight.indirectSpecular = r * fres * uShine * (1. - joint * .7);
        }`);
  };
  m.userData.u = u;
  return m;
}

/** Everything that never moves and shares a surface is drawn in one go: the same picture for a fraction of the work. */
function weld(root, keep) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), sets = new Map(), gone = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || keep.some((k) => { let p = o; while (p && p !== k) p = p.parent; return !!p; })) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const flat = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    const parts = list.length > 1 ? o.geometry.groups.map((g) => [list[g.materialIndex], g.start, g.count]) : [[list[0], 0, flat.attributes.position.count]];
    for (const [mat, start, count] of parts) {
      const g = new THREE.BufferGeometry();
      for (const n of ['position', 'normal', 'uv']) { const a = flat.attributes[n], k = a.itemSize; g.setAttribute(n, new THREE.BufferAttribute(a.array.slice(start * k, (start + count) * k), k)); }
      g.applyMatrix4(o.matrixWorld).applyMatrix4(inv);
      const id = `${mat.id}|${o.castShadow}${o.receiveShadow}${o.renderOrder}`;
      if (!sets.has(id)) sets.set(id, { mat, o, geos: [] });
      sets.get(id).geos.push(g);
    }
    gone.push(o);
  });
  gone.forEach((o) => o.removeFromParent());
  for (const { mat, o, geos } of sets.values()) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.renderOrder = o.renderOrder;
    root.add(m);
  }
}

export async function makeStation(tex) {
  const group = new THREE.Group();
  const { half, wallZ, depth, ceil, bed } = HALL;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const mesh = (geo, mat, x = 0, y = 0, z = 0, { cast = false, receive = true } = {}) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = receive;
    group.add(m);
    return m;
  };
  const uvMetres = (geo, k, a = 'x', b = 'z') => {
    const p = geo.attributes.position, uv = geo.attributes.uv, get = { x: (i) => p.getX(i), y: (i) => p.getY(i), z: (i) => p.getZ(i) };
    for (let i = 0; i < p.count; i++) uv.setXY(i, get[a](i) * k, get[b](i) * k);
    return geo;
  };

  /* ---- walls ---- */
  const maps = tileMaps();
  await breathe();
  const wallMat = wallMaterial(maps, tex);
  const wh = ceil - bed;
  const wallGeo = new THREE.PlaneGeometry(half * 2, wh);
  wallGeo.translate(0, bed + wh / 2, 0);
  {
    const p = wallGeo.attributes.position, uv = wallGeo.attributes.uv;
    // a row of tiles starts exactly where the trim band does
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + TILE.w / 2) / (TILE.w * TILE.cols), (p.getY(i) - HALL.trimLow) / (TILE.h * TILE.rows));
  }
  const front = mesh(wallGeo, wallMat, 0, 0, wallZ);
  const back = mesh(wallGeo.clone(), wallMat.clone(), 0, 0, HALL.nearTrackZ + 2.4);
  back.rotation.y = Math.PI;
  back.material.onBeforeCompile = wallMat.onBeforeCompile;

  /* ---- platform ---- */
  const floorMat = floorMaterial(tex);
  const floorGeo = new THREE.PlaneGeometry(half * 2, depth - 1.2); floorGeo.rotateX(-Math.PI / 2);
  const floor = mesh(uvMetres(floorGeo, 1 / 0.48), floorMat, 0, 0, depth / 2);
  const tactMat = std({ color: 0xe0a400, normalMap: tactileNormal(), roughness: 0.52, envMapIntensity: 0.6 });
  tactMat.normalScale.set(0.9, 0.9);
  for (const z of [0.3, depth - 0.3]) {
    const g = new THREE.PlaneGeometry(half * 2, 0.6); g.rotateX(-Math.PI / 2);
    mesh(uvMetres(g, 1 / 0.24), tactMat, 0, 0.003, z);
  }
  const conc = std({ map: tex.concrete, color: 0x8f8d88, roughness: 0.92, envMapIntensity: 0.4 });
  const roof = std({ map: tex.concrete, color: 0xa3a099, roughness: 0.95, envMapIntensity: 0.4 });
  const dark = std({ map: tex.concrete, color: 0x3a3835, roughness: 0.95, envMapIntensity: 0.25 });
  const edgeGeo = new THREE.BoxGeometry(half * 2, 0.16, 0.1);
  mesh(edgeGeo, std({ color: 0x8c8a84, roughness: 0.6 }), 0, -0.085, 0.04);
  mesh(uvMetres(new THREE.PlaneGeometry(half * 2, -bed), 0.3, 'x', 'y'), dark, 0, bed / 2, 0.02).rotation.y = Math.PI;
  mesh(uvMetres(new THREE.PlaneGeometry(half * 2, -bed), 0.3, 'x', 'y'), dark, 0, bed / 2, depth - 0.02);

  /* ---- track ---- */
  const bedMat = std({ map: tex.trackbed, normalMap: tex.trackbedNormal, color: 0x4b4640, roughness: 0.95, envMapIntensity: 0.3 });
  const railMat = std({ color: 0x9b8f84, metalness: 0.95, roughness: 0.3, envMapIntensity: 1.4 });
  for (const z of [HALL.trackZ, HALL.nearTrackZ]) {
    const g = new THREE.PlaneGeometry(half * 2, 3.7); g.rotateX(-Math.PI / 2);
    mesh(uvMetres(g, 0.4), bedMat, 0, bed, z);
    for (const s of [-0.72, 0.72]) mesh(new THREE.BoxGeometry(half * 2, 0.16, 0.07), railMat, 0, bed + 0.12, z + s);
    const ties = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.1, 2.3), dark, 60);
    const mt = new THREE.Matrix4();
    for (let i = 0; i < 60; i++) ties.setMatrixAt(i, mt.makeTranslation(-half + 0.3 + i * 0.6, bed + 0.03, z));
    group.add(ties);
  }

  /* ---- ceiling: slab, beams, pipes, and the tubes ---- */
  const slab = new THREE.PlaneGeometry(half * 2, 15.6); slab.rotateX(Math.PI / 2);
  mesh(uvMetres(slab, 0.22), roof, 0, ceil, 4);
  const beams = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.34, 15.6), conc, 13);
  {
    const mt = new THREE.Matrix4();
    for (let i = 0; i < 13; i++) beams.setMatrixAt(i, mt.makeTranslation(-half + 0.6 + i * 2.8, ceil - 0.16, 4));
    beams.receiveShadow = true;
    group.add(beams);
  }
  const pipe = std({ color: 0x77736b, metalness: 0.5, roughness: 0.5 });
  for (const [z, r, y] of [[-2.7, 0.05, 3.28], [-2.5, 0.035, 3.3], [1.5, 0.075, 3.24], [1.72, 0.04, 3.28], [3.6, 0.055, 3.25], [5.0, 0.04, 3.27]]) {
    const g = new THREE.CylinderGeometry(r, r, half * 2, 8, 1); g.rotateZ(Math.PI / 2);
    mesh(g, pipe, 0, y, z);
  }
  const tubes = []; // two kinds: the steady ones, and the tired one that flickers
  const tubeColor = new THREE.Color(1, 0.968, 0.905);
  const fixture = std({ color: 0xb9b9b4, roughness: 0.45, metalness: 0.2, emissive: 0x4a4740 });
  const tubeGeo = new THREE.CapsuleGeometry(0.026, 1.62, 4, 8); tubeGeo.rotateZ(Math.PI / 2);
  const [steady, tired] = [false, true].map((flickers) => {
    const m = new THREE.MeshBasicMaterial({ color: tubeColor.clone().multiplyScalar(9) });
    tubes.push({ m, flickers });
    return m;
  });
  for (const z of [0.42, 5.4]) {
    for (let i = -8; i <= 8; i++) {
      const m = i === 2 && z < 1 ? tired : steady;
      for (const d of [-0.05, 0.05]) mesh(tubeGeo, m, i * 2.05 + 0.3, 2.985, z + d, { receive: false });
      mesh(new THREE.BoxGeometry(1.94, 0.055, 0.24), fixture, i * 2.05 + 0.3, 3.045, z, { receive: false });
    }
    for (let i = -8; i <= 8; i++) mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 5), pipe, i * 2.05 - 0.6, 3.3, z);
  }
  const rows = [0.42, 5.4].map((z, i) => {
    const l = new THREE.RectAreaLight(tubeColor, i ? 30 : 44, half * 2, 0.2);
    l.position.set(0, 2.95, z);
    l.rotation.x = -Math.PI / 2;
    group.add(l);
    return l;
  });

  /* ---- columns ---- */
  const blob = softShadow();
  const blobMat = new THREE.MeshBasicMaterial({ map: blob, transparent: true, opacity: 0.75, depthWrite: false });
  const contact = (w, d, x, z) => {
    const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
    const m = mesh(g, blobMat, x, 0.004, z, { receive: false });
    m.renderOrder = 1;
  };
  const COLZ = 2.6;
  const colX = [-15.4, -11, -6.7, -2.28, 2.36, 6.8, 11.2, 15.6];
  const clad = new THREE.Group();
  group.add(clad);
  const colMat = std({ normalMap: maps.normal, roughness: 0.2, color: 0xe6e3dc, envMapIntensity: 0.9 });
  colMat.normalScale.set(0.3, 0.3);
  const signTex = { value: columnSign('Liam Vu') };
  const signMat = std({ map: signTex.value, emissiveMap: signTex.value, emissive: 0xffffff, emissiveIntensity: 0.22, roughness: 0.25 });
  const plain = std({ color: 0x0d0d0e, roughness: 0.35 });
  const box = new THREE.BoxGeometry(0.36, ceil, 0.36);
  {
    const p = box.attributes.position, n = box.attributes.normal, uv = box.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) / (TILE.w * TILE.cols) + 0.0625 / 2, p.getY(i) / (TILE.h * TILE.rows));
  }
  for (const x of colX) {
    const c = new THREE.Mesh(box, colMat); c.position.set(x, ceil / 2, COLZ); c.castShadow = c.receiveShadow = true; clad.add(c);
    const plateMat = [plain, plain, plain, plain, signMat, signMat];
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.155, 0.03), plateMat);
    s.position.set(x, 2.02, COLZ + 0.2); clad.add(s);
    contact(1.15, 1.15, x, COLZ);
  }

  /* ---- posters ---- */
  const frameMat = std({ map: tex.steel, roughnessMap: tex.steelRough, metalness: 0.95, roughness: 0.7, color: 0xdededa, envMapIntensity: 2.4 });
  const blank = canvasTexture(4, 4, (x) => { x.fillStyle = '#fff'; x.fillRect(0, 0, 4, 4); }); // so the surface is ready before its picture is
  const posters = [0, 1, 2, 3, 4, 5].map(() => {
    const g = new THREE.Group();
    const art = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), std({ map: blank, emissiveMap: blank, roughness: 0.14, color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.3, envMapIntensity: 0.8 }));
    art.position.z = 0.035;
    const bars = [0, 1, 2, 3].map(() => { const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.07), frameMat); b.position.z = 0.035; g.add(b); return b; });
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blob, transparent: true, opacity: 0.5, depthWrite: false }));
    sh.position.z = 0.012; sh.renderOrder = 1;
    g.add(art, sh);
    g.userData = { art, bars, sh };
    g.position.z = wallZ + 0.01;
    group.add(g);
    return g;
  });
  function hang(poster, texture, x, y, maxW, maxH) {
    const { art, bars, sh } = poster.userData;
    const a = texture.image.width / texture.image.height;
    const h = Math.min(maxH, maxW / a), w = h * a, t = 0.055;
    art.scale.set(w, h, 1);
    art.material.map = art.material.emissiveMap = texture;
    bars[0].scale.set(w + 2 * t, t, 1); bars[0].position.y = h / 2 + t / 2;
    bars[1].scale.set(w + 2 * t, t, 1); bars[1].position.y = -h / 2 - t / 2;
    bars[2].scale.set(t, h, 1); bars[2].position.x = -w / 2 - t / 2;
    bars[3].scale.set(t, h, 1); bars[3].position.x = w / 2 + t / 2;
    sh.scale.set(w * 1.5, h * 1.35, 1); sh.position.y = -0.08;
    poster.position.x = x; poster.position.y = y;
  }

  /* ---- the hanging sign: a real pendulum on two rods ---- */
  const board = canvasTexture(1280, 160, drawPlatformSign('1 min'));
  const boardMat = std({ map: board, emissiveMap: board, emissive: 0xffffff, emissiveIntensity: 0.95, roughness: 0.22 });
  const sign = new THREE.Group();
  const signBox = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.2875, 0.1), [plain, plain, plain, plain, boardMat, boardMat]);
  signBox.position.y = -0.62; signBox.castShadow = true;
  sign.add(signBox);
  for (const x of [-0.8, 0.8]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1.1, 6), pipe); r.position.set(x, 0.05, 0); sign.add(r); }
  sign.position.set(0, ceil - 0.05, 1.15);
  group.add(sign);

  weld(group, [front, back, floor, sign, ...posters]);

  /* ---- skins: one station, many liveries ---- */
  const names = new Map(), signs = new Map(), arts = new Map();
  const nameOf = (s) => { if (!names.has(s.id)) names.set(s.id, nameMask(s.name)); return names.get(s.id); };
  const signOf = (s) => { if (!signs.has(s.id)) signs.set(s.id, columnSign(s.name)); return signs.get(s.id); };
  const artOf = (src) => { if (!arts.has(src)) arts.set(src, image(src).catch(() => null)); return arts.get(src); };
  let skin = null, portrait = false, span = 4;

  function layout() {
    if (!skin) return;
    const n = nameOf(skin);
    const maxW = portrait ? Math.min(5.2, span * 0.78) : 5.9, maxCap = portrait ? 0.95 : 1.32;
    const cap = Math.min(maxCap, maxW / n.aspect), w = cap * n.aspect;
    const y = portrait ? 2.44 : 1.5;
    wallMat.userData.u.uRect.value.set(-w / 2, y - cap / 2, w, cap);
    const set = [...postersFor(skin.id)];
    const spots = portrait
      ? [[-span * 0.215, 1.02], [span * 0.215, 1.02], [-4.6, 1.3], [4.6, 1.3], [-7, 1.3], [7, 1.3]]
      : [[-4.02, 1.42], [4.06, 1.42], [-8.4, 1.42], [8.4, 1.42], [-11.4, 1.42], [11.4, 1.42]];
    spots.forEach(([px, py], i) => {
      const p = posters[i], want = `${skin.id}${i}${portrait}${span.toFixed(2)}`;
      p.userData.want = want;
      p.visible = p.userData.has === want;
      artOf(set[i % set.length]).then((t) => {
        if (!t || p.userData.want !== want) return;
        const small = portrait && i < 2;
        hang(p, t, px, py, small ? span * 0.38 : 1.5, small ? 1.62 : 1.95);
        p.userData.has = want;
        p.visible = true;
        group.userData.changed?.();
      });
    });
  }

  return {
    group, floor, floorMat, wallMat, tubes, rows, sign,
    setSkin(s) {
      skin = s;
      const u = wallMat.userData.u;
      u.uWall.value = srgb(s.wall); u.uTrim.value = srgb(s.trim); u.uInk.value = srgb(s.ink);
      u.uName.value = nameOf(s);
      colMat.color = srgb(s.wall);
      signMat.map = signMat.emissiveMap = signOf(s);
      layout();
    },
    /** width: how many metres of wall this screen can see */
    setPortrait(p, width) { if (p !== portrait || (p && Math.abs(width - span) > 0.02)) { portrait = p; span = width; layout(); } sign.visible = !p; },
    /** top: the highest point of the sign's plane the nav bar leaves in view. Longer rods on short, wide windows */
    hangSign(top) {
      const rest = ceil - 0.05, drop = Math.max(0, rest + signBox.position.y + 0.2 - top);
      sign.position.y = rest - drop;
      if (drop > 0.5) sign.visible = false;
    },
    signZ: 1.15,
    setBoard(t) { board.redraw(drawPlatformSign(t)); },
    /** every texture a livery needs, so it can be sent to the graphics card ahead of time */
    async textures(s) { return [nameOf(s), signOf(s), ...(await Promise.all(postersFor(s.id).map(artOf)))].filter(Boolean); },
    ready(s) { return Promise.all(postersFor(s.id).slice(0, 2).map(artOf)); },
    tubeColor,
  };
}

/** The running tunnel between stations: board-marked concrete, cables, and a lamp every few metres. */
export function makeTunnel(tex) {
  const g = new THREE.Group();
  const LEN = 30;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const wall = new THREE.PlaneGeometry(LEN, 4.8);
  const uv = wall.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * LEN * 0.28, uv.getY(i) * 1.34);
  const w = new THREE.Mesh(wall, std({ map: tex.concrete, color: 0x6e6a62, roughness: 0.9, envMapIntensity: 0.15 }));
  w.position.set(0, 1.1, 5.9);
  g.add(w);
  const cable = std({ color: 0x151515, roughness: 0.6 });
  for (const [y, r] of [[0.55, 0.035], [0.7, 0.05], [0.86, 0.03], [2.25, 0.045]]) {
    const c = new THREE.CylinderGeometry(r, r, LEN, 6, 1); c.rotateZ(Math.PI / 2);
    const m = new THREE.Mesh(c, cable); m.position.set(0, y, 6.02); g.add(m);
  }
  const n = Math.floor(LEN / 5);
  const lamp = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.12, 0.08), new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 11.5, 7.5) }), n);
  const rib = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 4.8, 0.16), std({ map: tex.concrete, color: 0x4c4943, roughness: 0.95 }), n);
  const mt = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const x = -LEN / 2 + 2.5 + i * 5;
    lamp.setMatrixAt(i, mt.makeTranslation(x, 1.75, 6.02));
    rib.setMatrixAt(i, mt.makeTranslation(x + 2.5, 1.1, 5.96));
  }
  g.add(lamp, rib);
  g.userData = { LEN, lampAt: (i) => -LEN / 2 + 2.5 + i * 5, n };
  return g;
}
