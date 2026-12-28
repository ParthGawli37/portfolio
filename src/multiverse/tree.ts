import * as THREE from "three";
import { NOISE, NOISE_UNIFORMS } from "./noise";
import { createSap } from "./sap";
import type { Universe } from "./universes";

const { clamp, lerp } = THREE.MathUtils;
/** The ground at the foot of the tree. */
export const GROUND = -31;
/** Where the trunk opens into its limbs. */
const FORK = GROUND + 27;

/** The crown is a dome that widens as universes are added. They sit on it in a rising spiral, oldest at the bottom. */
export function crownOf(count: number) {
  const wide = Math.max(17, 8 * Math.sqrt(count));
  const middle = GROUND + 33 + wide * 0.2;
  const homes: THREE.Vector3[] = [];
  let a = 0.4;
  for (let i = 0; i < count; i++) {
    const up = lerp(-0.22, 0.95, (i + 0.5) / count);
    const out = Math.sqrt(1 - up * up) * wide * (i % 2 ? 1 : 0.88);
    a += Math.min(1.5, 25 / Math.max(out, 1));
    homes.push(new THREE.Vector3(Math.sin(a) * out, middle + up * wide * 0.74, Math.cos(a) * out));
  }
  return { homes, wide, middle, top: middle + wide * 0.74 };
}

export interface Hung {
  world: Universe;
  home: THREE.Vector3;
  /** How far its branch has grown out, 0 to 1. */
  branch: THREE.IUniform<number>;
}

const STRAND_VERTEX = `attribute vec4 kin; uniform float scale; varying vec3 spot; varying vec3 n; varying vec2 at; varying vec4 own;
  void main() {
    // Never thinner than the picture can draw, or far tendrils would break into dots.
    spot = position + normal * distance(cameraPosition, position) * 0.14 / scale;
    n = normal; at = uv; own = kin; gl_Position = projectionMatrix * modelViewMatrix * vec4(spot, 1.0); }`;
/** Every strand is a branch of light: green and gold where they wind into the trunk, blue and violet in the crown, sinking into dark teal below. */
const STRAND_FRAGMENT = `
  varying vec3 spot; varying vec3 n; varying vec2 at; varying vec4 own;
  uniform float time; uniform float fade; uniform vec3 tint; uniform float grown; uniform float surge;
  ${NOISE}
  void main() {
    if (at.x > grown) discard;
    float face = max(0.0, dot(normalize(n), normalize(cameraPosition - spot)));
    float gas = noise(spot * 0.11 + vec3(own.x * 0.7, -time * 0.06, 0.0));
    float fibre = noise(vec3(at.y * 7.0 + own.x * 30.0, at.x * 46.0, own.x * 9.0));
    float wide = length(spot.xz);
    // Bark as dark as the space round it, with a galaxy inside: teal roots, a trunk of embers, violet branches.
    // Every vine has a shade of its own in each part, and it drifts a little along the way.
    float own1 = clamp(fract(own.x * 7.31) + (gas - 0.5) * 0.5, 0.0, 1.0);
    float own2 = clamp(fract(own.x * 13.7) + (fibre - 0.5) * 0.3, 0.0, 1.0);
    vec3 root = mix(mix(vec3(0.02, 0.62, 0.42), vec3(0.03, 0.5, 0.62), smoothstep(0.1, 0.5, own1)), vec3(0.06, 0.26, 0.78), smoothstep(0.55, 0.95, own1));
    vec3 stem = mix(mix(vec3(0.85, 0.16, 0.07), vec3(0.95, 0.42, 0.09), smoothstep(0.1, 0.5, own2)), vec3(0.95, 0.68, 0.24), smoothstep(0.6, 0.95, own2));
    vec3 limb = mix(mix(vec3(0.26, 0.2, 0.98), vec3(0.55, 0.2, 0.95), smoothstep(0.1, 0.5, own1)), vec3(0.88, 0.2, 0.62), smoothstep(0.55, 0.95, own1));
    float fray = (gas - 0.5) * 7.0 + (own.x - 0.5) * 4.0;
    vec3 hue = mix(stem, limb, smoothstep(${(FORK - 5).toFixed(1)}, ${(FORK + 5).toFixed(1)}, spot.y + fray + max(0.0, wide - 5.0) * 1.2));
    // Below ground the light goes out of them, and the far ends are violet dusk.
    float deep = smoothstep(${(GROUND - 3).toFixed(1)}, ${(GROUND - 9).toFixed(1)}, spot.y);
    hue = mix(root, hue, smoothstep(${(GROUND + 1).toFixed(1)}, ${(GROUND + 10).toFixed(1)}, spot.y + fray * 0.6 - max(0.0, wide - 7.0) * 0.5 * step(spot.y, ${(GROUND + 9).toFixed(1)})));
    // The inner strands of the trunk are the brightest: its light comes through the gaps of the weave.
    float low = (0.35 + gas) * smoothstep(${(GROUND - 1).toFixed(1)}, ${(GROUND + 6).toFixed(1)}, spot.y) * smoothstep(${(FORK + 7).toFixed(1)}, ${(FORK - 5).toFixed(1)}, spot.y);
    float core = low * own.y;
    // Fine grain along the vine, and light that wells up inside it and dies away again.
    float grain = noise(vec3(at.y * 14.0 + own.x * 50.0, at.x * 150.0, own.x * 7.0));
    float well = pow(0.5 + 0.5 * sin(at.x * 17.0 - time * (0.22 + own.x * 0.25) + own.x * 60.0), 3.0);
    // Lit from the crown above and from the gold inside.
    float day = 0.35 + 0.65 * (0.5 + 0.5 * n.y);
    vec3 c = mix(vec3(0.05, 0.05, 0.075), hue, 0.2) * (0.1 + 0.9 * face) * pow(0.15 + fibre * 0.6 + grain * 0.55, 1.9) * (0.35 + gas * 0.75) * day;
    // The gas glows only through the cracks of the bark, with grains of light in it.
    float crack = smoothstep(0.6, 0.86, fibre) * smoothstep(0.42, 0.75, gas);
    c += hue * crack * (0.25 + well * 0.9) * face;
    c += hue * core * pow(face, 1.5) * (0.05 + well * 0.3);
    c += mix(hue, vec3(1.0), 0.6) * smoothstep(0.93, 1.0, grain) * smoothstep(0.35, 0.7, gas) * 0.8 * face;
    c += hue * pow(1.0 - face, 3.0) * 0.2;
    vec3 gold = mix(hue, vec3(0.8, 0.88, 1.0), 0.15);
    float sap = pow(0.5 + 0.5 * sin(at.x * 26.0 - time * (0.45 + own.x * 0.4) + own.x * 60.0), 60.0);
    c += gold * sap * (0.12 + own.z * 0.3) * face;
    // Energy that rises from the tips of the roots to the leaves, in all vines together.
    float rise = pow(0.5 + 0.5 * sin(at.x * 34.0 - time * 3.4 + own.x * 1.8), 14.0) * smoothstep(1.0, 0.75, at.x);
    float tip = smoothstep(0.17, 0.0, at.x);
    c += mix(hue, vec3(1.0), 0.18) * rise * (0.12 + fibre * 0.5) * face;
    c += mix(root, vec3(0.5, 1.0, 0.9), 0.3) * tip * tip * (0.05 + fibre * fibre * 1.1 + rise * 0.5) * (0.15 + face);
    float wave = exp(-pow((at.x - surge) * 11.0, 2.0));
    c += mix(gold, vec3(1.0), 0.08) * wave * (0.05 + face * 0.4);
    c = mix(c, c * 0.35 + tint * 0.5 * face, own.w * smoothstep(0.86, 1.0, at.x));
    c *= 1.0 - deep * 0.75 * (1.0 - tip);
    c += tint * (grown < 1.0 ? smoothstep(grown - 0.04, grown, at.x) * 2.5 : 0.0);
    gl_FragColor = vec4(c * 0.62 * fade, 1.0);
  }`;

/** The glow round a vine: a wider sheath, brightest along its middle and gone at its edge. */
const GLOW_FRAGMENT = STRAND_FRAGMENT.replace(/gl_FragColor = .*/, `float soft = pow(face, 3.5);
    gl_FragColor = vec4(gold * (0.006 + 0.03 * well + 0.09 * wave + 0.06 * rise + 0.03 * tip) * (1.0 - low * 0.72) * soft * (1.0 - deep * 0.8) * smoothstep(5.0, 16.0, distance(cameraPosition, spot)) * fade, 1.0);`);

const LEAF_VERTEX = `
  attribute vec3 trait; attribute vec3 away;
  uniform float time; uniform float branch; uniform float full; uniform float scale; uniform vec3 home;
  varying float tone; varying float lit; varying float high; varying float near;
  void main() {
    vec3 p = position + vec3(sin(time * 0.8 + trait.z * 40.0), cos(time * 0.6 + trait.z * 70.0), 0.0) * 0.14;
    vec4 v = modelViewMatrix * vec4(p, 1.0);
    float open = smoothstep(0.0, 0.08, full - trait.y) * smoothstep(0.0, 0.08, branch - trait.x);
    tone = trait.z;
    high = position.y;
    // The star of this part of the crown lights the clouds round it from within.
    near = exp(-distance(position, home) * 0.3);
    // Each clump is brighter above, so it looks round.
    lit = (0.55 + 0.4 * away.y) * (0.65 + 0.35 * sin(time * (0.7 + trait.z * 1.6) + trait.z * 200.0));
    gl_Position = open > 0.01 && -v.z > 4.0 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = open * (trait.z > 0.8 ? min(scale * 0.34, (11.0 + 7.0 * fract(trait.z * 31.0)) * scale / max(1.0, -v.z)) : min(scale * 0.0125, (0.3 + trait.z * 0.35) * scale / max(1.0, -v.z))) * (trait.z > 0.8 ? smoothstep(9.0, 26.0, -v.z) : smoothstep(4.0, 9.0, -v.z));
  }`;
/** Where other trees have leaves this one has a glowing haze. Nothing in it looks like a star: every star here is a project. */
const LEAF_FRAGMENT = `
  uniform vec3 tint; uniform float fade; uniform float time; varying float tone; varying float lit; varying float high; varying float near;
  ${NOISE}
  void main() {
    vec2 c = gl_PointCoord * 2.0 - 1.0;
    float r = length(c);
    if (r > 1.0) discard;
    float soft = pow(1.0 - r, 1.8);
    float cloud = step(0.8, tone);
    float body = 0.0;
    if (cloud > 0.5) {
      // The large ones are clouds, torn at the edge and slowly turning over.
      vec3 p = vec3(c * 1.3, tone * 90.0 + time * 0.03);
      body = noise(p) * 0.65 + noise(p * 2.7 + 4.0) * 0.35;
      soft = smoothstep(0.25, 0.85, body + 0.42 - r * 0.8) * smoothstep(1.0, 0.45, r);
    }
    vec3 paint = mix(mix(vec3(0.05, 0.22, 0.4), vec3(0.14, 0.16, 0.5), smoothstep(-4.0, 16.0, high)), vec3(0.4, 0.14, 0.5), smoothstep(0.3, 1.0, fract(tone * 7.0)) * 0.6);
    // Round the trunk they take its own light.
    paint = mix(mix(vec3(0.1, 0.16, 0.4), vec3(0.26, 0.14, 0.46), fract(tone * 13.0)), paint, smoothstep(${(GROUND + 9).toFixed(1)}, ${(FORK + 4).toFixed(1)}, high));
    // Clouds have a body: they hide a little of what is behind them, and are shaded darker below.
    float shade = lit * mix(1.0, 0.45 + 0.75 * smoothstep(0.7, -0.6, c.y + (body - 0.5) * 1.4), cloud);
    vec3 glow = mix(tint, vec3(1.0, 0.93, 0.85), 0.35) * near * (0.35 + body);
    gl_FragColor = vec4((paint * shade * (cloud > 0.5 ? 0.13 : 0.4) + glow * cloud * 0.12) * soft * fade, soft * cloud * 0.55 * fade);
  }`;

const FOLIAGE_VERTEX = `attribute vec3 trait; uniform float time; uniform float branch; uniform float full; uniform float scale; uniform vec3 home;
  varying float tone; varying float lit; varying float turn;
  void main() {
    vec3 p = position + vec3(sin(time * 0.7 + trait.z * 40.0), cos(time * 0.9 + trait.z * 70.0), 0.0) * 0.12;
    vec4 v = modelViewMatrix * vec4(p, 1.0);
    float open = smoothstep(0.0, 0.08, full - trait.y) * smoothstep(0.0, 0.08, branch - trait.x);
    tone = trait.z; turn = trait.z * 40.0 + sin(time * 0.8 + trait.z * 90.0) * 0.2;
    lit = 0.05 + 0.6 * exp(-distance(position, home) * 0.24) + 0.2 * smoothstep(-8.0, 24.0, position.y);
    gl_Position = open > 0.01 && -v.z > 4.0 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = min(scale * 0.09, open * (0.6 + trait.y * 0.5) * scale / max(1.0, -v.z));
  }`;
/** The leaf of an ash: pairs of narrow leaflets along a stalk. */
const FOLIAGE_FRAGMENT = `uniform vec3 tint; uniform float fade; varying float tone; varying float lit; varying float turn;
  void main() {
    vec2 c = gl_PointCoord * 2.0 - 1.0;
    c = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * c;
    float y = c.y * 2.6;
    vec2 q = vec2(abs(c.x), fract(y + abs(c.x) * 0.9) - 0.5);
    float half_ = 0.62 * sqrt(max(0.0, 1.0 - c.y * c.y));
    float leaflet = abs(q.y) - 0.36 * sin(clamp(q.x / max(half_, 0.05), 0.0, 1.0) * 3.1416);
    if ((leaflet > 0.0 || q.x > half_) && q.x > 0.05) discard;
    if (abs(c.y) > 0.95) discard;
    vec3 leaf = mix(vec3(0.03, 0.09, 0.26), vec3(0.42, 0.2, 0.75), fract(tone * 17.0) * fract(tone * 17.0));
    gl_FragColor = vec4(mix(leaf, leaf * tint * 2.0 + tint * 0.12, 0.35) * lit * fade, 1.0);
  }`;

const STARLIGHT = new THREE.Color(0x9cf4d0);

const TAU = Math.PI * 2;
const LIMBS = 9; // one for each world of the old stories
const ROOTS = 3;
/** The end of each great root, and its line back to the trunk. */
export const footOf = (k: number) => 1.28 + (k * TAU) / ROOTS;

/** A place given by its angle round the trunk, its distance from the middle and its height. */
type Place = [turn: number, out: number, high: number];

/** Collects many thin tubes into one geometry. */
function weaver() {
  const spots: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const kin: number[] = [];
  const index: number[] = [];
  const [p, q, way, n, b] = Array.from({ length: 5 }, () => new THREE.Vector3());
  return {
    tube(path: (u: number, to: THREE.Vector3) => void, girth: (u: number) => number, steps: number, sides: number, from: number, to: number, own: [number, number, number, number]) {
      path(0, p);
      path(1 / steps, q);
      way.subVectors(q, p).normalize();
      n.set(way.y, way.z, way.x).cross(way).normalize();
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        path(u, p);
        path(Math.min(1, u + 0.5 / steps), q);
        way.copy(q);
        path(Math.max(0, u - 0.5 / steps), q);
        way.sub(q).normalize();
        n.addScaledVector(way, -n.dot(way)).normalize();
        b.crossVectors(way, n);
        const r = girth(u);
        const first = spots.length / 3;
        for (let j = 0; j <= sides; j++) {
          const a = (j / sides) * Math.PI * 2;
          const [c, s] = [Math.cos(a), Math.sin(a)];
          const [x, y, z] = [n.x * c + b.x * s, n.y * c + b.y * s, n.z * c + b.z * s];
          spots.push(p.x + x * r, p.y + y * r, p.z + z * r);
          normals.push(x, y, z);
          uvs.push(lerp(from, to, u), j / sides);
          kin.push(...own);
          if (i < steps && j < sides) index.push(first + j, first + j + 1, first + sides + 1 + j, first + j + 1, first + sides + 2 + j, first + sides + 1 + j);
        }
      }
    },
    done() {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(spots, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      g.setAttribute("kin", new THREE.Float32BufferAttribute(kin, 4));
      g.setIndex(index);
      return g;
    },
  };
}

type Weaver = ReturnType<typeof weaver>;

/** A smooth line through places round the trunk, so that what winds stays round. */
function through(places: Place[]) {
  const last = places.length - 1;
  return (u: number, to: THREE.Vector3) => {
    const w = clamp(u, 0, 1) * last;
    const k = Math.min(last - 1, Math.floor(w));
    const t = w - k;
    const [a, b, c, d] = [places[Math.max(0, k - 1)], places[k], places[k + 1], places[Math.min(last, k + 2)]];
    const [turn, out, high] = [0, 1, 2].map((i) => 0.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t * t * t));
    return to.set(Math.sin(turn) * out, high, Math.cos(turn) * out);
  };
}

/** Always the same "random" numbers for the same project, so its branches stay where they are. */
function dice(seed: number) {
  let s = (seed * 2654435761 + 12345) >>> 0;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0;
    return ((s ^ (s >>> 13)) >>> 0) / 4294967296;
  };
}

/** Thin at the root's end, thickest round the trunk, a thread at the tip. */
const GIRTH = [0.1, 0.55, 0.85, 1.15, 1.25, 1.2, 1.05, 0.7, 0.42, 0.2, 0.03];
const girthAt = (u: number) => {
  const w = clamp(u, 0, 1) * (GIRTH.length - 1);
  const k = Math.min(GIRTH.length - 2, Math.floor(w));
  return lerp(GIRTH[k], GIRTH[k + 1], w - k);
};

type Roll = () => number;
type Path = ReturnType<typeof through>;
/** How one vine winds round the others, which its own offshoots share until they leave it. */
interface Vine {
  limb: number;
  wind: number;
  twist: number;
  /** Its distance from the middle at four heights: vines wander in and out, so the trunk is open. */
  waist: number[];
  high: number[];
  own: [number, number, number, number];
}

/** The tree is woven from the branches of its projects: each runs unbroken from its root, round the trunk, to the crown, where one of them carries the star. */
export function createTree(small: boolean) {
  const group = new THREE.Group();
  const whole = new THREE.Group();
  const shared = { ...NOISE_UNIFORMS, time: { value: 0 }, fade: { value: 1 }, surge: { value: -1 }, scale: { value: 720 } };
  const light = (tint: THREE.Color, grown: THREE.IUniform<number>) =>
    new THREE.ShaderMaterial({ uniforms: { ...shared, tint: { value: tint }, grown }, vertexShader: STRAND_VERTEX, fragmentShader: STRAND_FRAGMENT });
  const [steps, sides, each] = small ? [70, 5, 6] : [130, 7, 10];
  /** How full each universe's part of the crown is, by its place in the list. */
  let fullness: THREE.IUniform<number>[] = [];
  const clear = () => {
    for (const o of [...group.children] as (THREE.Mesh<THREE.BufferGeometry, THREE.Material> | THREE.Points<THREE.BufferGeometry, THREE.Material>)[]) {
      group.remove(o);
      o.geometry.dispose();
      o.material.dispose();
    }
    river?.dispose();
  };
  const leaves = (spots: Float32Array, traits: Float32Array, aways: Float32Array, tint: THREE.Color, home: THREE.Vector3, branch: THREE.IUniform<number>, full: THREE.IUniform<number>) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(spots, 3));
    g.setAttribute("trait", new THREE.BufferAttribute(traits, 3));
    g.setAttribute("away", new THREE.BufferAttribute(aways, 3));
    const points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: { ...shared, branch, full, tint: { value: tint }, home: { value: home } },
        vertexShader: LEAF_VERTEX,
        fragmentShader: LEAF_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    points.frustumCulled = false;
    group.add(points);
  };
  const foliage = (spots: Float32Array, traits: Float32Array, tint: THREE.Color, home: THREE.Vector3, branch: THREE.IUniform<number>, full: THREE.IUniform<number>) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(spots, 3));
    g.setAttribute("trait", new THREE.BufferAttribute(traits, 3));
    const points = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...shared, branch, full, tint: { value: tint }, home: { value: home } }, vertexShader: FOLIAGE_VERTEX, fragmentShader: FOLIAGE_FRAGMENT }));
    points.frustumCulled = false;
    group.add(points);
  };
  const ring = (a: number, r: number, y: number) => new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);

  const vineTo = (tip: Place, lean: number, roll: Roll, star: boolean): Vine => {
    // Most wind one way; the rest wind against them.
    const twist = (roll() < 0.22 ? -1 : 1) * (1.2 + roll() * 1.3);
    // Branches gather into a few great limbs before they part.
    const limb = Math.round((tip[0] - lean * 0.1) / (TAU / LIMBS)) * (TAU / LIMBS) + (roll() - 0.5) * 0.3;
    const inner = roll();
    const base = 1.6 + Math.pow(inner, 0.4) * 4.2;
    return {
      limb,
      twist,
      wind: limb - twist,
      waist: [3.4, 0.5, -0.4, 0.8].map((more) => Math.max(0.5, base + more + (roll() - 0.5) * 2.2)),
      high: [0, 1, 2, 3].map(() => (roll() - 0.5) * 2.2),
      own: [roll(), 1 - Math.sqrt(inner), roll(), star ? 1 : 0],
    };
  };
  /** The line of a vine from the tip of its root to a tip in the crown. */
  const lineOf = ({ limb, wind, twist, waist, high: h }: Vine, [turn, out, high]: Place, roll: Roll): Path => {
    // Below, they gather into a few great roots.
    const foot = footOf(Math.round((wind - footOf(0)) / (TAU / ROOTS)));
    // Round a great root the vines wind as they do round the trunk.
    const lap = roll() * TAU;
    const thick = 0.6 + Math.sqrt(roll()) * 2.3;
    const about = (r: number, y: number, k: number, much: number): Place => [foot + (Math.sin(lap + k) * thick * much) / r, r, y + Math.cos(lap + k) * thick * much];
    const lift = Math.sin(limb * 3.1) * 1.6;
    const stray = (much: number) => (roll() - 0.5) * much;
    return through([
      about(50 + stray(5), GROUND - 4.6, 4, 0.9),
      about(35, GROUND + 3.2, 2.6, 0.8),
      about(19, GROUND + 6.4, 1.2, 1),
      [lerp(foot, wind, 0.6), waist[0] + 0.8, GROUND + 6.5 + h[0] * 0.7],
      [wind + twist * 0.34, waist[1], GROUND + 13 + h[1]],
      [wind + twist * 0.68, waist[2], GROUND + 20 + h[2]],
      [limb - twist * 0.06, waist[3], FORK + h[3] * 0.6],
      [limb + stray(0.5), out * 0.38 + 1.8, lerp(FORK, high, 0.3) + 3.4 + lift * 0.5 + stray(1.4)],
      [lerp(limb, turn, 0.45) + stray(0.6), out * 0.68, lerp(FORK, high, 0.55) + 4.4 - lift * 0.5 + stray(4)],
      [lerp(limb, turn, 0.86) + stray(0.34), out * 0.9, lerp(FORK, high, 0.86) + 3.2 + stray(3.4)],
      [turn, out, high],
    ]);
  };
  /** Fine curling ends that leave a line near its tip. */
  const tendrils = (weave: Weaver, path: Path, vine: Vine, thick: number, from: number, to: number, count: number, roll: Roll) => {
    const start = new THREE.Vector3();
    const way = new THREE.Vector3();
    for (let t = 0; t < count; t++) {
      const u0 = lerp(from, to, roll());
      const root = u0 < 0.5;
      path(root ? u0 - 0.02 : u0 + 0.02, way);
      path(u0, start);
      const [at, going] = [start.clone(), way.clone().sub(start).normalize()];
      const side = new THREE.Vector3(roll() - 0.5, roll() - (root ? 0.7 : 0.3), roll() - 0.5).cross(going).normalize();
      const other = going.clone().cross(side);
      const reach = 2.5 + roll() * 5;
      const [curl, wide] = [2 + roll() * 4.5, reach * (0.1 + roll() * 0.13)];
      weave.tube(
        (u, p) => p.copy(at).addScaledVector(going, u * reach * (1 - u * 0.25)).addScaledVector(side, Math.sin(u * curl) * wide * u ** 0.6).addScaledVector(other, (1 - Math.cos(u * curl)) * wide),
        (u) => 0.012 + thick * girthAt(u0) * 0.4 * (1 - u) ** 1.3,
        small ? 9 : 16,
        3,
        u0,
        root ? 0 : 1,
        vine.own,
      );
    }
  };
  /** One vine from root to crown, and the thinner ones that leave it above and below. */
  const grow = (weave: Weaver, glow: Weaver, vine: Vine, tips: Place[], thick: number, roll: Roll) => {
    tips.forEach((tip, k) => {
      const path = lineOf(vine, tip, roll);
      if (!k) {
        main.push(path);
        weave.tube(path, (u) => 0.012 + girthAt(u) * thick, steps, thick > 0.2 ? sides : 4, 0, 1, vine.own);
        glow.tube(path, (u) => (0.16 + girthAt(u) * (thick + 0.12)) * 2.7, small ? 44 : 64, 6, 0, 1, vine.own);
        tendrils(weave, path, vine, thick, 0.68, 0.96, small ? 2 : 5, roll);
        tendrils(weave, path, vine, thick, 0.06, 0.24, small ? 1 : 3, roll);
        return;
      }
      const own: Vine["own"] = [(vine.own[0] + k * 0.137) % 1, vine.own[1], roll(), 0];
      const fine = Math.min(0.3, thick) * (0.3 + roll() * 0.4);
      // Up out of the trunk, and a root of its own to match.
      const [low, high] = [0.5 + roll() * 0.1, 0.3 + roll() * 0.08];
      weave.tube((u, p) => path(lerp(low, 1, u), p), (u) => 0.012 + girthAt(lerp(low, 1, u)) * fine * Math.min(1, u * 6 + 0.3), Math.round(steps * 0.5), 4, low, 1, own);
      if (k % 2) weave.tube((u, p) => path(lerp(0, high, u), p), (u) => 0.012 + girthAt(u * high) * fine * Math.min(1, (1 - u) * 6 + 0.3), Math.round(steps * 0.34), 4, 0, high, own);
      tendrils(weave, path, { ...vine, own }, fine, 0.72, 0.97, small ? 1 : 3, roll);
    });
  };
  const show = (weave: Weaver, glow: Weaver, tint: THREE.Color, grown: THREE.IUniform<number>) => {
    group.add(new THREE.Mesh(weave.done(), light(tint, grown)));
    const halo = light(tint, grown);
    halo.fragmentShader = GLOW_FRAGMENT;
    Object.assign(halo, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    group.add(new THREE.Mesh(glow.done(), halo));
  };

  /** The main line of every vine woven so far. */
  let main: Path[] = [];
  let river: THREE.Texture | undefined;

  whole.add(group);

  return {
    group: whole,
    uniforms: shared,
    /** The height of the picture in real pixels, which the haze and the finest tendrils follow. */
    setHeight: (pixels: number) => void (shared.scale.value = pixels * 0.8),
    build(hung: Hung[]) {
      clear();
      main = [];
      const { wide, middle } = crownOf(hung.length);
      // Branches that belong to the tree itself, so that it stands whole however few projects there are.
      const [trunk, glow] = [weaver(), weaver()];
      const roll = dice(7);
      const common = small ? 12 : 18;
      const each0 = small ? 3 : 5;
      for (let i = 0; i < common; i++) {
        const tips = Array.from({ length: each0 }, (_, k): Place => {
          const up = lerp(-0.2, 0.98, ((i + k * 0.37 + 0.5) % common) / common);
          return [i * 2.39996 + (k ? (roll() - 0.5) * 0.9 : 0), Math.max(1.2, Math.sqrt(1 - up * up) * wide * (0.55 + roll() * 0.45)), middle + up * wide * 0.74];
        });
        grow(trunk, glow, vineTo(tips[0], (roll() - 0.5) * 2, roll, false), tips, [0.3, 0.85, 0.5, 0.16, 0.62][i % 5], roll);
      }
      show(trunk, glow, STARLIGHT, { value: 1 });
      const feet = Array.from({ length: ROOTS }, (_, k) => ring(footOf(k), 51, GROUND - 4.8));
      const sap = createSap(main, feet, GROUND, FORK, shared, small);
      river = sap.path;
      group.add(sap.pools, sap.sparks);
      // Clouds and glowing dust fill the gaps between the vines, from the roots to where the limbs part.
      const mist = small ? 480 : 1300;
      const [spots, traits, aways] = [new Float32Array(mist * 3), new Float32Array(mist * 3), new Float32Array(mist * 3)];
      for (let n = 0; n < mist; n++) {
        const cloud = n % 6 === 0;
        const k = roll();
        const a = roll() * TAU + k * 4;
        const y = lerp(GROUND - 2, FORK + 11, k);
        // As wide as the vines are at that height, and a little beyond.
        const wide = 5.4 + 9 * Math.max(0, 0.22 - k) / 0.22 + 11 * Math.max(0, k - 0.66) / 0.34;
        const out = Math.sqrt(roll()) * wide * (cloud ? 1.25 : 1.3);
        spots.set([Math.sin(a) * out, y, Math.cos(a) * out], n * 3);
        aways.set([0, cloud ? -0.95 + roll() * 0.4 : roll(), 0], n * 3);
        traits.set([0, 0, cloud ? 0.87 + roll() * 0.13 : roll() * 0.85], n * 3);
      }
      leaves(spots, traits, aways, STARLIGHT, new THREE.Vector3(0, -900, 0), { value: 1 }, { value: 1 });


      fullness = hung.map(({ world, home, branch }, i) => {
        const tint = new THREE.Color(world.colors[3]).lerp(new THREE.Color(world.colors[1]), 0.25);
        const roll = dice(i + 101);
        const [weave, glow] = [weaver(), weaver()];
        const [turn, far] = [Math.atan2(home.x, home.z), Math.hypot(home.x, home.z)];
        const lean = (roll() - 0.5) * 2.4;
        const near = (): Place => [turn + (roll() - 0.5) * 0.75, Math.max(1, far * (0.66 + roll() * 0.36)), home.y + (roll() - 0.45) * 8];
        // One vine carries the star, a slighter one keeps it company.
        const tips = Array.from({ length: each }, (_, k): Place => (k ? near() : [turn, far, home.y]));
        grow(weave, glow, vineTo(tips[0], lean, roll, true), tips, 0.2 + roll() * 0.3, roll);
        const beside = [near(), near()];
        grow(weave, glow, vineTo(beside[0], -lean, roll, false), beside, 0.09 + roll() * 0.07, roll);
        show(weave, glow, tint, branch);
        // Clouds of glowing dust hang behind and around the star.
        const count = small ? 110 : 260;
        const spots = new Float32Array(count * 3);
        const traits = new Float32Array(count * 3);
        const aways = new Float32Array(count * 3);
        const clumps = Array.from({ length: 5 }, (_, k) => ({
          at: ring(turn + [0, 0.32, -0.32, 0.14, -0.16][k], far * [0.6, 0.86, 0.84, 0.38, 0.96][k], home.y + [2.6, 1.4, -0.6, 3.6, -2.4][k] + Math.sin(i * 3 + k) * 1.2),
          size: 4.9 + Math.sin(i * 5 + k * 2) * 0.9,
          from: 0.7 + k * 0.035,
        }));
        const away = new THREE.Vector3();
        const at = new THREE.Vector3();
        for (let n = 0; n < count; n++) {
          const c = clumps[n % clumps.length];
          const y = 1 - 2 * roll();
          const a = roll() * Math.PI * 2;
          away.set(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
          at.copy(away).multiplyScalar(c.size * (0.62 + 0.42 * roll()));
          at.y *= 0.62;
          at.add(c.at);
          // The star has room of its own.
          const gap = at.distanceTo(home);
          const room = 2.6;
          if (gap < room) at.sub(home).multiplyScalar(room / Math.max(gap, 0.01)).add(home);
          at.toArray(spots, n * 3);
          away.toArray(aways, n * 3);
          traits.set([c.from + 0.06 * roll(), (n + 0.5) / count, roll()], n * 3);
        }
        const full = { value: 0 };
        const many = small ? 400 : 1300;
        const [leafSpots, leafTraits] = [new Float32Array(many * 3), new Float32Array(many * 3)];
        for (let n = 0; n < many; n++) {
          const c = clumps[n % clumps.length];
          away.set(roll() - 0.5, roll() - 0.5, roll() - 0.5).normalize();
          at.copy(away).multiplyScalar(c.size * (0.35 + 0.85 * roll()));
          at.y *= 0.6;
          at.add(c.at);
          if (at.distanceTo(home) < 1.8) at.sub(home).setLength(1.8).add(home);
          at.toArray(leafSpots, n * 3);
          leafTraits.set([c.from + 0.06 * roll(), (n + 0.5) / many, roll()], n * 3);
        }
        foliage(leafSpots, leafTraits, tint, home, branch, full);
        leaves(spots, traits, aways, tint, home, branch, full);
        return full;
      });
    },
    /** A universe's part of the crown: some dust from the start, and more the more it has grown. */
    fill: (i: number, growth: number) => {
      if (fullness[i]) fullness[i].value = clamp(0.3 + growth * 0.8, 0, 1.1);
    },
    dispose() {
      clear();
    },
  };
}
