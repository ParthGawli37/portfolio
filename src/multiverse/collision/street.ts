import * as THREE from "three";
import { disposeAll } from "../dispose";
import { NOISE, NOISE_UNIFORMS } from "../noise";
import type { Earth } from "./earths";
import { WINDOWS, createBlocks, createRubble, random, type Block } from "./facades";
import { carShape, onlookerShape } from "./cars";

/** Half the distance from house to house, and where the first lamp stands. */
const WALL = 12.5;
const LOTS = 13;
const LAMPS = { first: 8, each: 19, x: 9.3, y: 7.3 };

const LIGHT = `
  uniform vec3 planet; uniform float shock; uniform float lit;
  vec3 lampsOn(vec3 p, vec3 n) {
    vec3 sum = vec3(0.0);
    float near = floor((-p.z - ${LAMPS.first}.0) / ${LAMPS.each}.0 + 0.5);
    for (int k = 0; k < 6; k++) {
      vec3 l = vec3(k < 3 ? ${LAMPS.x} : -${LAMPS.x}, ${LAMPS.y}, -${LAMPS.first}.0 - ${LAMPS.each}.0 * (near + float(k % 3) - 1.0)) - p;
      float d = dot(l, l);
      sum += vec3(1.0, 0.58, 0.25) * (max(0.0, dot(n, l) / sqrt(d)) * 0.9 + 0.1) * 8.0 / (2.0 + d);
    }
    return sum * lit;
  }
  vec3 lightOn(vec3 p, vec3 n) {
    float open = 1.0 - exp(-p.y * 0.05 - 0.3);
    return vec3(0.3, 0.48, 0.8) * (pow(max(0.0, dot(n, planet)), 0.8) * 1.5 * open) + vec3(0.05, 0.085, 0.16) * (0.7 + 0.4 * n.y) * open * 1.6
      + vec3(1.0, 0.32, 0.08) * shock * max(0.0, 0.3 - n.z * 0.2 + dot(n, planet)) * 0.3 * open + lampsOn(p, n);
  }
  vec3 air(vec3 c, vec3 p) {
    vec3 way = p - cameraPosition;
    float far = length(way);
    float toward = pow(max(0.0, dot(way / far, planet)), 5.0);
    return mix(c, vec3(0.05, 0.07, 0.11) + mix(vec3(0.09, 0.12, 0.17), vec3(0.4, 0.13, 0.04), shock * 0.7) * toward, 1.0 - exp(-far * 0.0042));
  }`;

/** A wet street at night. The other earth hangs over the end of it. */
export function createStreet(earth: Earth, power: THREE.IUniform<number>, small: boolean) {
  const group = new THREE.Group();
  const r = random(311);
  const uniforms = {
    planet: { value: new THREE.Vector3(0, 0.5, -1).normalize() },
    shock: { value: 0 },
    lit: { value: 1 },
    flip: { value: 1 },
    time: { value: 0 },
    pull: { value: 0 },
    power,
  };

  // Houses, wall to wall, with a side street on each side
  const blocks: Block[] = [];
  const lots: THREE.Vector3[] = [];
  const ids: number[] = [];
  const heights: number[] = [];
  for (const side of [-1, 1]) {
    let z = 14;
    for (let i = 0; i < LOTS; i++) {
      const long = 16 + Math.floor(r() * 4) * 6;
      // The first ones are low, so that the sky has room.
      const tall = i < 2 ? [15, 13, 31, 27][i + (side > 0 ? 2 : 0)] : side < 0 && i < 6 ? 14 + r() * 13 : 20 + r() ** 1.6 * 62;
      const id = r();
      const middle = z - long / 2;
      blocks.push({ at: [side * (WALL + 15), 0, middle], size: [30, tall, long], id });
      blocks.push({ at: [side * (WALL + 14.7), tall, middle], size: [31, 1.1, long + 0.5], id, plain: true });
      blocks.push({ at: [side * (WALL + 14.85), 4.6, middle], size: [30.5, 0.35, long], id, plain: true });
      if (i > 1) {
        const inner = long * (0.55 + r() * 0.3);
        const more = side < 0 && i < 6 ? 4 + r() * 12 : 14 + r() * 50;
        blocks.push({ at: [side * (WALL + 17), tall + 1, middle], size: [24, more, inner], id: r() });
        if (r() > 0.4) blocks.push({ at: [side * (WALL + 17), tall + more, middle], size: [9, 7 + r() * 16, inner * 0.4], id, plain: true });
      } else for (let k = 0; k < 3; k++) blocks.push({ at: [side * (WALL + 4 + r() * 6), tall + 1, middle + (r() - 0.5) * long * 0.7], size: [1.5 + r() * 2, 1.5 + r() * 2, 2 + r() * 2], id, plain: true });
      lots.push(new THREE.Vector3(z - long, z, 0));
      ids.push(id);
      heights.push(tall);
      z -= long + (i === 2 ? 15 : 0.02);
    }
  }
  // Far behind, the rest of the town
  for (let i = 0; i < 46; i++) {
    const side = i % 2 ? 1 : -1;
    blocks.push({ at: [side * (62 + r() * 170), 0, -40 - r() * 460], size: [24 + r() * 20, 34 + r() ** 2 * 130, 24 + r() * 20], id: r() });
  }
  group.add(createBlocks(blocks, uniforms, LIGHT));

  // Cars: x, height, z, turn, tilt. Ours drive away, theirs towards us; nobody gets far.
  const cars: { at: THREE.Vector3; turn: number; tilt: number; tint: number; rise: number }[] = [
    [5.9, -9.5, 0.06, 0, 0], [-6.2, -13.5, 3.2, 2, 0], [2.3, -19, -0.12, 1, 5.5], [6.1, -22, 0, 3, 0], [-2.2, -27, 3.4, 3, 0], [2.4, -34, 0.1, 0, 0],
    [-6.1, -31, 3.14, 1, 0], [-1.6, -42, 2.9, 0, 10], [6.2, -40, 0, 1, 0], [2.2, -52, 0.3, 2, 14], [-6.1, -52, 3.1, 3, 0], [6.1, -63, 0, 0, 0],
  ].map(([x, z, turn, tint, rise]) => ({ at: new THREE.Vector3(x, 0, z), turn, tilt: 0, tint, rise }));
  const paints = [0x9a1a12, 0xc8ccd2, 0x16233c, 0x0d0e10].map((c) => new THREE.Color(c));
  const paint = new Float32Array(cars.length * 3);
  cars.forEach((c, i) => paints[c.tint].toArray(paint, i * 3));
  const carBody = carShape(small ? 0.095 : 0.062);
  carBody.setAttribute("paint", new THREE.InstancedBufferAttribute(paint, 3));
  const carMesh = new THREE.InstancedMesh(
    carBody,
    new THREE.ShaderMaterial({
      uniforms: { ...NOISE_UNIFORMS, ...uniforms },
      vertexShader: `attribute vec3 paint; varying vec3 own; varying vec3 n; varying vec3 m; varying vec3 spot; varying vec3 tint;
        void main() { own = position; m = normal; n = mat3(instanceMatrix) * normal; tint = paint; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); spot = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        varying vec3 own; varying vec3 n; varying vec3 m; varying vec3 spot; varying vec3 tint; uniform float time; uniform float power;
        ${NOISE} ${WINDOWS} ${LIGHT}
        void main() {
          vec3 N = normalize(n), M = normalize(m), way = normalize(spot - cameraPosition);
          float x = abs(own.x), y = own.y, z = own.z;
          float wheel = step(length(vec2(y - 0.34, z + 1.38)), 0.36) + step(length(vec2(y - 0.34, z - 1.4)), 0.36);
          // Glass all round, with a post between the doors
          float front = -z + (y - 0.9) * 1.35 - 0.95, back = z + (y - 0.9) * 0.95 - 1.55;
          float high_ = smoothstep(0.93, 0.945, y) * smoothstep(1.35, 1.335, y);
          float sides = smoothstep(0.35, 0.45, abs(M.x)) * smoothstep(-0.13, -0.15, max(front, back)) * smoothstep(0.035, 0.045, abs(z - 0.28));
          float ends = smoothstep(0.35, 0.45, abs(M.z)) * smoothstep(0.66, 0.65, x + (y - 0.9) * 0.42);
          float glass = high_ * max(sides, ends);
          float seam = smoothstep(0.012, 0.004, min(abs(z - 0.28), min(abs(z + 0.78), abs(z - 1.12)))) * step(0.42, y) * step(y, 0.93) * step(0.6, x);
          vec3 base = tint * tint * (1.0 - seam * 0.8) * mix(0.35, 1.0, smoothstep(0.3, 0.45, y));
          base = mix(base, vec3(0.004), glass);
          float bare = step(0.5, wheel) * step(0.6, x);
          float hub = bare * smoothstep(0.22, 0.2, min(length(vec2(y - 0.34, z + 1.38)), length(vec2(y - 0.34, z - 1.4))));
          base = mix(base, mix(vec3(0.008), vec3(0.18), hub), bare);
          vec3 c = base * lightOn(spot, N);
          // The street mirrored in the paint: lit windows at the sides, the sky above
          vec3 r = reflect(way, N);
          float edge = (0.05 + 0.95 * pow(1.0 - max(0.0, -dot(way, N)), 5.0)) * (1.0 - bare);
          vec3 seen = r.y > 0.0 ? mix(vec3(0.05, 0.07, 0.11), vec3(0.3, 0.42, 0.6), smoothstep(0.2, 0.8, r.y) * pow(max(0.0, dot(r, planet) * 0.5 + 0.5), 2.0)) : vec3(0.01);
          float t = (sign(r.x) * ${WALL} - spot.x) / (abs(r.x) < 0.001 ? 0.001 : r.x);
          vec3 q = spot + r * t;
          if (q.y > 0.0 && q.y < 24.0) seen = wallGlow(vec2(q.z + 200.0, q.y), 0.37, power) + 0.01;
          vec3 lamp = lampsOn(spot, r);
          c += seen * edge * 1.3 + lamp * pow(edge, 0.5) * 0.18;
          float tail = step(2.0, z) * smoothstep(0.1, 0.08, abs(y - 0.72)) * smoothstep(0.42, 0.46, x);
          float head = step(z, -2.0) * smoothstep(0.075, 0.06, abs(y - 0.66)) * smoothstep(0.5, 0.54, x);
          c += vec3(1.0, 0.025, 0.012) * tail * 1.9 + vec3(1.0, 0.92, 0.78) * head * 7.0;
          c = mix(c, vec3(0.35, 0.33, 0.25), step(2.18, z) * step(x, 0.26) * smoothstep(0.065, 0.06, abs(y - 0.55)) * 0.4);
          gl_FragColor = vec4(air(c, spot), 1.0);
        }`,
    }),
    cars.length,
  );
  carMesh.frustumCulled = false;
  group.add(carMesh);

  // People who got out to look
  const clothes = new THREE.ShaderMaterial({
    uniforms: { ...NOISE_UNIFORMS, ...uniforms },
    vertexShader: `varying vec3 own; varying vec3 n; varying vec3 spot; varying float id;
      void main() { own = position; n = mat3(instanceMatrix) * normal; id = fract(instanceMatrix[3].x * 7.77); vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); spot = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      varying vec3 own; varying vec3 n; varying vec3 spot; varying float id;
      ${NOISE} ${LIGHT}
      void main() {
        vec3 N = normalize(n), way = normalize(spot - cameraPosition);
        vec3 coat = id < 0.33 ? vec3(0.05, 0.055, 0.075) : id < 0.66 ? vec3(0.13, 0.09, 0.06) : vec3(0.08, 0.075, 0.07);
        float bare = step(1.47, own.y) * step(own.z, -0.02) + step(length(own.xz - vec2(-0.27, -0.03)), 0.06) * step(own.y, 0.93);
        vec3 c = own.y > 1.6 ? vec3(0.02, 0.015, 0.012) : own.y < 0.72 ? vec3(0.025, 0.028, 0.04) : coat;
        c = mix(c, vec3(0.32, 0.19, 0.13), min(1.0, bare));
        c *= 0.75 + 0.5 * noise(own * vec3(30.0, 9.0, 30.0));
        c *= lightOn(spot, N);
        c += (vec3(0.3, 0.42, 0.62) + vec3(0.7, 0.2, 0.04) * shock) * pow(1.0 - max(0.0, -dot(way, N)), 3.0) * max(0.0, dot(N, planet) + 0.6) * 0.4;
        gl_FragColor = vec4(air(c, spot), 1.0);
      }`,
  });
  const people = [[-1.2, -7.6, 0, 0.1], [-0.35, -8.3, 1, -0.05], [3.6, -13.5, 2, 0.15], [-9.4, -14, 1, -0.5], [0.8, -20, 0, 0], [9.6, -18, 0, 0.5], [-3.9, -21, 2, -0.2], [4.3, -30, 0, 0.2]];
  const pose = new THREE.Object3D();
  for (const kind of [0, 1, 2]) {
    const some = people.filter((p) => p[2] === kind);
    const mesh = new THREE.InstancedMesh(onlookerShape(kind, small ? 0.034 : 0.022), clothes, some.length);
    some.forEach(([x, z, , turn], i) => {
      pose.position.set(x, 0, z);
      pose.rotation.set(0, turn, 0);
      pose.scale.setScalar(0.96 + (i % 3) * 0.03);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
    });
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  // Lamp posts
  const posts = 2 * 12;
  const post = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.06, 0.1, 1, 8).translate(0, 0.5, 0),
    new THREE.ShaderMaterial({
      uniforms: { ...NOISE_UNIFORMS, ...uniforms },
      vertexShader: `varying vec3 n; varying vec3 spot; void main() { n = normalize(mat3(instanceMatrix) * normal); vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); spot = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec3 n; varying vec3 spot; ${LIGHT} void main() { gl_FragColor = vec4(air(vec3(0.03, 0.033, 0.04) * lightOn(spot, normalize(n)), spot), 1.0); }`,
    }),
    posts * 2,
  );
  const glows: number[] = [];
  const glowTints: number[] = [];
  for (let i = 0; i < posts; i++) {
    const side = i % 2 ? 1 : -1;
    const z = -LAMPS.first - LAMPS.each * (i >> 1);
    pose.position.set(side * (LAMPS.x + 0.9), 0, z);
    pose.rotation.set(0, 0, 0);
    pose.scale.set(1, LAMPS.y + 0.15, 1);
    pose.updateMatrix();
    post.setMatrixAt(i * 2, pose.matrix);
    pose.position.y = LAMPS.y;
    pose.rotation.z = side * 1.45;
    pose.scale.set(0.7, 1.3, 0.7);
    pose.updateMatrix();
    post.setMatrixAt(i * 2 + 1, pose.matrix);
    glows.push(side * LAMPS.x, LAMPS.y - 0.05, z);
    glowTints.push(1, 0.56, 0.23, 1.5);
  }
  post.frustumCulled = false;
  group.add(post);

  // The light around every lamp, front and back lights of the cars
  const lights = glows.length / 3;
  for (let i = 0; i < cars.length * 4; i++) {
    glows.push(0, 0, 0);
    glowTints.push(...(i % 4 < 2 ? [1, 0.05, 0.02, 0.42] : [1, 0.88, 0.7, 0.8]));
  }
  const halo = new THREE.BufferGeometry();
  halo.setAttribute("position", new THREE.Float32BufferAttribute(glows, 3));
  halo.setAttribute("tint", new THREE.Float32BufferAttribute(glowTints, 4));
  const haloUniforms = { high: { value: 800 }, lit: uniforms.lit };
  const halos = new THREE.Points(
    halo,
    new THREE.ShaderMaterial({
      uniforms: haloUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 tint; uniform float high; uniform float lit; varying vec3 c;
        void main() { c = tint.rgb * (tint.a > 1.0 ? lit : 1.0); vec4 v = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = min(260.0, tint.a * high * projectionMatrix[1][1] / -v.z); }`,
      fragmentShader: `varying vec3 c; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float k = max(0.0, 1.0 - d); gl_FragColor = vec4(c * (k * k * k * 0.5 + smoothstep(0.16, 0.05, d) * 3.0), 1.0); }`,
    }),
  );
  halos.frustumCulled = false;
  halos.renderOrder = 2;
  group.add(halos);

  const flat = cars.map(() => new THREE.Vector4());
  const lamps = Array.from({ length: cars.length }, () => new THREE.Vector4());
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 560).rotateX(-Math.PI / 2).translate(0, 0, -250),
    new THREE.ShaderMaterial({
      uniforms: {
        ...NOISE_UNIFORMS,
        ...uniforms,
        spans: { value: lots },
        ids: { value: ids },
        heights: { value: heights },
        cars: { value: flat },
        beams: { value: lamps },
        heart: earth.uniforms.heart,
        girth: earth.uniforms.girth,
      },
      vertexShader: `varying vec3 spot; void main() { vec4 w = modelMatrix * vec4(position, 1.0); spot = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        varying vec3 spot; uniform float power; uniform float time; uniform float pull;
        uniform vec3 spans[${LOTS * 2}]; uniform float ids[${LOTS * 2}]; uniform float heights[${LOTS * 2}];
        uniform vec4 cars[${cars.length}]; uniform vec4 beams[${cars.length}];
        uniform vec3 heart; uniform float girth;
        ${NOISE} ${WINDOWS} ${LIGHT}
        vec3 above(vec3 d) {
          vec3 c = vec3(0.045, 0.06, 0.1);
          float b = dot(d, heart), h = b * b - dot(heart, heart) + girth * girth;
          if (h > 0.0 && b > 0.0) {
            vec3 n = normalize(d * (b - sqrt(h)) - heart);
            float cloud = noise(n * 6.0) * 0.6 + noise(n * 15.0) * 0.4;
            c = mix(vec3(0.05, 0.12, 0.24), vec3(0.75, 0.82, 0.9), smoothstep(0.4, 0.75, cloud)) * 0.8;
            c += vec3(1.0, 0.3, 0.06) * shock * 2.5 * smoothstep(0.55, 0.8, noise(n * 11.0 + 5.0)) * smoothstep(0.3, 0.0, d.y);
          }
          return c;
        }
        void main() {
          vec3 p = spot, way = normalize(spot - cameraPosition);
          float far = length(spot - cameraPosition), x = abs(p.x);
          float fine = smoothstep(90.0, 20.0, far);
          float gr = noise(p * 2.0) * 0.3 + mix(0.35, noise(p * 9.0) * 0.4 + noise(p * 37.0) * 0.3, fine);
          bool lane = x < 7.9;
          vec3 stone = lane ? vec3(0.028, 0.029, 0.032) * (0.6 + gr) : vec3(0.085, 0.083, 0.08) * (0.6 + 0.8 * gr) * (1.0 - 0.5 * fine * step(0.97, max(fract(p.x * 0.8), fract(p.z * 0.8))));
          if (x > 7.9 && x < 8.15) stone = vec3(0.13) * (0.5 + gr);
          float worn = 0.4 + gr;
          if (x < 0.09 && fract(p.z / 6.0) < 0.5) stone = vec3(0.5, 0.46, 0.36) * worn;
          if (p.z < -3.2 && p.z > -6.4 && lane && fract(p.x / 1.1) < 0.5) stone = vec3(0.4) * worn;
          // The ground gives way, and glows from below.
          float crack = smoothstep(0.9 - 0.12 * pull, 0.99, ridge(vec3(p.xz * 0.11, 1.0) + 0.3 * noise(vec3(p.xz * 0.5, 2.0)))) * smoothstep(34.0, 8.0, length(p.xz - vec2(1.0, -24.0))) * pull;
          stone *= 1.0 - 0.9 * crack;
          float wet = smoothstep(0.36, 0.56, noise(vec3(p.xz * 0.21, 4.0)) * 0.65 + noise(vec3(p.xz * 0.73, 9.0)) * 0.35) * (lane ? 1.0 : 0.45);
          vec3 n = normalize(vec3(noise(p * vec3(9.0, 1.0, 3.0) + vec3(0.0, time * 0.4, 0.0)) - 0.5, mix(9.0, 42.0, wet), noise(p * vec3(9.0, 1.0, 3.0) + 9.0) - 0.5));
          float shade = 1.0;
          for (int i = 0; i < ${cars.length}; i++) {
            vec4 car = cars[i];
            vec2 q = p.xz - car.xy;
            if (dot(q, q) > 16.0) continue;
            float cs = cos(car.z), sn = sin(car.z);
            q = abs(vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y)) - vec2(0.8, 2.1);
            shade *= mix(1.0, clamp(max(q.x, q.y) * 1.3 + 0.28, 0.06, 1.0), exp(-car.w * 0.5));
          }
          vec3 c = stone * lightOn(p, vec3(0.0, 1.0, 0.0)) * 1.5 * shade;
          vec3 r = reflect(way, n);
          r.y = max(abs(r.y), 0.004);
          float mirror = mix(0.1, 1.0, pow(1.0 - max(0.0, -way.y), 4.0)) * mix(0.3, 1.0, wet);
          float side = sign(r.x);
          float t = (side * ${WALL} - p.x) / (abs(r.x) < 0.0005 ? side * 0.0005 : r.x);
          vec3 q = p + r * t, seen = above(r);
          int from = side < 0.0 ? 0 : ${LOTS};
          for (int i = 0; i < ${LOTS}; i++) {
            vec3 span = spans[from + i];
            if (q.z < span.x || q.z > span.y) continue;
            if (q.y < heights[from + i]) seen = air(wallGlow(vec2(q.z - span.x, q.y), ids[from + i], power) + vec3(0.012, 0.015, 0.022), q);
            break;
          }
          // Lamps and car lights draw long streaks.
          float k0 = floor((-p.z - ${LAMPS.first}.0) / ${LAMPS.each}.0);
          for (int k = 0; k < 6; k++) {
            vec3 l = normalize(vec3(k < 3 ? ${LAMPS.x} : -${LAMPS.x}, ${LAMPS.y}, -${LAMPS.first}.0 - ${LAMPS.each}.0 * (k0 + 1.0 + float(k % 3))) - p);
            seen += vec3(1.0, 0.56, 0.22) * lit * smoothstep(0.03, 0.0, abs(l.x - r.x)) * smoothstep(0.22, 0.0, abs(l.y - r.y)) * 1.6;
          }
          for (int i = 0; i < ${cars.length}; i++) {
            vec4 b = beams[i];
            vec3 l = b.xyz - p;
            float d = length(l);
            l /= d;
            float wide = 0.9 / d;
            seen += (b.w > 0.0 ? vec3(1.0, 0.85, 0.65) : vec3(1.0, 0.04, 0.02)) * smoothstep(wide, wide * 0.5, abs(l.x - r.x)) * smoothstep(wide * 0.7 + 0.12, 0.0, abs(l.y - r.y)) * step(r.z * l.z, 1.0) * step(0.0, r.z * l.z) * 1.7;
          }
          c += seen * mirror * 0.85 * mix(shade, 1.0, 0.25);
          c += (vec3(1.0, 0.25, 0.04) + vec3(0.6, 0.4, 0.1) * crack) * crack * crack * 5.0;
          gl_FragColor = vec4(air(c, spot), 1.0);
        }`,
    }),
  );
  group.add(road);

  // Low cloud, lit from behind by the other earth
  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(390, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { ...NOISE_UNIFORMS, ...uniforms },
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec3 way; uniform float time; uniform vec3 planet; uniform float shock;
        ${NOISE}
        void main() {
          vec3 d = normalize(way);
          vec2 q = d.xz / (d.y + 0.16) * 1.15;
          float c = fbm(vec3(q + time * 0.012, 3.0 + time * 0.01));
          float thick = smoothstep(0.46, 0.72, c) * smoothstep(0.03, 0.22, d.y) * 0.75;
          float low = exp(-max(d.y, 0.0) * 6.0) * 0.85;
          float toward = pow(max(0.0, dot(d, planet)), 4.0);
          vec3 tint = mix(vec3(0.02, 0.028, 0.045), vec3(0.24, 0.32, 0.46), c * c * c * 2.0) * (0.45 + toward) + vec3(0.7, 0.18, 0.04) * shock * toward * (0.15 + low * 0.6);
          vec3 haze = vec3(0.05, 0.07, 0.11) + mix(vec3(0.09, 0.12, 0.17), vec3(0.4, 0.13, 0.04), shock * 0.7) * toward;
          float a = 1.0 - (1.0 - thick) * (1.0 - low);
          gl_FragColor = vec4(mix(tint, haze, low / max(a, 0.001)), a);
        }`,
    }),
  );
  clouds.renderOrder = 1;
  group.add(clouds);

  group.add(
    createRubble(small ? 70 : 190, 95, (a) => {
      const far = 14 + a() * 150;
      return { at: [(a() - 0.5) * Math.min(24, far), 2, -far], size: 0.12 + a() ** 5 * (0.4 + far * 0.018) };
    }, uniforms, LIGHT),
  );

  const at = new THREE.Vector3();
  const spots = halo.attributes.position as THREE.BufferAttribute;
  return {
    group,
    haloUniforms,
    /** `near` runs from 0 to 1 over the whole countdown; this view sees its first part. */
    update(time: number, near: number, strength: number) {
      const k = Math.min(1, near / 0.4);
      uniforms.time.value = time;
      uniforms.pull.value = strength * (0.25 + 0.75 * k);
      uniforms.shock.value = strength * (0.35 + 0.65 * k);
      uniforms.lit.value = 0.35 + 0.65 * power.value;
      // It comes closer and lower.
      const far = 1060 - 130 * k;
      at.set(0.2, 0.66 - 0.06 * k, -1).normalize();
      uniforms.planet.value.copy(at);
      earth.place(at.multiplyScalar(far), 540 + 60 * k, time);
      earth.group.rotation.set(0.5, 0.6 + time * 0.004, 0.2);
      earth.uniforms.sun.value.set(-0.8, 0.52, 0.3).normalize();
      earth.uniforms.bright.value = 1.7;
      earth.uniforms.toward.value.set(0, -0.8, 0.6).normalize();
      earth.uniforms.fire.value = strength * (0.5 + 0.32 * k);
      earth.uniforms.other.value.w = 0;

      cars.forEach((c, i) => {
        const up = c.rise * strength * THREE.MathUtils.smoothstep(k, i * 0.02, 0.5 + i * 0.02) + (c.rise ? Math.sin(time * 0.6 + i) * 0.25 * k : 0);
        const lift = Math.max(0, up);
        const t = Math.min(1, lift / 5);
        pose.scale.setScalar(1);
        pose.position.set(c.at.x, lift, c.at.z);
        pose.rotation.set(t * (0.5 + Math.sin(time * 0.23 + i) * 0.35), c.turn + t * time * 0.05, t * Math.sin(time * 0.31 + i * 2) * 0.6);
        pose.updateMatrix();
        carMesh.setMatrixAt(i, pose.matrix);
        flat[i].set(c.at.x, c.at.z, c.turn, lift);
        const away = Math.abs(c.turn) < 1.5;
        for (let s = 0; s < 4; s++) {
          at.set(s % 2 ? 0.66 : -0.66, s < 2 ? 0.72 : 0.66, s < 2 ? 2.26 : -2.26).applyMatrix4(pose.matrix);
          // Only the end that faces the visitor shines at them.
          if (s < 2 !== away) at.y = -50;
          spots.setXYZ(lights + i * 4 + s, at.x, at.y, at.z);
        }
        at.set(0, 0.7, away ? 2.26 : -2.26).applyMatrix4(pose.matrix);
        lamps[i].set(at.x, at.y, at.z, away ? -1 : 1);
      });
      carMesh.instanceMatrix.needsUpdate = true;
      spots.needsUpdate = true;
    },
    dispose: () => disposeAll(group),
  };
}
