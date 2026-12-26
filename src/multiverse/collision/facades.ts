import * as THREE from "three";
import { NOISE, NOISE_UNIFORMS } from "../noise";

/**
 * Windows with rooms behind them. A facade is measured in metres from its lower
 * corner, and its number decides everything about it, so that the wet road can
 * work out what it mirrors without drawing the street twice.
 */
export const WINDOWS = `
  float h3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973) + 0.13); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  vec3 bulb(float k) { return k > 0.76 ? vec3(0.62, 0.8, 1.0) : k > 0.1 ? vec3(1.0, 0.62, 0.29) : vec3(0.5, 0.68, 1.3); }
  /** Which window a point is in, where in it, and how large it is. The last number says whether there is glass. */
  float window_(vec2 m, float id, out vec2 cell, out vec2 in_, out vec2 pane, out bool shop) {
    float kind = floor(fract(id * 7.31) * 4.0);
    shop = m.y < 4.4;
    pane = kind < 1.0 ? vec2(2.6, 3.4) : kind < 2.0 ? vec2(1.75, 3.6) : kind < 3.0 ? vec2(3.0, 3.3) : vec2(2.15, 3.5);
    vec2 frame = kind < 1.0 ? vec2(0.2) : kind < 2.0 ? vec2(0.06, 0.12) : kind < 3.0 ? vec2(0.26, 0.23) : vec2(0.18, 0.2);
    if (shop) { pane = vec2(5.0, 4.4); frame = vec2(0.05, 0.13); }
    vec2 g = shop ? m / pane : vec2(m.x, m.y - 5.0) / pane;
    cell = floor(g); in_ = fract(g);
    if (shop) cell.y = -3.0;
    vec2 e = min(in_, 1.0 - in_);
    return step(frame.x, e.x) * step(frame.y, e.y) * (kind == 1.0 ? 1.0 : step(0.022, abs(in_.x - 0.5)));
  }
  float isLit(vec2 cell, float id, bool shop, float power) {
    float busy = h3(vec3(cell.y, id * 91.0, 5.0));
    return step(1.0 - (shop ? 0.66 : 0.1 + 0.4 * busy * busy) * power, h3(vec3(cell, id * 57.0)));
  }
  vec3 neon(vec2 m, float id) {
    float s = h3(vec3(floor(m.x / 5.0), id * 71.0, 9.0));
    vec2 f = vec2(fract(m.x / 5.0), m.y);
    return s < 0.45 ? vec3(0.0) : (s > 0.8 ? vec3(1.0, 0.1, 0.2) : s > 0.62 ? vec3(0.08, 0.7, 1.0) : vec3(1.0, 0.58, 0.2)) * step(0.12, f.x) * step(f.x, 0.88) * step(3.86, f.y) * step(f.y, 4.3);
  }
  /** The same wall, seen blurred in water. */
  vec3 wallGlow(vec2 m, float id, float power) {
    vec2 cell, in_, pane; bool shop;
    float glass = window_(m, id, cell, in_, pane, shop);
    float k = h3(vec3(cell, id * 33.0));
    return bulb(k) * vec3(0.55, 0.5, 0.42) * glass * isLit(cell, id, shop, power) * (0.5 + k) * 1.5 + neon(m, id) * 2.4 * power;
  }`;

/** What every building needs to know about the light around it. Each view fills in \`ambient\`, \`lights\` and \`air\`. */
const VERTEX = `
  attribute vec3 own; uniform float sink;
  varying vec3 local; varying vec3 size; varying vec3 n; varying vec3 spot; varying vec2 about; varying float broken;
  void main() {
    size = vec3(instanceMatrix[0].x, instanceMatrix[1].y, instanceMatrix[2].z);
    vec3 p = position;
    vec3 foot = instanceMatrix[3].xyz;
    // Where the other city has come through, a tower ends: at a slant, never flat.
    float corner = fract(sin(dot(foot.xz + position.xz * 7.0, vec2(12.99, 78.23))) * 43758.5);
    broken = own.z - sink * 0.5 + (corner - 0.5) * 11.0;
    float left = clamp((broken - foot.y) / size.y, 0.0, 1.0);
    p.y = min(p.y, left);
    local = (p + vec3(0.5, 0.0, 0.5)) * size;
    n = normal; about = own.xy;
    broken -= foot.y;
    // What stands leans before it goes.
    float lean = smoothstep(0.0, 60.0, sink * 0.5 + 30.0 - (own.z - 170.0) - 60.0 * fract(own.x * 7.7)) * smoothstep(0.0, 170.0, sink);
    vec4 q = instanceMatrix * vec4(p, 1.0);
    q.xz += (fract(own.x * vec2(31.7, 57.3)) - 0.5) * lean * q.y * 0.16;
    vec4 w = modelMatrix * q;
    spot = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

export interface Block {
  /** The middle of its foot, its size, and its number. Plain blocks have no windows. */
  at: [number, number, number];
  size: [number, number, number];
  id: number;
  plain?: boolean;
  /** How high the tower is when the two cities first touch at this place. */
  meets?: number;
}

/**
 * Many buildings in one draw. `light` is GLSL with two functions of a view:
 * vec3 lightOn(vec3 spot, vec3 n) and vec3 air(vec3 c, vec3 spot).
 */
export function createBlocks(blocks: Block[], uniforms: Record<string, THREE.IUniform>, light: string) {
  const material = new THREE.ShaderMaterial({
    uniforms: { ...NOISE_UNIFORMS, sink: { value: 0 }, ...uniforms },
    vertexShader: VERTEX,
    fragmentShader: `
      varying vec3 local; varying vec3 size; varying vec3 n; varying vec3 spot; varying vec2 about; varying float broken;
      uniform float power; uniform float flip;
      ${NOISE} ${WINDOWS} ${light}
      void main() {
        float id = about.x;
        bool side = abs(n.x) > 0.5;
        vec3 way = normalize(spot - cameraPosition);
        vec3 out_ = vec3(n.x, n.y * flip, n.z);
        float kind = floor(fract(id * 7.31) * 4.0);
        vec3 stone = kind < 1.0 ? vec3(0.23, 0.2, 0.17) : kind < 2.0 ? vec3(0.1, 0.115, 0.13) : kind < 3.0 ? vec3(0.27, 0.165, 0.115) : vec3(0.17, 0.17, 0.176);
        float along = side ? local.z : local.x;
        float grain = noise(vec3(local.x * 0.5, local.y * 0.17, local.z * 0.5) + id * 40.0) * 0.6 + noise(local * 2.6) * 0.4;
        stone *= (0.5 + grain) * (0.7 + 0.6 * noise(vec3(along * 1.5, local.y * 0.09, id * 50.0)));
        vec3 c;
        if (about.y > 0.5 || abs(n.y) > 0.5) c = stone * 0.7 * lightOn(spot, out_);
        else {
          vec2 cell, in_, pane; bool shop;
          vec2 m = vec2(along, local.y);
          float glass = window_(m, id, cell, in_, pane, shop);
          vec2 fine = fwidth(m) / pane;
          float blur = smoothstep(0.25, 0.8, max(fine.x, fine.y));
          vec3 wall = stone * lightOn(spot, out_);
          vec3 lit = vec3(0.0);
          float k = h3(vec3(cell, id * 33.0));
          if (glass > 0.5) {
            float on = isLit(cell, id, shop, power);
            vec3 dir = side ? vec3(way.z, way.y * flip, abs(way.x)) : vec3(way.x, way.y * flip, abs(way.z));
            vec3 o = vec3(in_ * pane, 0.0), room = vec3(pane, 4.2);
            vec3 t = max(-o / dir, (room - o) / dir);
            float d = min(t.x, min(t.y, t.z));
            vec3 w = o + dir * d;
            vec3 look = vec3(0.55, 0.5, 0.42);
            if (d == t.y) look = dir.y > 0.0 ? vec3(1.3) : vec3(0.2, 0.13, 0.08);
            else if (d == t.z) {
              // Shelves in the shops, furniture and pictures upstairs
              vec2 s = floor(w.xy / vec2(0.36, 0.62));
              look *= shop ? (0.3 + 0.75 * h3(vec3(s, k * 55.0))) * step(0.12, fract(w.y / 0.62)) + 0.12 : 0.8 + 0.6 * noise(vec3(w.xy * 1.3, k * 90.0)) * step(w.y, 2.0);
            }
            float blind = step(in_.y, 1.2 * h3(vec3(cell, id * 3.0)));
            lit = bulb(k) * on * (look * (0.35 + 1.1 * k) * mix(0.35, 1.0, blind) * (shop ? 1.0 : 1.25) + 2.2 * exp(-length(w - vec3(pane.x * 0.5, pane.y - 0.5, 2.0)) * 1.6));
            float edge = pow(1.0 - abs(dot(way, n)), 5.0);
            wall = lightOn(spot, reflect(way, out_)) * (0.03 + 0.4 * edge);
          }
          c = mix(wall + lit, stone * lightOn(spot, out_) * 0.8 + bulb(0.4) * 0.055 * power, blur) + neon(m, id) * 1.5 * power;
        }
        // Near the break: soot, bare floors and fire
        float under = broken - local.y;
        if (under < 26.0) {
          float rough = noise(local * vec3(0.5, 0.9, 0.5) + id * 30.0) * 0.6 + noise(local * 1.9) * 0.4;
          float soot = smoothstep(26.0, 3.0, under + rough * 9.0);
          c *= 1.0 - 0.85 * soot;
          vec3 q = local * 0.7 + id * 9.0;
          float seam = noise(q) * 0.5 + noise(q.zxy * 2.3) * 0.3 + noise(q.yzx * 5.7) * 0.2;
          float burns = smoothstep(8.0, 0.0, under + (rough - 0.4) * 14.0) * smoothstep(0.035, 0.0, abs(seam - 0.5)) * smoothstep(0.42, 0.7, noise(local * 0.13 + id)) * 0.8;
          c += (vec3(1.0, 0.25, 0.04) + vec3(0.5, 0.35, 0.1) * burns) * burns * 2.6;
        }
        gl_FragColor = vec4(air(c, spot), 1.0);
      }`,
  });
  const shape = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const own = new Float32Array(blocks.length * 3);
  const mesh = new THREE.InstancedMesh(shape, material, blocks.length);
  const m = new THREE.Matrix4();
  blocks.forEach((b, i) => {
    m.makeScale(...b.size).setPosition(...b.at);
    mesh.setMatrixAt(i, m);
    own.set([b.id, b.plain ? 1 : 0, b.meets ?? 1e5], i * 3);
  });
  shape.setAttribute("own", new THREE.InstancedBufferAttribute(own, 3));
  mesh.frustumCulled = false;
  return mesh;
}

/** A repeatable row of random numbers. */
export function random(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Stone that comes loose and floats up. `where` places one piece, and `rise` is how high it goes. */
export function createRubble(count: number, rise: number, where: (r: () => number) => { at: [number, number, number]; size: number }, uniforms: Record<string, THREE.IUniform>, light: string) {
  const r = random(41);
  const shape = new THREE.IcosahedronGeometry(1, 2);
  const mesh = new THREE.InstancedMesh(
    shape,
    new THREE.ShaderMaterial({
      uniforms: { ...NOISE_UNIFORMS, ...uniforms },
      vertexShader: `
        uniform float time; uniform float pull; varying vec3 n; varying vec3 spot; varying vec3 own;
        ${NOISE}
        float bump(vec3 p, float id) { return 1.0 + (noise(p * 1.3 + id * 50.0) - 0.5) * 1.1 + (noise(p * 3.1 + id * 9.0) - 0.5) * 0.45; }
        void main() {
          vec3 home = instanceMatrix[3].xyz;
          float id = fract(sin(dot(home.xz, vec2(3.17, 7.31))) * 971.3);
          float up = fract(id + time * (0.008 + id * 0.014));
          float a = time * (0.1 + id * 0.35) + id * 50.0;
          mat3 spin = mat3(cos(a), sin(a), 0.0, -sin(a), cos(a), 0.0, 0.0, 0.0, 1.0) * mat3(1.0, 0.0, 0.0, 0.0, cos(a * 0.7), sin(a * 0.7), 0.0, -sin(a * 0.7), cos(a * 0.7));
          float grow = smoothstep(id * 0.7, id * 0.7 + 0.2, pull) * smoothstep(0.0, 0.05, up) * smoothstep(1.0, 0.85, up);
          vec3 s = normalize(position);
          vec3 t = normalize(cross(s, vec3(0.31, 0.9, 0.2))), b = cross(s, t);
          float h = bump(s, id);
          vec3 p1 = normalize(s + t * 0.12), p2 = normalize(s + b * 0.12);
          n = spin * normalize(cross(p1 * bump(p1, id) - s * h, p2 * bump(p2, id) - s * h));
          n *= sign(dot(n, spin * s));
          own = s * 2.0 + id * 9.0;
          vec4 w = modelMatrix * vec4(spin * (s * h) * instanceMatrix[0].x * grow + home + vec3(0.0, up * ${rise.toFixed(1)}, 0.0), 1.0);
          spot = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        varying vec3 n; varying vec3 spot; varying vec3 own;
        ${NOISE} ${light}
        void main() {
          vec3 stone = vec3(0.12, 0.112, 0.105) * (0.45 + noise(own * 4.0) * 0.8 + noise(own * 13.0) * 0.4);
          gl_FragColor = vec4(air(stone * lightOn(spot, normalize(n)), spot), 1.0);
        }`,
    }),
    count,
  );
  const m = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const { at, size } = where(r);
    mesh.setMatrixAt(i, m.makeScale(size, size, size).setPosition(...at));
  }
  mesh.frustumCulled = false;
  return mesh;
}
