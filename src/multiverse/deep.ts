import * as THREE from "three";
import { NOISE, NOISE_UNIFORMS } from "./noise";
import { ON_SPHERE, type createBaker } from "./planets";

/** The pole of the galaxy's band, which lies aslant across the whole sky, and the way to its bright middle. */
export const POLE = new THREE.Vector3(0.52, 0.8, 0.3).normalize();
const HEART = new THREE.Vector3(0.35, -0.1, -1).projectOnPlane(POLE).normalize();
const vec = (v: THREE.Vector3) => `vec3(${v.toArray().map((n) => n.toFixed(4)).join(", ")})`;

/** Kept as square roots, so that the darkest parts have steps enough. */
const GALAXY = `
  varying vec2 at;
  ${NOISE} ${ON_SPHERE}
  void main() {
    vec3 d = onSphere(at);
    vec3 p = d * 3.0;
    vec3 bend = vec3(fbm(p), fbm(p + 4.1), fbm(p + 8.3)) - 0.5;
    float off = dot(d, ${vec(POLE)}) + bend.x * 0.1;
    float middle = pow(max(0.0, dot(d, ${vec(HEART)})), 5.0);
    float wide = 0.1 + 0.09 * middle;
    float band = exp(-off * off / (wide * wide));
    float glow = exp(-off * off / (wide * wide * 5.0));
    float mottle = fbm(d * 9.0 + bend * 3.0);
    // Dark lanes run along the middle and branch out of it.
    float lanes = ridge(d * vec3(4.2, 4.2, 4.2) + bend * 4.5 + 3.0) * 0.7 + fbm(d * 11.0 + bend * 5.0) * 0.55;
    float dust = smoothstep(0.42, 0.74, lanes) * exp(-pow((off + 0.02) / (wide * 0.75), 2.0));
    vec3 c = mix(vec3(0.1, 0.17, 0.5), vec3(0.95, 0.6, 0.36), clamp(middle * 0.95 * band + band * 0.12, 0.0, 1.0)) * band * (0.2 + 1.5 * mottle * mottle) * (0.32 + 0.9 * middle);
    c += vec3(0.05, 0.09, 0.26) * glow * (0.2 + mottle * 0.5);
    // Knots where stars are born.
    c += vec3(0.75, 0.16, 0.42) * smoothstep(0.6, 0.86, fbm(d * 15.0 + 20.0)) * band * 0.6;
    c *= mix(vec3(1.0), vec3(0.07, 0.035, 0.025), dust);
    gl_FragColor = vec4(sqrt(clamp(c, 0.0, 1.0)), 1.0);
  }`;

/** Two nebulae side by side: an eye of glowing gas, and a pair of torn wings. */
const NEBULAE = `
  varying vec2 at;
  ${NOISE}
  vec3 eye(vec2 q) {
    q = mat2(0.86, 0.5, -0.5, 0.86) * q * vec2(1.0, 1.24);
    float r = length(q);
    vec2 way = q / max(r, 0.001);
    r += (fbm(vec3(way * 1.6, r * 1.2)) - 0.5) * 0.16;
    float threads = ridge(vec3(way * 11.0, r * 5.0)) * 0.6 + ridge(vec3(q * 9.0, 4.0)) * 0.4;
    float grain = fbm(vec3(q * 13.0, 2.0));
    float rim = exp(-pow((r - 0.5) / 0.085, 2.0));
    float within = smoothstep(0.52, 0.36, r) * smoothstep(0.1, 0.42, r);
    float beyond = smoothstep(0.46, 0.56, r) * exp(-(r - 0.5) * 5.5);
    vec3 c = vec3(1.0, 0.46, 0.13) * rim * (0.25 + threads * 1.3) * (0.4 + grain);
    c += vec3(0.1, 0.42, 0.62) * within * (0.15 + threads * 0.8) * (0.4 + grain);
    c += vec3(0.72, 0.13, 0.05) * beyond * pow(threads, 1.7) * 1.4;
    c += vec3(0.02, 0.08, 0.16) * smoothstep(0.4, 0.0, r);
    return c;
  }
  vec3 wings(vec2 q) {
    q = mat2(0.94, -0.34, 0.34, 0.94) * q;
    vec3 seed = vec3(q * 2.2, q.y > 0.0 ? 3.0 : 9.0);
    vec2 bend = vec2(fbm(seed), fbm(seed + 5.0)) - 0.5;
    float far = abs(q.y) + bend.y * 0.2;
    float wide = 0.035 + 0.62 * pow(max(far, 0.0), 0.8);
    float across = (q.x + bend.x * 0.34 * smoothstep(0.0, 0.5, far)) / wide;
    float reach = smoothstep(0.98, 0.35, far + (fbm(seed * 2.0 + 7.0) - 0.5) * 0.7);
    float edge = exp(-pow((abs(across) - 0.78) / 0.2, 2.0));
    float inner = smoothstep(1.0, 0.55, abs(across));
    float folds = ridge(vec3(across * 2.4, far * 3.2, seed.z) + bend.xyx * 2.0);
    float grain = fbm(vec3(q * 9.0, seed.z));
    vec3 hue = mix(vec3(0.72, 0.42, 0.95), vec3(0.95, 0.16, 0.45), smoothstep(0.04, 0.36, far));
    hue = mix(hue, vec3(1.0, 0.36, 0.08), smoothstep(0.3, 0.72, far + (grain - 0.5) * 0.5));
    vec3 c = hue * reach * (edge * (0.3 + folds) + inner * pow(folds, 2.2) * 1.5 + inner * 0.07) * (0.35 + grain * 1.2);
    c += vec3(0.8, 0.66, 1.0) * exp(-dot(q, q) * 70.0) * 0.8;
    return c;
  }
  void main() {
    vec2 q = vec2(fract(at.x * 2.0), at.y) * 2.0 - 1.0;
    vec3 c = at.x < 0.5 ? eye(q) : wings(q);
    c *= smoothstep(1.0, 0.72, length(q));
    gl_FragColor = vec4(sqrt(clamp(c, 0.0, 1.0)), 1.0);
  }`;

const CARD = `varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** A dead star that swallows light, with the ring of fire that still falls into it. */
const HOLE = `
  varying vec2 at; uniform float time; uniform float show;
  ${NOISE}
  void main() {
    vec2 q = mat2(0.93, 0.36, -0.36, 0.93) * at;
    float r = length(q);
    if (r > 1.0) discard;
    float swirl = noise(vec3(q.x * 5.0 - time * 0.05, q.y * 34.0, time * 0.04));
    // The disc from the side. Its far half is bent up and over the dark by gravity.
    float flat_ = length(q * vec2(1.0, 11.0));
    float disc = smoothstep(0.24, 0.34, flat_) * pow(max(0.0, 1.0 - flat_), 1.5) * (0.6 + swirl * 0.8);
    float bow = smoothstep(0.205, 0.235, r) * exp(-(r - 0.23) * (q.y > 0.0 ? 13.0 : 24.0)) * (0.65 + 0.5 * noise(vec3(r * 40.0, atan(q.y, q.x) * 1.5, time * 0.05)));
    float thin = exp(-pow((r - 0.214) / 0.006, 2.0));
    float hide = q.y > 0.012 ? smoothstep(0.2, 0.212, r) : 1.0;
    // The side that turns towards the viewer is brighter.
    float turn = 1.0 + 0.45 * smoothstep(0.6, -0.6, q.x);
    float heat = disc * 1.7 * hide + bow * 0.85 + thin * 0.7;
    vec3 c = mix(vec3(0.75, 0.1, 0.015), vec3(1.0, 0.55, 0.14), smoothstep(0.05, 0.5, heat));
    c = mix(c, vec3(1.0, 0.9, 0.66), smoothstep(0.55, 1.5, heat)) * heat * turn;
    c += vec3(0.5, 0.12, 0.03) * exp(-r * 5.0) * 0.14 * smoothstep(1.0, 0.5, r) * step(0.2, r);
    float dark = smoothstep(0.215, 0.2, r);
    gl_FragColor = vec4(c * show, dark * show);
  }`;

/** What lies unthinkably far behind the tree: a galaxy seen from inside, two nebulae and a black hole. Painted once, so it costs next to nothing. */
export function createDeep(baker: ReturnType<typeof createBaker>, small: boolean) {
  const galaxy = baker.bake(small ? 2048 : 3072, GALAXY, NOISE_UNIFORMS);
  const nebulae = baker.bake(small ? 1024 : 2048, NEBULAE, NOISE_UNIFORMS);
  const group = new THREE.Group();
  const uniforms = { ...NOISE_UNIFORMS, time: { value: 0 }, show: { value: 0 }, map: { value: nebulae.texture } };
  const quad = new THREE.PlaneGeometry(2, 2);
  /** At `right` and `up` degrees from the way one first looks at the tree, `size` degrees across. */
  const hang = (right: number, up: number, size: number, material: THREE.Material) => {
    const [a, b] = [(right * Math.PI) / 180, (up * Math.PI) / 180];
    const card = new THREE.Mesh(quad, material);
    card.position.set(Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b)).multiplyScalar(800);
    card.lookAt(0, 0, 0);
    card.scale.setScalar(Math.tan((size * Math.PI) / 360) * 800);
    card.renderOrder = -1.5;
    group.add(card);
  };
  const cloud = (side: number, strength: number) =>
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: CARD,
      fragmentShader: `varying vec2 at; uniform sampler2D map; uniform float show;
        void main() { vec3 c = texture2D(map, vec2((clamp(at.x, -0.995, 0.995) * 0.5 + 0.5 + ${side.toFixed(1)}) * 0.5, at.y * 0.5 + 0.5)).rgb; gl_FragColor = vec4(c * c * ${strength.toFixed(2)} * show, 1.0); }`,
    });
  const hole = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: CARD,
    fragmentShader: HOLE,
  });
  const [eye, wings] = [cloud(0, 0.3), cloud(1, 0.34)];
  hang(29, 4, 17, hole);
  hang(-31, -4, 15, eye);
  hang(-72, 0, 32, wings);
  // For whoever turns all the way round.
  hang(106, 6, 26, wings);
  hang(158, -3, 20, eye);
  hang(-160, 9, 12, hole);
  return {
    group,
    galaxy: galaxy.texture,
    update(time: number, show: number) {
      uniforms.time.value = time;
      uniforms.show.value = show;
      group.visible = show > 0.01;
    },
    dispose() {
      galaxy.dispose();
      nebulae.dispose();
      quad.dispose();
      for (const m of [hole, eye, wings]) m.dispose();
    },
  };
}
