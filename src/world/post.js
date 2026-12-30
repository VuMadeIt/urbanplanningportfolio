import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

/**
 * The camera: HDR scene, shutter blur on whatever is really moving, bloom, film response.
 * The blur is physical. Each pixel is put back in the world from its depth, moved as far as the
 * train (or the world outside the train window) travels while the shutter is open, and averaged.
 */
export class Camera35 {
  constructor(renderer, { samples = 4, taps = 14 } = {}) {
    this.renderer = renderer;
    this.scene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.blurred = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.2, 0.55, 1.25);
    this.blur = new FullScreenQuad(new THREE.ShaderMaterial({
      vertexShader: VERT,
      uniforms: {
        tColor: { value: null }, tDepth: { value: null }, uInv: { value: new THREE.Matrix4() }, uVP: { value: new THREE.Matrix4() },
        uEye: { value: new THREE.Vector3() }, uShift: { value: 0 }, uRide: { value: 0 }, uTrain: { value: new THREE.Vector2() }, uBox: { value: new THREE.Vector4(-3.36, -0.1, -1.02, 2.9) }, uSeed: { value: 0 },
      },
      fragmentShader: `
        #define TAPS ${taps}
        varying vec2 vUv; uniform sampler2D tColor, tDepth; uniform mat4 uInv, uVP; uniform vec3 uEye;
        uniform float uShift, uRide, uSeed; uniform vec2 uTrain; uniform vec4 uBox; // where the vehicle runs: z from, to; y from, to
        vec3 worldAt(vec2 uv, float d) { vec4 p = uInv * vec4(uv * 2. - 1., d * 2. - 1., 1.); return p.xyz / p.w; }
        // what moves: the train on the far track, or everything beyond the doors of the car you are in
        float moving(vec3 p) {
          if (uRide > 1.5) return step(1.5, distance(p, uEye));   // riding a bike: all but the handlebars
          if (uRide > .5) return step(p.z, 7.12);
          return step(uBox.x, p.z) * step(p.z, uBox.y) * step(uBox.z, p.y) * step(p.y, uBox.w) * step(uTrain.x, p.x) * step(p.x, uTrain.y);
        }
        vec2 toScreen(vec3 p) { vec4 c = uVP * vec4(p, 1.); return c.xy / c.w * .5 + .5; }
        void main() {
          vec4 own = texture2D(tColor, vUv);
          if (abs(uShift) < .002) { gl_FragColor = own; return; }
          vec3 p = worldAt(vUv, texture2D(tDepth, vUv).x);
          float m = moving(p);
          if (uRide > .5) { if (m < .5) { gl_FragColor = own; return; } }
          else if (m < .5) {
            if (p.z > uBox.y) { gl_FragColor = own; return; }      // in front of the train: sharp
            vec3 dir = p - uEye;                                  // behind it: does the train sweep through here?
            p = uEye + dir * ((uBox.y - .1 - uEye.z) / dir.z);
          }
          vec2 s = toScreen(p + vec3(uShift, 0., 0.)) - vUv;
          s *= min(1., .22 / max(length(s), 1e-5));
          float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uSeed, vec2(.06711056, .00583715))));
          vec3 sum = vec3(0.); float n = 0.;
          for (int i = 0; i < TAPS; i++) {
            vec2 q = vUv + s * ((float(i) + j) / float(TAPS) - .5);
            if (q.x < 0. || q.x > 1.) continue;
            float k = moving(worldAt(q, texture2D(tDepth, q).x));
            sum += min(texture2D(tColor, q).rgb, vec3(14.)) * k; n += k;
          }
          float cover = n / float(TAPS);
          vec3 c = n > 0. ? sum / n : own.rgb;
          gl_FragColor = vec4(m > .5 ? c : mix(own.rgb, c, cover), 1.);
        }`,
      depthTest: false, depthWrite: false,
    }));
    this.film = new FullScreenQuad(new THREE.ShaderMaterial({
      vertexShader: VERT,
      uniforms: { tColor: { value: null }, uExposure: { value: 1 }, uFlash: { value: 0 }, uTime: { value: 0 }, uFringe: { value: 0.0016 }, uAspect: { value: 1.6 }, uDark: { value: 0 } },
      fragmentShader: `
        varying vec2 vUv; uniform sampler2D tColor; uniform float uExposure, uFlash, uTime, uFringe, uAspect, uDark;
        vec3 film(vec3 x) { // ACES fit (Stephen Hill)
          x = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777) * x;
          x = (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .4329510) + .238081);
          return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * x, 0., 1.);
        }
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 7.1) * 43758.5453); }
        void main() {
          vec2 c = (vUv - .5) * vec2(uAspect, 1.);
          float r2 = dot(c, c);
          vec2 off = (vUv - .5) * r2 * uFringe * 2.;
          vec3 col = vec3(texture2D(tColor, vUv + off).r, texture2D(tColor, vUv).g, texture2D(tColor, vUv - off).b);
          col = col * uExposure + vec3(1., .93, .8) * uFlash;
          col = film(col);
          col *= 1. - smoothstep(.25, 1.5, r2) * .55;
          col = pow(col, vec3(1. / 2.2));
          col += (hash(gl_FragCoord.xy) - .5) * .022;
          gl_FragColor = vec4(col * (1. - uDark), 1.);
        }`,
      depthTest: false, depthWrite: false,
    }));
  }

  setSize(w, h) {
    this.scene.setSize(w, h);
    this.blurred.setSize(w, h);
    this.bloom.setSize(w, h);
    this.film.material.uniforms.uAspect.value = w / h;
  }

  shoot(scene, camera, { shift = 0, ride = 0, train = [0, 0], box = [-3.36, -0.1, -1.02, 2.9], time = 0 }) {
    const r = this.renderer;
    r.setRenderTarget(this.scene);
    r.render(scene, camera);
    const u = this.blur.material.uniforms;
    u.tColor.value = this.scene.texture; u.tDepth.value = this.scene.depthTexture;
    u.uVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    u.uInv.value.copy(u.uVP.value).invert();
    u.uEye.value.setFromMatrixPosition(camera.matrixWorld);
    u.uShift.value = shift; u.uRide.value = +ride; u.uBox.value.set(...box); u.uTrain.value.set(...train); u.uSeed.value = (time * 60) % 61;
    r.setRenderTarget(this.blurred);
    this.blur.render(r);
    const out = this.blurred;
    this.bloom.render(r, null, out, 0, false);
    this.film.material.uniforms.tColor.value = out.texture;
    this.film.material.uniforms.uTime.value = time % 10;
    r.setRenderTarget(null);
    this.film.render(r);
  }

  dispose() { this.scene.dispose(); this.blurred.dispose(); this.bloom.dispose(); this.blur.dispose(); this.film.dispose(); }
}
