import * as THREE from "three";
import { disposeAll } from "../dispose";
import { NOISE, NOISE_UNIFORMS } from "../noise";
import { PAINT, type Earth } from "./earths";

/** How many units one radius of the smaller earth is. */
const UNIT = 100;
const WIDE = 1024;
/** The simulated time, in its own unit. */
export const SMASH_END = 4.2;

/** Finds a piece at a moment between four kept ones. */
const PATH = `
  uniform highp sampler2D paths; uniform int first; uniform vec4 weigh; uniform mat3 frame; uniform vec3 meet; uniform float now;
  vec4 kept(int id, int key) { return texelFetch(paths, ivec2(id % ${WIDE}, key * ROWS + id / ${WIDE}), 0); }
  vec3 path(int id) {
    ivec4 k = clamp(ivec4(first - 1, first, first + 1, first + 2), 0, KEYS - 1);
    return kept(id, k.x).xyz * weigh.x + kept(id, k.y).xyz * weigh.y + kept(id, k.z).xyz * weigh.z + kept(id, k.w).xyz * weigh.w;
  }
  vec3 dice(float s) { return fract(sin(vec3(s * 12.98, s * 78.23, s * 37.71) + 1.0) * 43758.5) * 2.0 - 1.0; }
  mat3 triad(vec3 u, vec3 v) {
    vec3 x = normalize(u), z = normalize(cross(u, v) + vec3(0.0, 0.0, 1e-7));
    return mat3(x, cross(z, x), z);
  }`;
/** The colour of rock by its heat, from black to white. */
const GLOW = `vec3 glowing(float h) { return vec3(1.0, 0.2, 0.025) * smoothstep(0.08, 0.5, h) * 0.75 + vec3(1.0, 0.5, 0.13) * smoothstep(0.4, 0.85, h) * 1.1 + vec3(1.0, 0.85, 0.65) * smoothstep(0.75, 1.15, h) * 2.0; }`;

function read(text: string) {
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  let at = 0;
  const words = (n: number) => new Uint16Array(bytes.buffer, (at += n * 2) - n * 2, n);
  const small = (n: number) => bytes.subarray(at, (at += n));
  const [skinA, skinB, insideA, insideB, faces, keys] = words(6);
  const count = skinA + skinB + insideA + insideB;
  return { skinA, skinB, inside: insideA + insideB, count, keys, times: Array.from(words(keys), (t) => t / 10000), faces: words(faces * 3), paths: words(keys * count * 3), heat: small(count), when: small(count), plate: small(count), tear: small(count) };
}

/**
 * Two earths that break each other. How every piece moves was worked out beforehand by a
 * simulation of matter under pressure and gravity (see tools/smash); here the pieces are drawn,
 * the crust as slabs that carry the map of their earth, the inside as molten rock.
 */
export function createSmash(text: string, earths: [Earth, Earth], small: boolean) {
  const data = read(text);
  const { count, keys, times } = data;
  const rows = Math.ceil(count / WIDE);
  const texels = new Float32Array(WIDE * rows * keys * 4);
  const homes = new Float32Array(count * 3);
  for (let k = 0; k < keys; k++)
    for (let i = 0; i < count; i++) {
      const to = (k * rows * WIDE + i) * 4;
      for (let c = 0; c < 3; c++) texels[to + c] = (data.paths[(k * count + i) * 3 + c] / 65535 - 0.5) * 13;
      texels[to + 3] = k === 0 ? data.heat[i] / 255 : k === 1 ? (data.when[i] / 255) * SMASH_END : data.tear[i] === 255 ? 99 : (data.tear[i] / 255) * SMASH_END;
      if (!k) homes.set(texels.subarray(to, to + 3), i * 3);
    }
  const paths = new THREE.DataTexture(texels, WIDE, rows * keys, THREE.RGBAFormat, THREE.FloatType);
  paths.needsUpdate = true;
  const lookup = PATH.replace(/ROWS/g, String(rows)).replace(/KEYS/g, String(keys));

  const uniforms = {
    ...NOISE_UNIFORMS,
    paths: { value: paths },
    first: { value: 0 },
    weigh: { value: new THREE.Vector4(0, 1, 0, 0) },
    frame: { value: new THREE.Matrix3() },
    meet: { value: new THREE.Vector3() },
    now: { value: 0 },
    high: { value: 800 },
  };
  const group = new THREE.Group();
  const v = new THREE.Vector3();

  // The crust: round every piece of the surface a tile, whose corners it shares with its neighbours until it is torn off.
  const middles = [new THREE.Vector3(-1.0230227, 0, 0), new THREE.Vector3(1.3029988, 0, 0)];
  const girths = [1, 1.28];
  const crusts = earths.map((earth, which) => {
    const from = which ? data.skinA : 0;
    const upto = from + (which ? data.skinB : data.skinA);
    const round: number[][] = Array.from({ length: upto - from }, () => []);
    for (let f = 0; f < data.faces.length; f += 3) {
      const [a, b, c] = data.faces.subarray(f, f + 3);
      if (a < from || a >= upto) continue;
      round[a - from].push(a, b, c);
      round[b - from].push(b, c, a);
      round[c - from].push(c, a, b);
    }
    const [ids, spots, edges, index, holds]: number[][] = [[], [], [], [], []];
    const corner = new THREE.Vector3();
    const add = (triple: number[], weight: number, deep: number) => {
      corner.set(0, 0, 0);
      if (weight) for (const p of triple) corner.add(v.fromArray(homes, p * 3).sub(middles[which]));
      else corner.fromArray(homes, triple[0] * 3).sub(middles[which]);
      // Broken rock has no regular corners. The tiles that share one agree on where it is.
      const shared = triple[0] + triple[1] + triple[2];
      const odd = (k: number) => (((Math.sin(shared * k) * 43758.5) % 1) + 1) % 1;
      if (weight) corner.multiplyScalar(1 / 3).addScaledVector(v.set(odd(12.98) - 0.5, odd(78.23) - 0.5, odd(37.71) - 0.5), 0.075);
      corner.normalize().toArray(spots, spots.length);
      ids.push(...triple);
      const cut = weight && (data.plate[triple[0]] !== data.plate[triple[1]] || data.plate[triple[0]] !== data.plate[triple[2]] || data.plate[triple[1]] !== data.plate[triple[2]]);
      edges.push(weight, deep, cut ? 1 : 0);
      return ids.length / 3 - 1;
    };
    round.forEach((list) => {
      // The neighbours in order: each face ends where the next begins.
      const after = new Map<number, number[]>();
      for (let f = 0; f < list.length; f += 3) after.set(list[f + 1], list.slice(f, f + 3));
      const ring = [list.slice(0, 3)];
      while (ring.length < after.size) {
        const next = after.get(ring[ring.length - 1][2]);
        if (!next) break;
        ring.push(next);
      }
      const [, hold, other] = ring[0];
      const middle = add(ring[0], 0, 0);
      const top = ring.map((t) => add(t, 1, 0));
      const wall = ring.map((t) => add(t, 1, 0.001));
      const under = ring.map((t) => add(t, 1, 1));
      const base = add(ring[0], 0, 1);
      for (let i = middle; i <= base; i++) holds.push(hold, other);
      ring.forEach((_, i) => {
        const j = (i + 1) % ring.length;
        index.push(middle, top[i], top[j], wall[i], under[i], under[j], wall[i], under[j], wall[j], base, under[j], under[i]);
      });
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(spots, 3));
    g.setAttribute("ids", new THREE.Float32BufferAttribute(ids, 3));
    g.setAttribute("edge", new THREE.Float32BufferAttribute(edges, 3));
    g.setAttribute("hold", new THREE.Float32BufferAttribute(holds, 2));
    g.setIndex(index);
    const own = { ...earth.uniforms, ...uniforms, turn: { value: new THREE.Matrix3() }, middle: { value: middles[which] }, girth: { value: girths[which] } };
    const mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: own,
        side: THREE.DoubleSide,
        vertexShader: `
          attribute vec3 ids; attribute vec3 edge; attribute vec2 hold; uniform vec3 middle; uniform float girth;
          varying vec3 home; varying vec3 N; varying vec3 spot; varying vec3 look; varying float deep; varying float cut;
          ${lookup}
          void main() {
            ivec3 id = ivec3(ids + 0.5);
            vec3 A = path(id.x), B = path(id.y), C = path(id.z);
            vec3 a = kept(id.x, 0).xyz, b = kept(id.y, 0).xyz, c = kept(id.z, 0).xyz;
            float since = now - kept(id.x, 1).w;
            vec3 p = middle + position * girth;
            // How the tile as a whole has turned, by two of its neighbours
            int h1 = int(hold.x + 0.5), h2 = int(hold.y + 0.5);
            mat3 tumble = triad(path(h1) - A, path(h2) - A) * transpose(triad(kept(h1, 0).xyz - a, kept(h2, 0).xyz - a));
            float when = kept(id.x, 2).w;
            float torn = smoothstep(0.0, 0.06, now - when);
            // A corner stays where the tiles around it meet, for as long as they hold together.
            vec3 hangs = vec3(1.0, step(now, kept(id.y, 2).w), step(now, kept(id.z, 2).w)) * vec3(1.0, edge.xx);
            hangs.yz *= 1.0 - smoothstep(1.35, 1.8, vec2(length(A - B) / length(a - b), length(A - C) / length(a - c)));
            vec3 whole = p + ((A - a) * hangs.x + (B - b) * hangs.y + (C - c) * hangs.z) / (hangs.x + hangs.y + hangs.z);
            vec3 alone = A + tumble * (p - a) * (1.0 - 0.1 * torn);
            vec3 n = normalize(mix(position, tumble * position, smoothstep(0.0, 0.1, since)));
            float thick = 0.06 + 0.07 * fract(ids.x * 0.713);
            vec3 at = mix(whole, alone, torn) - n * edge.y * thick * (0.35 + 0.65 * smoothstep(0.0, 0.2, since));
            // Along the edges of the slabs the ground is pulled apart.
            at -= n * edge.z * (1.0 - step(0.5, edge.y)) * 0.014 * smoothstep(0.0, 0.3, since);
            vec4 w = vec4(meet + frame * at * ${UNIT}.0, 1.0);
            home = frame * position; N = frame * n; spot = w.xyz; deep = edge.y; cut = edge.z;
            // The shock crosses a tile smoothly.
            vec4 k0 = kept(id.x, 0), k1 = kept(id.y, 0), k2 = kept(id.z, 0);
            float mean = now - (kept(id.x, 1).w + kept(id.y, 1).w + kept(id.z, 1).w) / 3.0;
            look = edge.x > 0.5 ? vec3((k0.w + k1.w + k2.w) / 3.0, mean, torn) : vec3(k0.w, since, torn);
            gl_Position = projectionMatrix * viewMatrix * w;
          }`,
        fragmentShader: `
          varying vec3 home; varying vec3 N; varying vec3 spot; varying vec3 look; varying float deep; varying float cut;
          uniform mat3 turn;
          ${PAINT} ${GLOW}
          void main() {
            vec3 world = normalize(home), n = normalize(world * turn);
            float since = look.y, cool = exp(-max(0.0, since) * 0.55);
            float heat = look.x * smoothstep(-0.02, 0.05, since);
            vec3 up = normalize(N);
            if (deep > 0.0005 || !gl_FrontFacing) {
              // Broken edges: dark rock on top, molten below
              vec3 q = world * 21.0 + vec3(0.0, deep * 2.0, 0.0);
              float layer = noise(q) * 0.35 + noise(q.yzx * 2.7 + 3.0) * 0.35 + noise(q.zxy * 7.3) * 0.3;
              float bands = noise(vec3(deep * 7.0 + layer * 2.0, look.x * 9.0, 4.0));
              float hot = clamp(deep * 0.55 + (layer - 0.5) * 1.5 + heat * 0.3 - 0.05, 0.0, 1.0) * (0.12 + 0.88 * cool);
              vec3 rock = mix(vec3(0.13, 0.1, 0.085), vec3(0.055, 0.045, 0.045), bands) * (0.25 + layer * 1.3) * (0.12 + 2.3 * max(0.0, dot(normalize(up + (vec3(layer, bands, noise(q * 3.0)) - 0.5) * 1.1), sun)));
              gl_FragColor = vec4(rock + glowing(hot * hot * 1.1), 1.0);
              return;
            }
            float a = atan(n.z, -n.x) / 6.2831853;
            float b = 1.0 - acos(clamp(n.y, -1.0, 1.0)) / 3.1415927;
            // Two ways to count the longitude, so that no line shows where it starts again
            float other_ = fract(a);
            vec2 at = vec2(fwidth(a) < fwidth(other_) ? a : other_, b);
            vec3 east = normalize(cross(turn * vec3(0.0, 1.0, 0.0), world)), north = cross(world, east);
            float grain = noise(world * 17.0) * 0.6 + noise(world * 47.0) * 0.4;
            float front = since + (grain - 0.5) * 0.05;
            float passed = smoothstep(0.0, 0.16, front);
            vec3 c = paint(at, n, up, east, north, spot, world, 1.0 - passed * (0.55 + 0.4 * grain));
            // The shock runs over the ground: a white front, then burnt land with fire in the cracks.
            c = mix(c, c * (0.35 + 0.5 * grain) + vec3(0.02, 0.012, 0.008), passed * 0.75);
            c += vec3(1.0, 0.72, 0.45) * exp(-front * front * 1100.0) * 1.6 + vec3(1.0, 0.3, 0.06) * exp(-max(0.0, front) * 9.0) * step(0.0, front) * 0.9;
            float line = smoothstep(0.74, 0.97, cut + (noise(world * 31.0) - 0.5) * 0.5) + smoothstep(0.72, 0.9, texture2D(shape, at).a) * 0.7;
            c += glowing(min(1.0, line) * 0.95) * passed * (0.3 + 0.9 * cool);
            float melt_ = smoothstep(0.42, 0.95, heat * (0.75 + grain * 0.6));
            c = mix(c, glowing((0.25 + 0.8 * grain) * (0.35 + heat * 0.75) * (0.3 + 0.7 * cool)) + 0.01, melt_);
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    mesh.frustumCulled = false;
    group.add(mesh);
    return { mesh, own };
  });

  // The inside, and what is ground to gravel on the way
  const seeds: number[] = [];
  const skins = data.skinA + data.skinB;
  for (let i = 0; i < count; i++) {
    if (i >= skins) seeds.push(i, 0);
    for (let k = 1; k <= (small ? 1 : 5); k++) if (!small || i % 2) seeds.push(i, k);
  }
  const cloud = new THREE.BufferGeometry();
  cloud.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array((seeds.length / 2) * 3), 3));
  cloud.setAttribute("seed", new THREE.Float32BufferAttribute(seeds, 2));
  const rocks = new THREE.Points(
    cloud,
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, sun: earths[0].uniforms.sun },
      vertexShader: `
        attribute vec2 seed; uniform float high; varying vec3 look; varying float id; varying mat3 back;
        ${lookup}
        void main() {
          int i = int(seed.x + 0.5);
          float since = now - kept(i, 1).w, k = seed.y;
          bool skin = i < ${skins};
          id = fract(seed.x * 0.0137 + k * 0.29);
          vec3 r = dice(seed.x + k * 911.0);
          // Gravel spreads out from the piece that it came from.
          vec3 at = path(i) + r * (k > 0.5 ? 0.05 + max(0.0, since) * (0.1 + 0.28 * abs(r.y * r.x)) : 0.0);
          float size = k > 0.5 ? 0.007 + 0.05 * pow(abs(r.z), 5.0) : 0.07 + 0.045 * r.x * r.x;
          vec4 w = viewMatrix * vec4(meet + frame * at * ${UNIT}.0, 1.0);
          look = vec3(kept(i, 0).w, since, k > 0.5 ? 1.0 : 0.0);
          back = transpose(mat3(viewMatrix));
          gl_Position = projectionMatrix * w;
          gl_PointSize = min(high * 0.5, size * ${UNIT * 2}.0 * high * projectionMatrix[1][1] / -w.z);
          if (since < (k > 0.5 ? (skin ? 0.12 : 0.05) : -0.08) || w.z > -2.0 || gl_PointSize < 0.7) gl_Position = vec4(0.0, 0.0, 9.0, 1.0);
        }`,
      fragmentShader: `
        varying vec3 look; varying float id; varying mat3 back; uniform vec3 sun;
        ${NOISE} ${GLOW}
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          // A rock with a few flat sides, no two alike
          vec2 side = vec2(0.0);
          float r = length(p) * 0.8;
          for (int k = 0; k < 6; k++) {
            float f = float(k), a = (f + fract(id * (17.0 + f * 5.3))) * 1.0472 + id * 40.0, d = dot(p, vec2(cos(a), sin(a))) / (0.5 + 0.48 * fract(id * (71.0 + f * 13.7)));
            if (d > r) { r = d; side = vec2(cos(a), sin(a)); }
          }
          if (r > 1.0) discard;
          vec3 n = normalize(vec3(p.x + side.x * 0.8 * r, -p.y - side.y * 0.8 * r, sqrt(1.0 - r * r) + 0.25));
          vec3 q = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6) * vec3(p * 1.7, r) + id * 60.0;
          float big = noise(q), fine = noise(q.yzx * 2.3 + 5.0) * 0.6 + noise(q.zxy * 5.1) * 0.4;
          n = normalize(n + (vec3(big, fine, noise(q * 3.0)) - 0.5) * 0.7);
          float cool = exp(-max(0.0, look.y) * (look.z > 0.5 ? 1.1 : 0.5));
          float heat = (0.4 + look.x * 0.7) * cool;
          vec3 rock = vec3(0.12, 0.095, 0.08) * (0.4 + fine) * (0.1 + 2.4 * max(0.0, dot(back * n, sun)));
          // A dark skin forms where it cools first; the rest shines through.
          float crust = smoothstep(0.3, 0.7, big * 0.5 + fine * 0.5 + 0.12 - heat * 0.3);
          gl_FragColor = vec4(rock * (0.3 + 0.7 * crust) + glowing(heat * (1.15 - crust * 0.95)) * (0.5 + 0.5 * n.z), 1.0);
        }`,
    }),
  );
  rocks.frustumCulled = false;
  group.add(rocks);

  // Rock that has turned to fire and dust hangs between the pieces.
  const puffs: number[] = [];
  for (let i = skins; i < count; i += small ? 24 : 5) puffs.push(i, i % 7);
  const haze = new THREE.BufferGeometry();
  haze.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array((puffs.length / 2) * 3), 3));
  haze.setAttribute("seed", new THREE.Float32BufferAttribute(puffs, 2));
  const vapour = new THREE.Points(
    haze,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `
        attribute vec2 seed; uniform float high; varying vec3 look; varying float id;
        ${lookup}
        void main() {
          int i = int(seed.x + 0.5);
          float since = now - kept(i, 1).w;
          id = fract(seed.x * 0.0137);
          vec4 w = viewMatrix * vec4(meet + frame * (path(i) + dice(seed.x) * max(0.0, since) * 0.12) * ${UNIT}.0, 1.0);
          look = vec3(kept(i, 0).w, since, 0.0);
          gl_Position = projectionMatrix * w;
          gl_PointSize = min(high * 0.7, (0.2 + 0.34 * min(1.5, max(0.0, since))) * ${UNIT * 2}.0 * high * projectionMatrix[1][1] / -w.z);
          if (since < 0.02 || w.z > -30.0) gl_Position = vec4(0.0, 0.0, 9.0, 1.0);
        }`,
      fragmentShader: `
        varying vec3 look; varying float id;
        ${NOISE} ${GLOW}
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          vec3 q = vec3(p * 1.6, id * 70.0 + look.y * 0.3);
          float n = noise(q) * 0.5 + noise(q * 2.3 + 4.0) * 0.3 + noise(q * 5.1 + 9.0) * 0.2;
          float body = smoothstep(0.3, 0.75, n + 0.28 - r * 0.45) * smoothstep(1.0, 0.4, r) * smoothstep(0.02, 0.16, look.y);
          float heat = (0.3 + look.x * 0.55) * exp(-look.y * 0.75);
          gl_FragColor = vec4((glowing(heat + n * 0.25 - 0.08) * 0.3 + vec3(0.05, 0.036, 0.03) * n) * body * 0.5, body * 0.2);
        }`,
    }),
  );
  vapour.frustumCulled = false;
  vapour.renderOrder = 2;
  group.add(vapour);
  group.visible = false;

  return {
    group,
    /** Sets the scene: which way the simulation lies in the world, and where it happens. */
    lay(frame: THREE.Matrix3, meet: THREE.Vector3) {
      uniforms.frame.value.copy(frame);
      uniforms.meet.value.copy(meet);
    },
    resize: (high: number) => void (uniforms.high.value = high / 2),
    /** Shows the moment `t`, from 0, when they touch, to SMASH_END. */
    show(t: number) {
      const now = Math.min(t, SMASH_END - 0.001);
      uniforms.now.value = t;
      const i = Math.max(0, times.findLastIndex((k) => k <= now));
      // A smooth curve through moments that are not evenly spaced
      const [t0, t1, t2, t3] = [times[i - 1] ?? times[i] - 0.05, times[i], times[i + 1], times[i + 2] ?? times[i + 1] + 1];
      const h = t2 - t1;
      const s = (now - t1) / h;
      const a = (s * s * s - 2 * s * s + s) * h;
      const b = (s * s * s - s * s) * h;
      const from = 2 * s * s * s - 3 * s * s + 1;
      // Before the first moment they fly straight, which the first two moments already say.
      const [m0, m1] = i ? [a / (t2 - t0), b / (t3 - t1)] : [0, b / (t3 - t1)];
      const start = i ? 0 : a / h;
      uniforms.first.value = i;
      uniforms.weigh.value.set(-m0, from - m1 - start, 1 - from + m0 + start, m1);
      crusts.forEach((c, k) => {
        earths[k].group.updateMatrixWorld();
        c.own.turn.value.setFromMatrix4(earths[k].group.matrixWorld).multiplyScalar(1 / earths[k].uniforms.girth.value);
      });
    },
    dispose() {
      paths.dispose();
      disposeAll(group);
    },
  };
}
export type Smash = ReturnType<typeof createSmash>;
