import * as THREE from "three";
import { disposeAll } from "../dispose";
import { NOISE, NOISE_UNIFORMS } from "../noise";
import { createBlocks, createRubble, random, type Block } from "./facades";

/** How high the other city's streets hang, and the size of a block with its street. */
const TOP = 455;
const CELL = 52;
const ROAD = 13;
export const ROOF = 172;

const SEAM = `
  uniform float shock; uniform float close; uniform float flare;
  /** The burning line where the two worlds nearly touch. */
  vec3 seam(vec3 d) {
    float e = abs(d.y - 0.02);
    float az = atan(d.x, -d.z);
    float n = fbm(vec3(az * 3.0, d.y * 9.0, 2.0));
    vec3 c = vec3(1.0, 0.4, 0.13) * exp(-e * 6.5) * 1.1 + vec3(1.0, 0.75, 0.5) * exp(-e * 16.0) * (1.6 + 2.6 * close) * exp(-(az + 0.08) * (az + 0.08) * 3.0);
    return c * (0.35 + 0.9 * n) * (0.45 + 0.75 * shock) + vec3(0.03, 0.045, 0.085);
  }`;
const LIGHT = `
  ${SEAM}
  uniform float hang;
  vec3 lightOn(vec3 p, vec3 n) {
    vec3 l = normalize(vec3(30.0, ${TOP / 2}, -900.0) - p);
    float low = hang > 0.5 ? ${TOP}.0 - p.y : p.y;
    return vec3(1.0, 0.4, 0.13) * (pow(max(0.0, dot(n, l)), 0.7) * 2.3 * (0.4 + 0.6 * shock) + 0.05) + vec3(0.09, 0.14, 0.26) * (0.65 + 0.35 * n.y) + vec3(1.0, 0.5, 0.2) * exp(-low * 0.06) * 0.7 + vec3(0.7, 0.8, 1.1) * flare * 0.5;
  }
  vec3 air(vec3 c, vec3 p) {
    vec3 way = p - cameraPosition;
    float far = length(way);
    vec3 d = way / far;
    if (hang > 0.5) c = c * vec3(0.5, 0.72, 1.15) + vec3(0.004, 0.01, 0.026);
    float y = abs(p.y - ${TOP / 2}) / ${TOP / 2};
    float mist = noise(p * vec3(0.006, 0.011, 0.006) + 3.0) * smoothstep(0.75, 0.3, y);
    float fog = 1.0 - exp(-far * (0.0005 + 0.0011 * mist));
    return mix(c, mix(vec3(0.04, 0.06, 0.12), seam(vec3(d.x, clamp(d.y, -0.25, 0.3), d.z)) * 0.6, 0.06 + 0.94 * smoothstep(200.0, 1100.0, far)), fog);
  }`;

function town(seed: number, count: number, side: number): Block[] {
  const r = random(seed);
  const blocks: Block[] = [];
  const free = CELL - ROAD;
  for (let row = -1; blocks.length < count; row++)
    for (let c = -Math.min(side, 5 + row); c <= Math.min(side, 5 + row); c++) {
      // Streets run along the grid lines; the visitor stands over the middle of a block.
      const [x, z] = [c * CELL + CELL / 2, -row * CELL];
      const split = r() > 0.45;
      const cut = 0.35 + r() * 0.3;
      for (let k = 0; k < (split ? 2 : 1); k++) {
        const w = split ? free * (k ? 1 - cut : cut) - 1 : free;
        const cx = split ? x + (k ? free * (cut / 2) : -free * ((1 - cut) / 2)) : x;
        const near = Math.hypot(cx, z);
        const tall = 42 + r() ** 1.6 * (near < 70 ? 70 : near < 260 ? 150 : 125);
        const id = r();
        blocks.push({ at: [cx, 0, z], size: [w, tall, free], id });
        if (r() > 0.4) {
          const more = 8 + r() * 34;
          blocks.push({ at: [cx, tall, z], size: [w * 0.72, more, free * 0.7], id });
          blocks.push({ at: [cx + w * 0.1, tall + more, z], size: [0.7, 14 + r() * 24, 0.7], id, plain: true });
        } else blocks.push({ at: [cx - w * 0.15, tall, z + 4], size: [w * 0.3, 4, 7], id, plain: true });
      }
    }
  return blocks;
}

/** Finds, for every tower, how high it is where it meets the one that comes down on it. */
function match(low: Block[], high: Block[], x: number, z: number) {
  const tops = (blocks: Block[]) => {
    const all = new Map<number, { x: number; z: number; w: number; d: number; top: number; parts: Block[] }>();
    for (const b of blocks) {
      const last = [...all.values()].pop();
      if (b.at[1] === 0) all.set(all.size, { x: b.at[0], z: b.at[2], w: b.size[0] / 2, d: b.size[2] / 2, top: b.size[1], parts: [b] });
      else if (last) {
        last.parts.push(b);
        if (!b.plain) last.top = b.at[1] + b.size[1];
      }
    }
    return [...all.values()];
  };
  const [a, b] = [tops(low), tops(high)];
  const over = new Array(b.length).fill(0);
  for (const t of a) {
    let most = 0;
    b.forEach((o, i) => {
      if (Math.abs(o.x + x - t.x) > o.w + t.w || Math.abs(o.z + z - t.z) > o.d + t.d) return;
      most = Math.max(most, o.top);
      over[i] = Math.max(over[i], t.top);
    });
    // Both give way equally from the moment they touch.
    for (const p of t.parts) p.meets = (t.top + TOP - most) / 2;
  }
  b.forEach((o, i) => o.parts.forEach((p) => (p.meets = (o.top + TOP - over[i]) / 2)));
  return a;
}

/** Between two cities: one below, and one that hangs from the sky, upside down. */
export function createRoof(power: THREE.IUniform<number>, small: boolean) {
  const group = new THREE.Group();
  const uniforms = { shock: { value: 0 }, close: { value: 0 }, flare: { value: 0 }, flip: { value: 1 }, hang: { value: 0 }, time: { value: 0 }, pull: { value: 0 }, sink: { value: 0 }, power };
  const above = { ...uniforms, flip: { value: -1 }, hang: { value: 1 } };
  const [count, side] = small ? [900, 7] : [1500, 13];

  const roads = (u: typeof uniforms) =>
    new THREE.Mesh(
      new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2).translate(0, 0, -780),
      new THREE.ShaderMaterial({
        uniforms: { ...NOISE_UNIFORMS, ...u },
        vertexShader: `varying vec3 spot; varying vec2 own; void main() { own = position.xz; vec4 w = modelMatrix * vec4(position, 1.0); spot = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `
          varying vec3 spot; varying vec2 own; uniform float time; uniform float power;
          ${NOISE} ${LIGHT}
          float pick(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
          void main() {
            // Streets along z lie at multiples of ${CELL}; streets across lie half a block further.
            vec2 a = vec2(own.x, own.y + ${CELL / 2}.0);
            vec2 to = a - floor(a / ${CELL}.0 + 0.5) * ${CELL}.0;
            bool along = abs(to.x) < ${ROAD / 2};
            vec2 q = along ? vec2(to.x, own.y) : vec2(to.y, own.x);
            vec3 c = vec3(0.03) * lightOn(spot, vec3(0.0, hang > 0.5 ? -1.0 : 1.0, 0.0));
            if (along || abs(to.y) < ${ROAD / 2}) {
              float far = length(spot - cameraPosition);
              float line = floor(q.x / 3.1);
              float dir = line < 0.0 ? 1.0 : -1.0;
              float move = q.y + dir * time * (1.5 + pick(vec2(line, 4.0)) * 2.0);
              vec2 cell = vec2(line, floor(move / 9.0));
              vec2 g = vec2(abs(fract(q.x / 3.1) - 0.5) * 3.1 - 0.7, (fract(move / 9.0) - 0.5) * 9.0);
              float size = 0.45 + far * 0.0022;
              c += (line < 0.0 ? vec3(1.0, 0.07, 0.03) : vec3(1.0, 0.85, 0.6)) * step(0.35, pick(cell)) * smoothstep(size, size * 0.2, length(g)) * 2.6;
              vec2 lamp = vec2(abs(q.x) - 5.6, mod(q.y, 17.0) - 8.5);
              c += vec3(1.0, 0.52, 0.2) * (exp(-dot(lamp, lamp) * 0.05) * 0.9 + 0.09) * (0.4 + 0.6 * power);
            }
            gl_FragColor = vec4(air(c, spot), 1.0);
          }`,
      }),
    );

  const [below, over] = [town(97, count, side), town(1213, count, side)];
  const towers = match(below, over, -19, 21);
  const lower = new THREE.Group();
  lower.add(createBlocks(below, uniforms, LIGHT), roads(uniforms));
  const upper = new THREE.Group();
  upper.add(createBlocks(over, above, LIGHT), roads(above));
  upper.scale.y = -1;
  upper.position.set(-19, TOP, 21);
  group.add(lower, upper);

  // The roof under the visitor's feet
  const own: Block[] = [
    { at: [0, 150, 12], size: [90, 19.6, 26.6], id: 0.4 },
    { at: [0, 169.6, -1.45], size: [90, 0.95, 0.5], id: 0.6 },
    { at: [6.4, 169.6, 2.2], size: [2.6, 1.5, 1.8], id: 0.2 },
    { at: [6.4, 171.1, 2.2], size: [0.9, 0.35, 0.9], id: 0.2 },
    { at: [-7.4, 169.6, -0.6], size: [0.09, 7.4, 0.09], id: 0.2 },
    { at: [-7.4, 175.3, -0.6], size: [1.7, 0.05, 0.05], id: 0.2 },
    { at: [-7.4, 176.1, -0.6], size: [1.2, 0.05, 0.05], id: 0.2 },
  ].map((b) => ({ ...b, plain: true }) as Block);
  group.add(createBlocks(own, uniforms, LIGHT));

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1500, 48, 24),
    new THREE.ShaderMaterial({
      uniforms: { ...NOISE_UNIFORMS, ...uniforms },
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 way; ${NOISE} ${SEAM} void main() { gl_FragColor = vec4(seam(normalize(way)), 1.0); }`,
    }),
  );
  sky.position.y = ROOF;
  sky.renderOrder = -1;
  group.add(sky);

  // Lightning from one city to the other
  const bolts = [
    { x: -150, z: -330, seed: 3 },
    { x: 118, z: -270, seed: 8 },
    { x: 34, z: -560, seed: 5 },
    { x: -40, z: -420, seed: 11 },
  ].map(({ x, z, seed }) => {
    const u = { ...NOISE_UNIFORMS, glow: { value: 0 }, seed: { value: seed }, thin: { value: 1 } };
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(190, 300),
      new THREE.ShaderMaterial({
        uniforms: u,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          varying vec2 at; uniform float glow; uniform float seed;
          ${NOISE}
          float bend(float y, float s) { return (noise(vec3(y * 5.0, s, 0.5)) - 0.5) * 0.34 + (noise(vec3(y * 17.0, s, 4.5)) - 0.5) * 0.12 + (noise(vec3(y * 53.0, s, 9.5)) - 0.5) * 0.035; }
          void main() {
            float hold = sin(clamp(at.y, 0.0, 1.0) * 3.1416);
            float x = at.x - 0.5;
            float d = abs(x - bend(at.y, seed) * (0.4 + 0.6 * hold));
            float c = 0.0016 / (d + 0.0012) + exp(-d * 24.0) * 0.18;
            // Branches leave the main stroke on their way down.
            for (int i = 0; i < 3; i++) {
              float f = 0.35 + 0.2 * float(i), k = (f - at.y) / 0.22;
              if (k < 0.0 || k > 1.0) continue;
              float o = bend(f, seed) * (0.4 + 0.6 * sin(f * 3.1416)) + (mod(float(i), 2.0) * 2.0 - 1.0) * k * 0.17 + bend(at.y, seed + 20.0 + float(i)) * 0.4 - bend(f, seed + 20.0 + float(i)) * 0.4;
              c += 0.0006 / (abs(x - o) + 0.0009) * (1.0 - k);
            }
            c *= smoothstep(0.0, 0.04, at.y) * smoothstep(1.0, 0.96, at.y) * smoothstep(0.5, 0.3, abs(x));
            gl_FragColor = vec4(vec3(0.62, 0.74, 1.0) * c * glow * 1.7, 1.0);
          }`,
      }),
    );
    mesh.position.set(x, TOP / 2 - 5, z);
    mesh.visible = false;
    mesh.renderOrder = 2;
    group.add(mesh);
    return { mesh, u, since: 9 };
  });

  group.add(
    createRubble(small ? 60 : 170, 330, (a) => {
      const far = 40 + a() * 420;
      return { at: [(a() - 0.5) * far * 1.7, 60, -far], size: 0.7 + a() ** 4 * (2 + far * 0.02) };
    }, uniforms, LIGHT),
  );

  // What breaks off: pieces of wall and floor, each let go when the break reaches the place where it was
  const pieces = small ? 520 : 2600;
  const near = towers.filter((t) => t.z < -8 && t.z > -430 && Math.abs(t.x) < 40 - t.z * 1.1);
  const r = random(733);
  const slab = new THREE.BoxGeometry(1, 1, 1);
  const from = new Float32Array(pieces * 4);
  const rubble = new THREE.InstancedMesh(
    slab,
    new THREE.ShaderMaterial({
      uniforms: { ...NOISE_UNIFORMS, ...uniforms },
      vertexShader: `
        attribute vec4 from; uniform float sink; uniform float speed; varying vec3 n; varying vec3 spot; varying vec3 own; varying float id; varying float age;
        void main() {
          // from: the depth at which it breaks off, a number of its own, and the way it goes
          age = (sink - from.x) / speed;
          id = from.y;
          float s = max(0.0, age), a = s * (0.8 + id * 3.0) + id * 9.0;
          mat3 spin = mat3(cos(a), sin(a), 0.0, -sin(a), cos(a), 0.0, 0.0, 0.0, 1.0) * mat3(1.0, 0.0, 0.0, 0.0, cos(a * 0.6), sin(a * 0.6), 0.0, -sin(a * 0.6), cos(a * 0.6));
          vec3 size = vec3(instanceMatrix[0].x, instanceMatrix[1].y, instanceMatrix[2].z);
          vec3 p = position * size;
          p += sin(p.yzx * 1.7 + id * 40.0) * size.y * 0.12;
          vec3 go = vec3(from.z, 9.0 + 16.0 * fract(id * 7.3), from.w);
          vec4 w = modelMatrix * vec4(spin * p + instanceMatrix[3].xyz + go * s - vec3(0.0, 15.0, 0.0) * s * s, 1.0);
          n = spin * normal; own = position * size; spot = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
          if (age < 0.0) gl_Position = vec4(0.0, 0.0, 9.0, 1.0);
        }`,
      fragmentShader: `
        varying vec3 n; varying vec3 spot; varying vec3 own; varying float id; varying float age;
        ${NOISE} ${LIGHT}
        void main() {
          float g = noise(own * 0.9 + id * 60.0) * 0.6 + noise(own * 3.3) * 0.4;
          vec3 stone = mix(vec3(0.16, 0.14, 0.125), vec3(0.09, 0.1, 0.115), step(0.5, fract(id * 3.7))) * (0.4 + g);
          // Some still have a row of windows.
          vec2 f = fract(own.xy / vec2(2.4, 3.2));
          float glass = step(0.6, fract(id * 11.3)) * step(0.5, abs(n.z)) * step(0.2, f.x) * step(f.x, 0.8) * step(0.25, f.y) * step(f.y, 0.8);
          stone *= 1.0 - 0.8 * glass;
          vec3 c = stone * lightOn(spot, normalize(n));
          // Still burning along the cracks
          float crack = 1.0 - smoothstep(0.0, 0.07, abs(noise(own * 1.3 + id * 20.0) - 0.5));
          c += vec3(1.0, 0.3, 0.06) * crack * smoothstep(0.4, 0.7, g) * exp(-age * 1.6) * 1.5;
          gl_FragColor = vec4(air(c, spot), 1.0);
        }`,
    }),
    pieces,
  );
  const puffs = small ? 90 : 300;
  const puff = new Float32Array(puffs * 4);
  const spots = new Float32Array(puffs * 3);
  const m = new THREE.Matrix4();
  /** A point on the outside of a tower, in the part that will be lost. */
  const pick = (to: Float32Array, i: number, deep: number) => {
    const t = near[Math.floor(r() ** 1.5 * near.length)];
    const meets = t.parts[0].meets ?? 1e5;
    const face = r();
    const [u, w] = face < 0.5 ? [r() * 2 - 1, r() > 0.25 ? 1 : -1] : [r() > 0.5 ? 1 : -1, r() * 2 - 1];
    const lost = 2 * (r() * deep);
    const y = meets - lost / 2;
    to.set([lost + 3 * r(), r(), (r() - 0.5) * 26 + u * 9, (r() - 0.35) * 26 + w * 9], i * 4);
    return [t.x + u * t.w, y, t.z + w * t.d] as const;
  };
  for (let i = 0; i < pieces; i++) {
    const at = pick(from, i, 85);
    const s = 0.7 + r() ** 4 * 7;
    rubble.setMatrixAt(i, m.makeScale(s * (0.8 + r()), s * (0.3 + r() * 0.6), s * (0.6 + r())).setPosition(...at));
  }
  for (let i = 0; i < puffs; i++) spots.set(pick(puff, i, 85), i * 3);
  slab.setAttribute("from", new THREE.InstancedBufferAttribute(from, 4));
  rubble.frustumCulled = false;
  const dustShape = new THREE.InstancedBufferGeometry();
  dustShape.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  dustShape.setIndex([0, 1, 2, 0, 2, 3]);
  dustShape.setAttribute("spot0", new THREE.InstancedBufferAttribute(spots, 3));
  dustShape.setAttribute("from", new THREE.InstancedBufferAttribute(puff, 4));
  dustShape.instanceCount = puffs;
  const crashUniforms = { speed: { value: 40 } };
  Object.assign((rubble.material as THREE.ShaderMaterial).uniforms, crashUniforms);
  const dust = new THREE.Mesh(
    dustShape,
    new THREE.ShaderMaterial({
      uniforms: { ...NOISE_UNIFORMS, ...uniforms, ...crashUniforms },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec3 spot0; attribute vec4 from; uniform float sink; uniform float speed; varying vec2 at; varying float age; varying float id; varying vec3 spot;
        void main() {
          age = (sink - from.x) / speed; id = from.y; at = position.xy;
          float s = max(0.0, age);
          vec3 p = spot0 + vec3(from.z, 3.0, from.w) * 0.5 * (1.0 - exp(-s * 1.2));
          spot = p;
          vec4 v = viewMatrix * vec4(p, 1.0);
          v.xy += position.xy * (5.0 + 26.0 * (1.0 - exp(-s * 1.1))) * (0.6 + 0.8 * id);
          gl_Position = projectionMatrix * v;
          if (age < 0.0 || v.z > -14.0) gl_Position = vec4(0.0, 0.0, 9.0, 1.0);
        }`,
      fragmentShader: `
        varying vec2 at; varying float age; varying float id; varying vec3 spot;
        ${NOISE} ${LIGHT}
        void main() {
          float d = length(at);
          vec3 q = vec3(at * 1.5, id * 50.0 + age * 0.35);
          float n = noise(q) * 0.5 + noise(q * 2.2 + 3.0) * 0.3 + noise(q * 4.9 + 7.0) * 0.2;
          float body = smoothstep(0.32, 0.72, n + 0.3 - d * 0.5) * smoothstep(1.0, 0.5, d);
          float fire = exp(-age * 2.6) * smoothstep(0.35, 0.75, n + 0.15 - d * 0.3);
          vec3 c = vec3(0.085, 0.078, 0.078) * (0.5 + n) * (0.7 + 0.5 * at.y) + vec3(0.5, 0.17, 0.045) * shock * 0.16 * (1.0 - at.y * 0.5);
          c = air(c, spot) + (vec3(1.0, 0.28, 0.05) * fire + vec3(1.0, 0.65, 0.3) * fire * fire) * 2.4;
          gl_FragColor = vec4(c, body * min(0.8, 0.45 + fire) * smoothstep(5.0, 2.0, age));
        }`,
    }),
  );
  dust.frustumCulled = false;
  dust.renderOrder = 3;
  group.add(rubble, dust);

  let last = 0;
  return {
    group,
    strike() {
      const b = bolts[Math.floor(Math.random() * bolts.length)];
      b.since = 0;
      b.u.seed.value = Math.random() * 60;
    },
    /** `near` runs from 0 to 1 over the whole countdown; `crash` counts the seconds since the cities touched, or is negative. */
    update(time: number, near: number, strength: number, crash: number) {
      const k = THREE.MathUtils.clamp((near - 0.4) / 0.6, 0, 1);
      const dt = Math.min(0.1, Math.max(0, time - last));
      last = time;
      uniforms.time.value = time;
      uniforms.shock.value = strength * (0.5 + 0.5 * k);
      uniforms.close.value = k * strength;
      uniforms.pull.value = strength * (0.5 + 0.5 * k);
      const [slow, fast] = [14, 21];
      const s = Math.max(0, crash);
      // Faster and faster, with a jolt whenever a row of towers gives way
      const sink = slow * s + (fast * s * s) / 2 + Math.sin(s * 9) * 1.2 * Math.min(1, s);
      uniforms.sink.value = crash > 0 ? sink + 0.01 : -1000;
      crashUniforms.speed.value = slow + fast * s * 0.6;
      rubble.visible = dust.visible = crash > 0;
      upper.position.y = TOP + 26 * (1 - k * strength) * (crash > 0 ? Math.max(0, 1 - crash * 1.5) : 1) - (crash > 0 ? sink : 0);
      let flare = 0;
      for (const b of bolts) {
        b.since += dt;
        const glow = b.since < 0.6 ? Math.exp(-b.since * 6) * (Math.sin(b.since * 70) > -0.3 ? 1 : 0.25) : 0;
        b.u.glow.value = glow;
        b.mesh.visible = glow > 0.02;
        flare = Math.max(flare, glow);
      }
      uniforms.flare.value = flare * 0.45;
    },
    dispose: () => disposeAll(group),
  };
}
