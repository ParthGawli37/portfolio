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

/** Eight nebulae on one sheet, four across and two up. Each is painted in a square from -1 to 1. */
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
  /** How thickly new stars stand here. They are drawn live, so only their number is painted. */
  float crowd = 0.0;
  /** Cold blue gas on one side, burning gas on the other, and white heat where they meet. */
  vec3 clash(vec2 q) {
    vec3 p = vec3(q * 1.7, 21.0);
    vec2 bend = vec2(fbm(p), fbm(p + 5.0)) - 0.5;
    vec2 w = q + bend * 0.75;
    float body = fbm(vec3(w * 2.6, 23.0));
    float folds = ridge(vec3(w * 2.9 + bend, 27.0));
    float fine = ridge(vec3(w * 7.0, 29.0));
    float side = smoothstep(-0.32, 0.3, w.x + w.y * 0.45);
    float core = exp(-dot(w - vec2(0.02, 0.05), w - vec2(0.02, 0.05)) * 9.0);
    float mass = smoothstep(0.95, 0.15, length(q * vec2(0.92, 1.15)) + (body - 0.5) * 0.9);
    vec3 ice = mix(vec3(0.03, 0.12, 0.5), vec3(0.3, 0.72, 1.0), smoothstep(0.35, 0.8, folds));
    vec3 fire = mix(vec3(0.6, 0.06, 0.02), vec3(1.0, 0.58, 0.2), smoothstep(0.35, 0.78, folds));
    vec3 c = mix(ice, fire, side) * mass * pow(folds, 1.6) * (0.5 + fine * 1.3) * (0.5 + body) * 1.7;
    c *= 1.0 - 0.85 * smoothstep(0.52, 0.72, fbm(vec3(w * 4.2, 33.0))) * (1.0 - core);
    c += vec3(1.0, 0.88, 0.78) * core * (0.35 + fine * 0.9);
    crowd = mass * 0.7;
    return c;
  }
  /** Towers of dark dust, their edges lit by the stars above them. */
  vec3 pillars(vec2 q) {
    vec3 p = vec3(q * vec2(1.6, 1.1), 41.0);
    vec2 bend = vec2(fbm(p), fbm(p + 5.0)) - 0.5;
    vec2 w = q + bend * vec2(0.42, 0.5);
    float haze = fbm(vec3(w * 1.9, 45.0));
    vec3 c = mix(vec3(0.04, 0.2, 0.5), vec3(0.1, 0.5, 0.62), smoothstep(-0.5, 0.8, q.y)) * smoothstep(0.3, 0.75, haze) * 0.62;
    float lump = fbm(vec3(w * vec2(6.0, 4.0), 47.0)) - 0.5;
    float grain = ridge(vec3(w * vec2(9.0, 4.0), 49.0));
    for (int i = 0; i < 3; i++) {
      float n = float(i);
      float foot = n == 0.0 ? 0.42 : n == 1.0 ? -0.02 : -0.46;
      float top = n == 0.0 ? -0.3 : n == 1.0 ? 0.08 : 0.5;
      float lean = foot + (w.y + 0.6) * 0.3;
      // Broad at the foot, where they grow together.
      float wide = 0.17 + 0.34 * pow(smoothstep(0.45, -1.0, w.y), 2.0) - n * 0.012;
      // How far inside the tower: above 0 is within it.
      float in_ = min((wide - abs(w.x - lean)) / wide, (top - w.y) * 3.2) + lump * 1.5;
      float body = smoothstep(-0.05, 0.25, in_);
      float rim = exp(-pow((in_ - 0.12) / 0.2, 2.0));
      vec3 dust = mix(vec3(0.34, 0.07, 0.3), vec3(0.55, 0.2, 0.12), grain) * (0.12 + grain * 0.5);
      c = mix(c, dust, body * 0.92);
      c += mix(vec3(1.0, 0.35, 0.5), vec3(1.0, 0.82, 0.4), smoothstep(-0.5, top, w.y)) * rim * (0.2 + 0.8 * smoothstep(-0.7, top, w.y)) * (0.35 + grain * 0.7);
    }
    c *= smoothstep(1.0, 0.55, length(q * vec2(0.95, 0.9)) + (haze - 0.5) * 0.6);
    crowd = smoothstep(-0.5, 0.7, q.y) * 0.7;
    return c;
  }
  /** A crimson crescent, blown open by one bright blue star. */
  vec3 crescent(vec2 q) {
    vec2 heart = vec2(0.16, 0.04);
    vec2 v = q - heart;
    vec3 p = vec3(q * 2.0, 61.0);
    vec2 bend = vec2(fbm(p), fbm(p + 5.0)) - 0.5;
    v += bend * 0.42;
    float r = length(v);
    float round_ = dot(v / max(r, 0.001), normalize(vec2(-1.0, -0.34))) * 0.5 + 0.5;
    float folds = ridge(vec3(v * 3.6, 63.0) + bend.xyx * 1.5);
    float grain = ridge(vec3(v * 9.0, 67.0));
    float shell = exp(-pow((r - 0.52) / (0.05 + 0.13 * round_), 2.0)) * smoothstep(0.12, 0.75, round_);
    float veil = smoothstep(0.62, 0.2, r) * pow(folds, 2.0);
    vec3 c = mix(vec3(0.62, 0.02, 0.06), vec3(1.0, 0.36, 0.2), smoothstep(0.35, 0.8, folds)) * shell * (0.3 + folds * 1.2) * (0.45 + grain);
    c += vec3(0.42, 0.56, 0.78) * veil * (0.3 + grain) * 0.75;
    c += vec3(0.4, 0.03, 0.1) * smoothstep(0.5, 0.62, r) * exp(-(r - 0.5) * 5.0) * folds * round_ * 1.2;
    c *= 1.0 - 0.8 * smoothstep(0.54, 0.7, fbm(vec3(v * 5.0, 69.0)));
    crowd = 0.6 * smoothstep(0.8, 0.2, r);
    return c;
  }
  /** Violet and rose clouds with cold light shining out of the hollows. */
  vec3 garden(vec2 q) {
    vec3 p = vec3(q * 1.5, 81.0);
    vec2 bend = vec2(fbm(p), fbm(p + 5.0)) - 0.5;
    vec2 w = q + bend * 0.9;
    float body = fbm(vec3(w * 2.2, 83.0));
    float folds = ridge(vec3(w * 2.4, 85.0));
    float fine = ridge(vec3(w * 8.0, 87.0));
    float mass = smoothstep(0.98, 0.2, length(q * vec2(0.9, 1.25)) + (body - 0.5) * 1.1);
    vec3 hue = mix(vec3(0.28, 0.1, 0.75), vec3(0.9, 0.2, 0.62), smoothstep(0.38, 0.62, fbm(vec3(w * 1.4, 89.0))));
    vec3 c = hue * mass * (0.14 + pow(folds, 1.8) * 1.25) * (0.35 + fine);
    float hollow = smoothstep(0.55, 0.74, fbm(vec3(w * 2.0, 93.0))) * mass;
    c = mix(c, vec3(0.36, 0.74, 1.0) * (0.5 + fine * 1.2), hollow * 0.9);
    c *= 1.0 - 0.88 * smoothstep(0.55, 0.72, ridge(vec3(w * 1.7, 95.0))) * (1.0 - hollow);
    crowd = mass * 0.75;
    return c;
  }
  /** A golden hollow torn open by the cluster of stars within it. */
  vec3 hollow(vec2 q) {
    vec3 p = vec3(q * 1.9, 101.0);
    vec2 bend = vec2(fbm(p), fbm(p + 5.0)) - 0.5;
    vec2 v = q * vec2(1.0, 1.12) + bend * 0.62;
    float r = length(v);
    vec2 way = v / max(r, 0.001);
    float comb = ridge(vec3(way * 2.6, r * 1.6 + 103.0));
    float grain = ridge(vec3(v * 8.0, 107.0));
    float wall = smoothstep(0.24, 0.46, r + (comb - 0.5) * 0.34) * smoothstep(1.0, 0.5, length(q) + bend.x * 0.5);
    float lit = exp(-max(r - 0.3, 0.0) * 4.6);
    vec3 c = mix(vec3(0.34, 0.12, 0.04), vec3(1.0, 0.68, 0.3), lit) * wall * (0.1 + pow(comb, 1.7) * 1.3) * (0.35 + grain) * (0.3 + lit);
    c += vec3(0.2, 0.42, 0.8) * exp(-r * r * 9.0) * (0.3 + grain * 0.5);
    c += vec3(0.85, 0.93, 1.0) * exp(-dot(q, q) * 110.0) * 0.7;
    crowd = exp(-dot(q, q) * 7.0);
    return c;
  }
  /** A tall plume, with embers in it. */
  vec3 plume(vec2 q) {
    q = mat2(0.97, 0.24, -0.24, 0.97) * q;
    vec3 p = vec3(q * vec2(2.2, 1.3), 121.0);
    vec2 bend = vec2(fbm(p), fbm(p + 5.0)) - 0.5;
    vec2 w = q + bend * vec2(0.6, 0.35);
    float wide = 0.13 + 0.26 * smoothstep(-0.8, 0.75, w.y);
    float across = w.x / wide;
    float body = exp(-across * across * 1.3) * smoothstep(-0.98, -0.6, w.y) * smoothstep(0.96, 0.45, w.y);
    float folds = ridge(vec3(w * vec2(3.4, 1.9), 123.0) + bend.yxy);
    float grain = ridge(vec3(w * 8.0, 127.0));
    vec3 hue = mix(vec3(0.72, 0.08, 0.2), vec3(0.4, 0.16, 0.78), smoothstep(-0.5, 0.6, w.y + (folds - 0.5) * 0.8));
    vec3 c = hue * body * (0.1 + pow(folds, 1.7) * 1.5) * (0.4 + grain);
    float ember = smoothstep(0.56, 0.78, fbm(vec3(w * 3.6, 131.0))) * body;
    c += vec3(1.0, 0.44, 0.1) * ember * (0.4 + grain) * 1.3;
    c *= 1.0 - 0.8 * smoothstep(0.55, 0.72, fbm(vec3(w * 4.5, 137.0)));
    crowd = body * 0.7;
    return c;
  }
  void main() {
    vec2 sheet = at * vec2(4.0, 2.0);
    vec2 q = fract(sheet) * 2.0 - 1.0;
    float n = floor(sheet.x) + floor(sheet.y) * 4.0;
    vec3 c = n < 0.5 ? eye(q) : n < 1.5 ? wings(q) : n < 2.5 ? clash(q) : n < 3.5 ? pillars(q) : n < 4.5 ? crescent(q) : n < 5.5 ? garden(q) : n < 6.5 ? hollow(q) : plume(q);
    // Frayed, so that nobody sees the edge of a disc.
    float edge = smoothstep(0.97, 0.52, length(q) + (fbm(vec3(q * 2.4, 151.0 + n)) - 0.5) * 0.7) * smoothstep(0.99, 0.9, length(q));
    gl_FragColor = vec4(sqrt(clamp(c * edge, 0.0, 1.0)), crowd * edge);
  }`;

const CARD = `varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** One nebula, alive: the gas creeps, light wanders through it, new stars twinkle and the star at its heart throws rays. */
const CLOUD = `
  varying vec2 at; uniform sampler2D map; uniform float time; uniform float show;
  uniform vec2 cell; uniform float strength; uniform vec3 heart; uniform vec3 hue;
  ${NOISE}
  vec4 sheet(vec2 q) { return texture2D(map, (cell + clamp(q, -0.99, 0.99) * 0.5 + 0.5) / vec2(4.0, 2.0)); }
  /** Each star keeps its own time, and now and then flares up. */
  float stars(float fine, float some) {
    vec2 g = at * fine;
    vec4 pick = textureLod(grains, (vec3(floor(g), fine) + 0.5) / 32.0, 0.0);
    vec2 d = fract(g) - 0.3 - pick.xy * 0.4;
    float size = pow(pick.z, 5.0);
    float beat = 0.55 + 0.45 * sin(time * (0.7 + pick.w * 2.2) + pick.x * 40.0);
    return step(1.0 - some, pick.w) * exp(-dot(d, d) * mix(420.0, 120.0, size)) * (0.25 + size) * beat;
  }
  void main() {
    if (dot(at, at) > 1.0) discard;
    // The painting is pulled along two paths in turn. Whichever has to start over is unseen while it does.
    vec2 pull = (vec2(noise(vec3(at * 2.3, 1.0 + time * 0.015)), noise(vec3(at * 2.3, 9.0 + time * 0.015))) - 0.5) * 0.24;
    float a = fract(time * 0.045), b = fract(a + 0.5);
    vec4 gas = mix(sheet(at + pull * (a - 0.5)), sheet(at + pull * (b - 0.5)), abs(a * 2.0 - 1.0));
    vec3 c = gas.rgb * gas.rgb;
    float light = noise(vec3(at * 1.9 - time * 0.03, time * 0.11 + cell.x * 3.0));
    float bright = dot(c, vec3(0.4));
    c *= 0.5 + light * 1.05 + bright * 0.7 * sin(time * 0.5 + light * 9.0);
    c *= strength;
    c += mix(hue, vec3(1.0), 0.5) * (stars(15.0, gas.a * 0.4) + stars(27.0, gas.a * 0.55) * 0.7) * 0.75;
    vec2 v = (at - heart.xy) / max(heart.z, 0.001);
    float d = length(v);
    float breath = 0.86 + 0.14 * sin(time * 0.9 + cell.x * 2.0 + cell.y);
    // Aslant and faint: the upright crosses are the projects on the tree.
    v = vec2(v.x + v.y, v.x - v.y) * 0.7071;
    float rays = exp(-abs(v.x) * 9.0) * exp(-abs(v.y) * 0.75) + exp(-abs(v.y) * 9.0) * exp(-abs(v.x) * 0.75);
    c += step(0.001, heart.z) * breath * (mix(hue, vec3(1.0), smoothstep(0.6, 0.1, d)) * exp(-d * d * 7.0) + hue * (rays * 0.3 + exp(-d * 1.1) * 0.2) * smoothstep(7.0, 2.0, d));
    gl_FragColor = vec4(c * show * smoothstep(1.0, 0.93, length(at)), 1.0);
  }`;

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

/** What lies unthinkably far behind the tree: a galaxy seen from inside, many nebulae and two black holes. Painted once; only light and drift are worked out live. */
export function createDeep(baker: ReturnType<typeof createBaker>, small: boolean) {
  const galaxy = baker.bake(small ? 2048 : 3072, GALAXY, NOISE_UNIFORMS);
  const nebulae = baker.bake(small ? 2048 : 4096, NEBULAE, NOISE_UNIFORMS);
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
  const clouds: THREE.Material[] = [];
  /** `heart` is where its brightest star stands and how large that is. */
  const cloud = (cell: number, strength: number, hue: number, heart = [0, 0, 0]) => {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        ...uniforms,
        cell: { value: new THREE.Vector2(cell % 4, Math.floor(cell / 4)) },
        strength: { value: strength },
        hue: { value: new THREE.Color(hue) },
        heart: { value: new THREE.Vector3(...heart) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: CARD,
      fragmentShader: CLOUD,
    });
    clouds.push(material);
    return material;
  };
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
  const eye = cloud(0, 0.42, 0x8fd0ff, [0, 0, 0.022]);
  const wings = cloud(1, 0.42, 0xd8b8ff);
  const clash = cloud(2, 0.5, 0xffd9b8);
  const pillars = cloud(3, 0.32, 0xa8dcff, [0.34, 0.62, 0.03]);
  const crescent = cloud(4, 0.5, 0x7fb8ff, [0.16, 0.04, 0.045]);
  const garden = cloud(5, 0.5, 0xff9fd0, [-0.2, 0.12, 0.03]);
  const hollow = cloud(6, 0.46, 0x9cc8ff, [0.03, -0.02, 0.04]);
  const plume = cloud(7, 0.5, 0xffb070, [-0.05, -0.32, 0.03]);
  if (small) {
    // A phone held upright sees a narrow strip: small ones above the tree and under its roots, one after the other.
    const kinds = [wings, clash, garden, crescent, eye, plume, hollow, pillars];
    for (let i = 0; i < 16; i++) {
      hang(-28 - i * 22.5, 9 + (i % 3), 15 + (i % 2) * 3, i % 8 === 3 ? hole : kinds[i % 8]);
      hang(-20 - i * 22.5, -26 - (i % 3), 17 + (i % 2) * 3, kinds[(i * 3 + 3) % 8]);
    }
    hang(0, 48, 34, clash);
    hang(180, 48, 34, wings);
  } else {
    // Whichever way one turns there are a few on both sides of the tree, and no two alike together.
    hang(6, 4, 16, hole);
    hang(31, 2, 19, eye);
    hang(20, -24, 24, garden);
    hang(-40, -27, 22, plume);
    hang(58, -4, 26, clash);
    hang(-54, -1, 27, wings);
    hang(84, -14, 27, pillars);
    hang(-88, -16, 25, crescent);
    hang(110, 0, 25, hollow);
    hang(-113, 0, 27, garden);
    hang(135, -18, 25, plume);
    hang(-137, -19, 26, clash);
    hang(158, 1, 24, eye);
    hang(-160, 2, 13, hole);
    hang(180, -22, 27, crescent);
    // For whoever looks up or down.
    hang(4, 34, 32, clash);
    hang(80, 38, 34, garden);
    hang(160, 36, 30, wings);
    hang(-80, 36, 32, hollow);
    hang(30, -58, 34, hollow);
    hang(-150, -56, 34, garden);
  }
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
      for (const m of [hole, ...clouds]) m.dispose();
    },
  };
}
