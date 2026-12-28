import * as THREE from "three";
import { NOISE, NOISE_UNIFORMS } from "./noise";
import { NORNS, type Awake, type Who } from "./norns-who";
import { GROUND, footOf } from "./tree";

/**
 * The three Norns: Urd scans, Verdandi writes the fixes, Skuld tests and merges. Together they are
 * one project, the agent that looks after all the others, so they have no star on the tree.
 * One smooth black body full of stars, no face but the eyes; colour, horns, pose and tool are her own.
 * Working, she stands at the end of her own great root. Resting, she sleeps under the trunk.
 */
type Trio = [number, number, number];
const { lerp, clamp, smoothstep, damp } = THREE.MathUtils;
const TAU = Math.PI * 2;
const v = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
const mix = (a: Trio, b: Trio, k: number): Trio => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

/** Her deep colour, her own colour and her light, then the stray colour in the cloud behind her and the shine on the pool. */
const HUE: Record<Who, [Trio, Trio, Trio, Trio, Trio]> = {
  urd: [[0.02, 0.22, 0.8], [0.05, 0.8, 0.85], [0.75, 1, 0.97], [0.45, 0.1, 0.9], [0.05, 0.6, 0.8]],
  verdandi: [[0.85, 0.1, 0.32], [1, 0.45, 0.14], [1, 0.88, 0.62], [0.6, 0.08, 0.7], [1, 0.68, 0.22]],
  skuld: [[0.24, 0.08, 0.9], [0.75, 0.3, 1], [0.95, 0.86, 1], [1, 0.2, 0.55], [0.82, 0.55, 1]],
};

/** Where the parts of a ready-made body belong. The bodies were worked out beforehand, together with these numbers. */
interface Pose {
  /** Each hand: where it is and where it points. */
  hands: [Trio, Trio][];
  foot: number;
  chest: Trio;
  head: Trio;
  turn: Trio;
  /** Asleep she lies down. */
  lie?: [Trio, [number, number, number, number]];
}
const POSES: Record<Who, [asleep: Pose, awake: Pose]> = {
  urd: [
    { hands: [[[-1.56, 3.997, 0.672], [-0.484, -0.161, -0.86]], [[-1.692, 3.983, -0.359], [-0.444, -0.111, 0.889]]], foot: 0, chest: [0.559, 4.913, 0], head: [-0.086, 6.117, 0.129], turn: [0.6, -0.85, 0], lie: [[-2.878, 0.235, -0.049], [0.049, 0.115, -0.386, 0.914]] },
    { hands: [[[-0.989, 8.165, 0.989], [-0.966, 0.254, 0.051]], [[-1.161, 8.466, 0.43], [-0.914, 0.406, 0]]], foot: -0.556, chest: [0.963, 8.122, -0.043], head: [1.703, 9.515, 0.103], turn: [0.05, -0.62, -0.08] },
  ],
  verdandi: [
    { hands: [[[-0.086, 6.051, 1.161], [-0.949, -0.223, 0.223]], [[-0.817, 8.975, 0.645], [0.105, 0.943, -0.314]]], foot: 0, chest: [-0.103, 7.427, 0], head: [-0.361, 8.76, 0.258], turn: [0.2, 0.1, 0.2], lie: [[5.593, 1.916, -0.4], [0, 0, 0.689, 0.725]] },
    { hands: [[[1.677, 9.111, 0.774], [0.355, 0.913, 0.203]], [[0.086, 7.133, 1.333], [0.894, 0.158, 0.42]]], foot: 0.288, chest: [-0.473, 8.165, 0], head: [-0.791, 9.601, 0.103], turn: [0.12, 0.42, 0.14] },
  ],
  skuld: [
    { hands: [[[-0.215, 7.47, 0.731], [-0.752, 0.652, -0.1]], [[0.215, 7.255, 0.817], [0.752, 0.652, -0.1]]], foot: 0, chest: [0, 7.556, 0], head: [0.034, 8.975, 0.086], turn: [0.12, 0.6, 0.04], lie: [[-5.586, 2.104, 0], [-0.452, -0.485, -0.51, 0.548]] },
    { hands: [[[1.763, 9.326, 0.559], [0.103, 0.982, 0.155]], [[-1.505, 6.359, 0.215], [-0.619, -0.722, 0.309]]], foot: -0.024, chest: [0.215, 8.208, 0], head: [0.129, 9.67, 0.086], turn: [-0.03, -0.12, 0.05] },
  ],
};
/** Her body stands a little above the point that is her place. */
const LIFT = 0.3;

const POOL_Y = GROUND - 9.5;
/** Where she stands at work, or sleeps: in the gap between two roots. */
function placeOf(who: Who, awake: boolean) {
  const a = footOf(NORNS.indexOf(who)) + (awake ? 0 : Math.PI);
  const far = awake ? 54 : 10.5;
  return { at: v(Math.sin(a) * far, awake ? GROUND - 6.3 : POOL_Y, Math.cos(a) * far), size: awake ? 0.95 : 0.8 };
}

type Parts = Map<string, THREE.BufferGeometry>;
/** One file per Norn holds her body, hands and head, awake and asleep: a list, then for each part places (16 bit), normals (8 bit) and triangles. */
async function loadParts(): Promise<Parts> {
  const parts: Parts = new Map();
  const files = [new URL("./norns/urd.bin", import.meta.url), new URL("./norns/verdandi.bin", import.meta.url), new URL("./norns/skuld.bin", import.meta.url)];
  await Promise.all(
    files.map(async (url) => {
      const answer = await fetch(url);
      if (!answer.ok) throw new Error(`Could not load ${url.pathname}: ${answer.status}`);
      const all = await answer.arrayBuffer();
      const long = new Uint32Array(all, 0, 1)[0];
      let from = 4 + long;
      const next = (bytes: number) => {
        const start = from;
        from += Math.ceil(bytes / 4) * 4;
        return start;
      };
      for (const { key, low, size, spots, corners } of JSON.parse(new TextDecoder().decode(new Uint8Array(all, 4, long)))) {
        const places = new Uint16Array(all, next(spots * 6), spots * 3);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(places, (x, i) => (x / 65535) * size + low[i % 3]), 3));
        geometry.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(all, next(spots * 3), spots * 3), 3, true));
        geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(all, next(corners * 4), corners), 1));
        parts.set(key, geometry);
      }
    }),
  );
  return parts;
}

// The shaders carry no numbers of their own, so that all six figures share a handful of programs.
const SKIN_VERTEX = `varying vec3 h; varying vec3 n; varying vec3 spot; varying vec2 q; uniform vec3 chest; uniform float breath;
  void main() {
    h = position; q = uv; n = mat3(modelMatrix) * normal;
    vec3 d = position - chest;
    vec4 w = modelMatrix * vec4(position + normal * breath * exp(-dot(d, d) * 0.9), 1.0);
    spot = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const skinOf = (body: string) => `varying vec3 h; varying vec3 n; varying vec3 spot; varying vec2 q;
  uniform float time; uniform float on; uniform float shown; uniform float lid; uniform float edge; uniform vec3 A; uniform vec3 B; uniform vec3 G; uniform vec3 E;
  ${NOISE}
  float stars(vec3 p, float many, float r) {
    vec3 c = floor(p), f = fract(p) - 0.5; float k = hash(c);
    return step(many, k) * smoothstep(r, 0.0, length(f - (vec3(hash(c + 3.1), hash(c + 5.7), hash(c + 9.2)) - 0.5) * 0.6)) * (0.4 + 0.6 * hash(c + 1.3));
  }
  void main() {
    vec3 look = normalize(cameraPosition - spot), N = length(n) > 0.0001 ? normalize(n) : look;
    float rim = 1.0 - min(1.0, abs(dot(N, look)));
    vec3 c = vec3(0.0);
    ${body}
    if (!(dot(c, vec3(1.0)) < 40.0) || !(dot(c, vec3(1.0)) >= 0.0)) c = B * 0.3;
    gl_FragColor = vec4(clamp(c, 0.0, 6.0) * GLOWS, shown);
  }`;
/** Night, stars, a breath of colour, and light along the edge. */
const night = (scale: string) => `
    vec3 p = h * ${scale} - look * 0.7 + vec3(0.0, time * 0.02, 0.0);
    float g1 = fbm(p * 0.55 + 3.0), g2 = fbm(p * 1.1 + 11.0);
    c = vec3(0.0015, 0.0015, 0.004) + A * pow(smoothstep(0.42, 0.85, g1), 1.8) * 0.05 + B * pow(smoothstep(0.5, 0.95, g2), 2.0) * 0.04;
    c += (G * stars(p * 2.6, 0.55, 0.13) * 2.2 + vec3(1.0) * stars(p * 6.0 + 3.0, 0.5, 0.17) * 1.2) * mix(0.55, 1.0, on) * smoothstep(0.95, 0.5, rim);
    c += (mix(B, G, 0.08) * pow(smoothstep(0.24, 1.0, rim), 2.3) * 1.3 + mix(B, G, 0.6) * pow(rim, 9.0) * 0.5) * edge;`;
const BODY = skinOf(night("1.0"));
/** Two eyes of light. Asleep they are thin lines. */
const FACE = skinOf(`${night("0.66")}
    if (h.z > 0.1) {
      vec2 e = vec2(abs(h.x) - mix(0.37, 0.32, on), h.y - mix(0.1, 0.0, on));
      float s = mix(0.3, 0.42, on), k = mix(0.954, 0.907, on);
      e = vec2(e.x * k + e.y * s, -e.x * s + e.y * k) / mix(0.17, 0.255, on);
      float arch = 1.0 - e.x * e.x;
      float up = mix(0.09, 0.36 * (1.0 + 0.25 * e.x) * lid, on) * arch, lo = -mix(0.09, 0.34 * (1.0 - 0.2 * e.x) * lid, on) * arch;
      float eye = smoothstep(-0.03, 0.03, up - e.y) * smoothstep(-0.03, 0.03, e.y - lo) * smoothstep(1.02, 0.96, abs(e.x));
      float near = max(max(e.y - up, lo - e.y), 0.0) + max(abs(e.x) - 1.0, 0.0);
      c = mix(c, mix(B * 1.15, vec3(1.0), 0.75 * smoothstep(0.8, 0.0, length(e * vec2(0.85, 1.9)))) * mix(0.7, 0.8, on), eye);
      c += B * exp(-near * 9.0) * mix(0.05, 0.16, on) * (1.0 - eye);
    }`);
/** Her own weather: a cloud of colour behind her, so that the black stands out. */
const CLOUD = skinOf(`
    vec2 p = (q - 0.5) * 2.0; float slow = time * 0.035;
    float w1 = fbm(vec3(p * 1.6, 2.0 + slow));
    float r = length(p) + (w1 - 0.5) * 0.7;
    float gas = fbm(vec3(p * 2.1 + w1 * 1.2, 7.0 - slow)), fine = ridge(vec3(p * 2.6 + w1, 4.0 + slow));
    c = mix(A, B, smoothstep(0.35, 0.7, gas)) * (0.12 + 0.75 * pow(smoothstep(0.28, 0.75, gas), 1.5)) + B * pow(fine, 3.0) * 0.28;
    c += E * pow(smoothstep(0.45, 0.8, w1), 1.5) * 0.5;
    c *= pow(smoothstep(1.0, 0.15, r), 1.4) * mix(0.42, 0.85, on);
    c += G * stars(vec3(p * 13.0, 1.0), 0.88, 0.16) * smoothstep(1.0, 0.5, r) * 0.9;`);
const BALL = skinOf("float k = ridge(h * 3.0 + vec3(0.0, time * 0.25, 0.0)); c = mix(A, G, pow(k, 1.6)) * (0.35 + k * 0.7) + G * pow(rim, 2.0) * 0.6;");
const GEM = skinOf("float k = ridge(h * 2.4 + N); c = mix(A, B, k) * (0.2 + k * 0.55) + G * pow(rim, 2.0) * 0.4;");

const GLOW_VERTEX = `varying vec2 q; uniform float size;
  void main() { q = position.xy; vec4 e = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); e.xy += q * size * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * e; }`;
const GLOW_FRAGMENT = `varying vec2 q; uniform vec3 tone; uniform float power; uniform float shown;
  float ray(vec2 p) { float l = max(0.0, 1.0 - abs(p.x)); return l * l * l * exp(-abs(p.y) / (0.01 * (0.3 + l))); }
  void main() {
    float r = length(q);
    vec3 c = tone * exp(-r * 4.5) * max(0.0, 1.0 - r) * 0.8 + mix(tone, vec3(1.0), 0.7) * (exp(-r * r * 120.0) * 1.5 + (ray(q) + ray(q.yx)) * 0.6);
    gl_FragColor = vec4(c * power * 0.42 * shown, 1.0);
  }`;
/** Threads of light, with brighter beads that run along them. */
const THREAD_VERTEX = `attribute vec3 tone; attribute vec2 flow; varying vec3 c; varying vec2 f;
  void main() { c = tone; f = flow; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const THREAD_FRAGMENT = `varying vec3 c; varying vec2 f; uniform float time; uniform float shown;
  void main() { gl_FragColor = vec4(c * shown * (0.75 + 1.5 * pow(0.5 + 0.5 * sin((f.x - f.y) * 6.2832 - time * 1.7), 6.0)), 1.0); }`;
/** Dust that hangs about her, and light that climbs from her work up to the tree. */
const DUST_VERTEX = `attribute vec3 tone; attribute vec4 way; uniform float px; uniform float time; uniform float shown; uniform vec3 source; varying vec3 c;
  void main() {
    vec3 p = position; float light = 1.0, size = way.x;
    if (way.w > 0.0) {
      float u = fract(way.y + time * 0.045); u *= sqrt(u);
      float w = (0.15 + u * 1.5) * way.w;
      p = vec3(source.x * (1.0 - u) + cos(way.z + u * 2.0) * w, mix(source.y, 14.0, u), source.z - 3.0 * u + sin(way.z + u * 2.0) * w);
      light = (1.0 - u) * smoothstep(0.0, 0.04, u);
    } else p += vec3(sin(time * 0.21 + way.z), sin(time * 0.16 + way.y * 6.0), cos(time * 0.19 + way.z)) * 0.35;
    vec4 e = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * e;
    float s = size * 1.6 * px / -e.z; gl_PointSize = max(s, 1.0); c = tone * min(1.0, s * s) * light * shown;
  }`;
const DUST_FRAGMENT = `varying vec3 c;
  void main() { float r = length(gl_PointCoord * 2.0 - 1.0); gl_FragColor = vec4(c * pow(max(0.0, 1.0 - r), 1.6), 1.0); }`;

/** One Norn in one of her two states. */
function createFigure(who: Who, awake: boolean, parts: Parts, px: THREE.IUniform<number>, small: boolean) {
  const pose = POSES[who][awake ? 1 : 0];
  const [a, b, g, e] = HUE[who];
  const key = NORNS.indexOf(who);
  const group = new THREE.Group();
  /** She hovers. What lies round her feet does not. */
  const hover = new THREE.Group();
  group.add(hover);
  const uniforms = {
    ...NOISE_UNIFORMS,
    px,
    time: { value: 9 },
    on: { value: Number(awake) },
    shown: { value: 1 },
    lid: { value: 1 },
    breath: { value: 0 },
    // On phones nothing makes bright lines glow afterwards, so her outline is brighter to begin with.
    edge: { value: small ? 2.6 : 1.25 },
    chest: { value: v(...pose.chest) },
    source: { value: v(0, 0) },
    A: { value: v(...a) },
    B: { value: v(...b) },
    G: { value: v(...g) },
    E: { value: v(...e) },
  };
  let seed = 7331 + key * 971 + Number(awake) * 53;
  const roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bell = () => (roll() + roll() + roll()) / 1.5 - 1;

  const skin = (to: THREE.Object3D, geometry: THREE.BufferGeometry, body: string, solid: boolean, order: number) => {
    const material = new THREE.ShaderMaterial({
      ...(solid ? { transparent: true } : ADD),
      side: solid ? THREE.FrontSide : THREE.DoubleSide,
      uniforms,
      vertexShader: SKIN_VERTEX,
      fragmentShader: body.replace("GLOWS", solid ? "1.0" : "shown"),
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = order;
    to.add(mesh);
    return mesh;
  };
  const glow = (to: THREE.Object3D, at: THREE.Vector3, size: number, tone: Trio, power: number) => {
    const material = new THREE.ShaderMaterial({ ...ADD, uniforms: { shown: uniforms.shown, tone: { value: v(...tone) }, size: { value: size }, power: { value: power } }, vertexShader: GLOW_VERTEX, fragmentShader: GLOW_FRAGMENT });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    mesh.position.copy(at);
    mesh.renderOrder = 4;
    to.add(mesh);
  };
  /** Collects threads of light, and hangs them all up as one. */
  const loom = () => {
    const [place, tone, flow]: number[][] = [[], [], []];
    return {
      line(n: number, at: (u: number) => THREE.Vector3, hue: (u: number) => Trio, power: (u: number) => number) {
        const phase = roll();
        const point = (u: number) => {
          const [p, c, w] = [at(u), hue(u), power(u) * 0.3 * (awake ? 1 : 1.3)];
          place.push(p.x, p.y, p.z);
          tone.push(c[0] * w, c[1] * w, c[2] * w);
          flow.push(u, phase);
        };
        for (let i = 0; i < n; i++) {
          point(i / n);
          point((i + 1) / n);
        }
      },
      hang(to: THREE.Object3D) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(place, 3));
        geometry.setAttribute("tone", new THREE.Float32BufferAttribute(tone, 3));
        geometry.setAttribute("flow", new THREE.Float32BufferAttribute(flow, 2));
        const threads = new THREE.LineSegments(geometry, new THREE.ShaderMaterial({ ...ADD, uniforms, vertexShader: THREAD_VERTEX, fragmentShader: THREAD_FRAGMENT }));
        threads.renderOrder = 3;
        threads.frustumCulled = false;
        to.add(threads);
      },
    };
  };

  // The body
  const lie = new THREE.Group();
  hover.add(lie);
  if (pose.lie) {
    lie.position.set(...pose.lie[0]);
    lie.quaternion.set(...pose.lie[1]);
  }
  const part = (i: number) => parts.get(`${who}-${awake ? 1 : 0}-${i}`)!;
  skin(lie, part(0), BODY, true, 1).position.y = LIFT;
  skin(lie, part(1), BODY, true, 1);
  skin(lie, part(2), BODY, true, 1);
  const head = skin(lie, part(3), FACE, true, 1);
  head.position.set(pose.head[0], pose.head[1] + LIFT, pose.head[2]);
  head.rotation.set(...pose.turn, "YXZ");
  head.scale.setScalar(0.62);

  const cloud = new THREE.PlaneGeometry(awake ? 12.4 : 14, awake ? 14.4 : 8.8);
  cloud.translate(awake ? 0.2 : 0, awake ? 6 : 3.2, -2.2);
  skin(group, cloud, CLOUD, false, 0.7);

  // What she does
  const hand = (i: number, far = 0.5) => v(...pose.hands[i][0]).setY(pose.hands[i][0][1] + LIFT).addScaledVector(v(...pose.hands[i][1]), far);
  /** The parts of her tool, and how each of them moves. */
  const moves: ((time: number) => void)[] = [];
  const holder = (at: THREE.Vector3) => {
    const o = new THREE.Group();
    o.position.copy(at);
    hover.add(o);
    return o;
  };
  if (awake && who === "urd") {
    // A small star, and rings that scan round it
    const c = hand(0).lerp(hand(1), 0.5).add(v(-0.15, 0.95));
    const star = holder(c);
    skin(star, new THREE.SphereGeometry(0.34, 32, 20), BALL, true, 2);
    glow(star, v(0, 0), 1.6, b, 1.2);
    for (let k = 0; k < 4; k++) {
      const ring = holder(c);
      const threads = loom();
      for (let j = 0; j < 4; j++) threads.line(small ? 60 : 110, (u) => v(Math.cos(u * TAU), 0, Math.sin(u * TAU)).multiplyScalar(0.62 + k * 0.36 + j * 0.008), () => mix(g, b, k / 3), () => 0.8 - k * 0.15);
      threads.hang(ring);
      moves.push((t) => ring.rotation.set(0.32 + Math.sin(t * (0.5 + k * 0.13) + k) * 0.3, 0, Math.cos(t * (0.42 + k * 0.1) + k * 2) * 0.35));
    }
    uniforms.source.value.copy(c);
  }
  if (awake && who === "verdandi") {
    // Threads that she weaves between her hands
    const [from, to] = [hand(0, 0.62), hand(1, 0.62)];
    const web = holder(from);
    const threads = loom();
    const many = small ? 26 : 46;
    for (let i = 0; i < many; i++) {
      const o = (i / many) * TAU;
      threads.line(
        small ? 36 : 70,
        (u) => {
          const wide = Math.sin(u * Math.PI);
          return v(0, 0).lerp(spot.subVectors(to, from), u).add(v(wide * (0.75 + 0.3 * Math.cos(u * TAU * 1.5 + o)), wide * 0.12 * Math.cos(o), wide * 0.3 * Math.sin(u * TAU * 1.5 + o)));
        },
        (u) => mix(g, i % 3 ? b : a, Math.sin(u * Math.PI) * 0.8),
        () => (small ? 0.4 : 0.5),
      );
    }
    threads.hang(web);
    const axis = to.clone().sub(from).normalize();
    moves.push((t) => web.quaternion.setFromAxisAngle(axis, Math.sin(t * 0.55) * 0.5));
    glow(hover, from, 0.7, g, 1);
    glow(hover, to, 0.7, g, 1);
    glow(hover, from.clone().lerp(to, 0.5).add(v(0.8, 0)), 1.1, b, 1);
    uniforms.source.value.copy(from);
  }
  if (awake && who === "skuld") {
    // A crystal that turns and splits the light
    const c = hand(0, 1.35);
    const gem = (to: THREE.Object3D, at: THREE.Vector3, wide: number, tall: number) => {
      const o = new THREE.Group();
      o.position.copy(at);
      to.add(o);
      const ring = Array.from({ length: 6 }, (_, i) => v(Math.cos((i / 6) * TAU) * wide, 0, Math.sin((i / 6) * TAU) * wide));
      const [top, low] = [v(0, tall), v(0, -tall * 0.8)];
      const threads = loom();
      const sides = ring.flatMap((p, i) => {
        const next = ring[(i + 1) % 6];
        for (const [x, y] of [[top, p], [low, p], [p, next]]) threads.line(1, (u) => x.clone().lerp(y, u), () => g, () => 1);
        return [top, next, p, low, p, next];
      });
      const geometry = new THREE.BufferGeometry().setFromPoints(sides);
      geometry.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(sides.length * 2), 2));
      geometry.computeVertexNormals();
      skin(o, geometry, GEM, true, 2);
      threads.hang(o);
      return o;
    };
    const middle = holder(c);
    const crystal = gem(middle, v(0, 0), 0.27, 0.58);
    const round = holder(c);
    for (let i = 0; i < 6; i++) gem(round, v(Math.cos((i / 6) * TAU) * 1.05, 0.05, Math.sin((i / 6) * TAU) * 0.95), 0.07, 0.17);
    moves.push((t) => {
      crystal.rotation.y = t * 0.8;
      round.rotation.set(0.3, -t * 0.35, 0.12, "XZY");
    });
    glow(middle, v(0, 0), 1.5, b, 1);
    const rays = loom();
    const hue = new THREE.Color();
    for (let i = 0; i < (small ? 90 : 200); i++) {
      const k = roll();
      const { r, g: green, b: blue } = hue.setHSL(lerp(0.02, 0.8, k), 1, 0.58);
      rays.line(12, (u) => v(0.1 + u * 2.4, (0.5 - k) * u * 1.4 + u * 0.3, 0.1), () => [r, green, blue], (u) => (small ? 1.1 : 0.6) * (1 - u) ** 1.8);
    }
    rays.hang(middle);
    moves.push((t) => (middle.rotation.z = Math.sin(t * 0.4) * 0.12));
    uniforms.source.value.copy(c);
  }

  // Light that circles her feet
  const swirl = new THREE.Group();
  const flat = new THREE.Group();
  flat.position.set(pose.foot, awake ? 0.35 : 0.15, 0);
  flat.scale.z = 0.85;
  flat.add(swirl);
  group.add(flat);
  const threads = loom();
  const many = small ? 220 : 560;
  for (let i = 0; i < many; i++) {
    const arm = ((i % 3) * TAU) / 3 + bell() * 0.6;
    const [turns, from, to] = [0.6 + roll() * 0.6, 0.25 + roll() * 0.5, (awake ? 3.4 : 2.6) * (0.55 + 0.45 * roll())];
    threads.line(
      small ? 16 : 26,
      (u) => {
        const [r, an] = [lerp(from, to, u), arm + u * 3.2 * turns];
        return v(Math.cos(an) * r, 0.1 * (1 - u), Math.sin(an) * r);
      },
      (u) => mix(g, u < 0.4 ? b : a, Math.min(1, u * 1.7)),
      (u) => (awake ? 0.24 : 0.12) * (small ? 1 : 1.2) * (1 - u) * smoothstep(u, 0, 0.12),
    );
  }
  threads.hang(swirl);
  moves.push((t) => (swirl.rotation.y = -t * (awake ? 0.22 : 0.07)));

  // Dust
  const [place, tone, way]: number[][] = [[], [], []];
  const grain = () => 0.03 + roll() ** 14 * 0.16;
  const mote = (p: THREE.Vector3, hue: Trio, power: number, climb: number) => {
    place.push(p.x, p.y, p.z);
    tone.push(hue[0] * power, hue[1] * power, hue[2] * power);
    way.push(grain(), roll(), roll() * TAU, climb);
  };
  for (let i = 0; i < (small ? 500 : 1300); i++) mote(v(bell() * 5, 0.3 + roll() * (awake ? 11 : 8), -1.5 - roll() * 4), mix(a, g, roll()), awake ? 0.6 : 0.3, 0);
  if (awake) for (let i = 0; i < (small ? 260 : 800); i++) mote(v(0, 0), mix(b, g, roll()), 0.9, Math.sqrt(roll()) + 0.01);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(place, 3));
  geometry.setAttribute("tone", new THREE.Float32BufferAttribute(tone, 3));
  geometry.setAttribute("way", new THREE.Float32BufferAttribute(way, 4));
  const motes = new THREE.Points(geometry, new THREE.ShaderMaterial({ ...ADD, uniforms, vertexShader: DUST_VERTEX, fragmentShader: DUST_FRAGMENT }));
  motes.renderOrder = 3;
  motes.frustumCulled = false;
  group.add(motes);

  const { at, size } = placeOf(who, awake);
  group.position.copy(at);
  group.scale.setScalar(size);
  return {
    group,
    show(k: number) {
      uniforms.shown.value = k;
      group.visible = k > 0.002;
    },
    update(time: number, eye: THREE.Vector3) {
      const t = time + key * 7.3;
      uniforms.time.value = t;
      // Asleep she breathes slowly and deeply.
      const breath = Math.sin(t * (awake ? 1.35 : 0.75));
      uniforms.breath.value = breath * (awake ? 0.035 : 0.06);
      hover.position.y = awake ? Math.sin(t * 0.62) * 0.16 : breath * 0.09;
      hover.rotation.z = awake ? Math.sin(t * 0.37) * 0.016 : 0;
      head.rotation.y = pose.turn[1] + (awake ? Math.sin(t * 0.31) * 0.07 : 0);
      const blink = (t * 0.23) % 1;
      uniforms.lid.value = blink < 0.035 ? Math.abs(blink / 0.0175 - 1) : 1;
      for (const move of moves) move(t);
      // Her face and her outline always show.
      group.rotation.y = Math.atan2(eye.x - at.x, eye.z - at.z);
    },
  };
}
const spot = new THREE.Vector3();

/** The dim pool of light under the trunk where they sleep. */
function createPool() {
  const light = NORNS.map((who) => new THREE.Vector4(...HUE[who][4], 0.12));
  const uniforms = { ...NOISE_UNIFORMS, time: { value: 0 }, beds: { value: NORNS.map((who) => new THREE.Vector2(placeOf(who, false).at.x, placeOf(who, false).at.z)) }, light: { value: light } };
  const material = new THREE.ShaderMaterial({
    ...ADD,
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: "varying vec2 p; void main() { p = vec2(position.x, -position.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec2 p; uniform float time; uniform vec2 beds[3]; uniform vec4 light[3]; ${NOISE}
      void main() {
        float edge = length(p / vec2(24.0, 13.0)), n = noise(vec3(p * 0.35, 1.0 + time * 0.05));
        float body = smoothstep(1.0, 0.72, edge + (n - 0.5) * 0.12);
        vec3 o = vec3(0.01, 0.09, 0.11) * body * (0.5 + n) + vec3(0.05, 0.25, 0.25) * exp(-pow((edge + (n - 0.5) * 0.05 - 0.93) * 26.0, 2.0));
        for (int i = 0; i < 3; i++) {
          float d = length((p - beds[i]) * vec2(1.0, 1.25));
          o += light[i].rgb * light[i].a * body * (exp(-d * 0.42) * 0.5 + pow(0.5 + 0.5 * sin(d * 4.2 + n * 2.0 - time * 0.6), 10.0) * exp(-d * 0.3) * 0.22);
        }
        gl_FragColor = vec4(o, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = POOL_Y;
  return { mesh, uniforms, light };
}

/** The spark she is while she flies between her bed and her root, and the trail behind it. */
const TRAIL = 40;
function createSpark(who: Who, px: THREE.IUniform<number>) {
  // From the bed half round the trunk, then out along her root.
  const a = footOf(NORNS.indexOf(who));
  const at = (turn: number, far: number, y: number) => v(Math.sin(a + turn) * far, y, Math.cos(a + turn) * far);
  const path = new THREE.CatmullRomCurve3([at(Math.PI, 10.5, POOL_Y + 2.5), at(2.5, 13, POOL_Y + 5), at(1.5, 15, GROUND - 1), at(0.6, 19, GROUND + 3), at(0.12, 32, GROUND + 2), at(0, 45, GROUND - 1), at(0, 54, GROUND - 0.8)], false, "centripetal");
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRAIL * 3), 3));
  geometry.setAttribute("back", new THREE.BufferAttribute(Float32Array.from({ length: TRAIL }, (_, i) => i / TRAIL), 1));
  const uniforms = { px, shown: { value: 0 }, tone: { value: v(...HUE[who][1]) }, core: { value: v(...HUE[who][2]) } };
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      ...ADD,
      uniforms,
      vertexShader: `attribute float back; uniform float px; varying float k;
        void main() { k = 1.0 - back; vec4 e = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * e; gl_PointSize = clamp((0.35 + 1.9 * k * k * k) * px / -e.z, 1.5, 120.0); }`,
      fragmentShader: `uniform vec3 tone; uniform vec3 core; uniform float shown; varying float k;
        void main() { float r = length(gl_PointCoord * 2.0 - 1.0); float f = max(0.0, 1.0 - r); gl_FragColor = vec4((tone * f * f * 0.5 + core * pow(f, 6.0)) * k * k * shown, 1.0); }`,
    }),
  );
  points.renderOrder = 5;
  points.frustumCulled = false;
  points.visible = false;
  const place = geometry.getAttribute("position");
  return {
    points,
    path,
    /** k: how far along the way from the bed. way: 1 on the way out, -1 on the way back. */
    fly(k: number, way: number, shown: number) {
      uniforms.shown.value = shown;
      points.visible = shown > 0.002;
      if (!points.visible) return;
      for (let i = 0; i < TRAIL; i++) {
        path.getPoint(clamp(k - (way * i * 0.2) / TRAIL, 0, 1), spot);
        place.setXYZ(i, spot.x, spot.y, spot.z);
      }
      place.needsUpdate = true;
    },
  };
}

/** Seconds from waking to work, and back. */
const FLIGHT = 5;

/** All three, under the tree. They come once their bodies are loaded. */
export function createNorns(small: boolean) {
  const group = new THREE.Group();
  group.visible = false;
  const px = { value: 900 };
  const pool = createPool();
  group.add(pool.mesh);
  const all = NORNS.map((who) => ({ who, awake: false, k: 0, spark: createSpark(who, px), figures: null as [ReturnType<typeof createFigure>, ReturnType<typeof createFigure>] | null }));
  for (const n of all) group.add(n.spark.points);
  let wanted = false;
  let there = false;
  let gone = false;
  /** Whoever is there before them sees them appear softly. */
  let seen = 0;
  const of = (who: Who) => all[NORNS.indexOf(who)];

  return {
    group,
    /** Brings them in: loads the bodies, and makes one figure at a time so that the picture never stops for long. */
    async load(finish: (made: THREE.Object3D) => Promise<unknown>) {
      const parts = await loadParts();
      for (const n of all) {
        const pair = [false, true].map((awake) => createFigure(n.who, awake, parts, px, small));
        for (const f of pair) await finish(f.group);
        if (gone) return;
        n.figures = [pair[0], pair[1]];
        group.add(pair[0].group, pair[1].group);
      }
      there = true;
    },
    /** They belong to one project. Without it nobody is under the tree. */
    show: (value: boolean) => void (wanted = value),
    here: () => wanted && there,
    /** Who works and who sleeps. */
    set(awake: Awake, atOnce: boolean) {
      for (const n of all) {
        n.awake = awake[n.who];
        if (atOnce || !there) n.k = Number(n.awake);
      }
    },
    awake: (who: Who) => of(who).awake,
    /** The middle of her, wherever she is just now, also on the way. */
    middle(who: Who, to: THREE.Vector3) {
      const { spark, k } = of(who);
      return spark.path.getPoint(clamp((k - 0.15) / 0.7, 0, 1), to).setY(to.y + smoothstep(k, 0.8, 1) * 0.6);
    },
    /** Where her name goes: over her head. */
    name(who: Who, to: THREE.Vector3) {
      return to.copy(placeOf(who, of(who).awake).at).setY(of(who).awake ? GROUND + 5.6 : POOL_Y + 6);
    },
    setHeight: (pixels: number) => void (px.value = pixels * 1.18),
    update(time: number, dt: number, eye: THREE.Vector3, visible: boolean, calm: boolean) {
      group.visible = visible && wanted && there;
      if (!there) return;
      pool.uniforms.time.value = time;
      if (group.visible) seen = calm ? 1 : Math.min(1, seen + dt / 1.2);
      for (const [i, n] of all.entries()) {
        const to = Number(n.awake);
        n.k = calm ? to : n.k + clamp(to - n.k, -dt / FLIGHT, dt / FLIGHT);
        if (!group.visible) continue;
        const [asleep, atWork] = n.figures!;
        asleep.show(seen * (1 - smoothstep(n.k, 0.02, 0.22)));
        atWork.show(seen * smoothstep(n.k, 0.78, 0.98));
        n.spark.fly(clamp((n.k - 0.12) / 0.74, 0, 1), to ? 1 : -1, smoothstep(n.k, 0.05, 0.16) * (1 - smoothstep(n.k, 0.84, 0.95)));
        pool.light[i].w = damp(pool.light[i].w, n.k < 0.2 ? 0.34 : 0.05, 2, dt);
        for (const f of n.figures!) if (f.group.visible) f.update(time, eye);
      }
    },
    dispose() {
      gone = true;
      group.traverse((o) => {
        const { geometry, material } = o as THREE.Mesh;
        geometry?.dispose();
        (material as THREE.Material | undefined)?.dispose();
      });
    },
  };
}
export type Norns = ReturnType<typeof createNorns>;

/** From somewhere outside the tree round it to a place in front of her, never through the trunk. */
export function wayRound(from: THREE.Vector3, to: THREE.Vector3) {
  const [a, b] = [Math.atan2(from.x, from.z), Math.atan2(to.x, to.z)];
  const turn = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  const [far, near] = [Math.hypot(from.x, from.z), Math.hypot(to.x, to.z)];
  return new THREE.CatmullRomCurve3(
    Array.from({ length: 9 }, (_, i) => {
      const k = i / 8;
      const r = lerp(far, near, k) + Math.sin(k * Math.PI) * 14 * Math.min(1, Math.abs(turn));
      return v(Math.sin(a + turn * k) * r, lerp(from.y, to.y, k ** 1.4), Math.cos(a + turn * k) * r);
    }),
    false,
    "centripetal",
  );
}
