import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

/**
 * Riders. Scanned people from Microsoft Rocketbox (MIT), each with a few seconds of recorded movement,
 * made with scripts/people. They face +z, feet on y = 0; seated ones have their hips at the origin.
 */
const files = new Map();
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const load = (name) => {
  if (!files.has(name)) files.set(name, loader.loadAsync(`/world/people/${name}.glb`).then((g) => {
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.frustumCulled = false; // the bones move it, its box does not follow
      const m = o.material;
      m.envMapIntensity = 0.55;
      m.metalness = 0;
      if (m.transparent || m.alphaTest) { m.transparent = false; m.alphaTest = 0.45; m.depthWrite = true; m.side = THREE.DoubleSide; m.roughness = 1; m.envMapIntensity = 0.12; }
    });
    return g;
  }));
  return files.get(name);
};

/** One person, standing or sitting where you put them. Resolves to null if the file cannot be had. */
export async function person(name, { x = 0, y = 0, z = 0, turn = 0, at = 0 } = {}) {
  const g = await load(name).catch(() => null);
  if (!g) return null;
  const who = clone(g.scene);
  who.position.set(x, y, z);
  who.rotation.y = turn;
  const mixer = new THREE.AnimationMixer(who);
  // there and back again: the loop has no seam
  mixer.clipAction(g.animations[0]).setLoop(THREE.LoopPingPong, Infinity).play();
  mixer.setTime(at);
  return { who, move: (dt) => mixer.update(dt) };
}
