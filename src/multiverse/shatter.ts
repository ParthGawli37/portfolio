import * as THREE from "three";
import { NOISE, NOISE_UNIFORMS } from "./noise";

/** How long the pieces of one earth fly before they are gone. */
const LIFE = 3.4;

/** Earths that break where they land: the crust splits from the point of impact outward, and the pieces are thrown up and fall back. */
export function createShatter(small: boolean) {
  const bursts = small ? 5 : 10;
  // The faces of a ball are gathered into slabs of crust with ragged edges, each with walls and an underside.
  const ball = new THREE.IcosahedronGeometry(1, small ? 5 : 8);
  const from = ball.getAttribute("position");
  const luck = (n: number) => (((Math.sin(n * 12.9898) * 43758.5) % 1) + 1) % 1;
  const slabs = Array.from({ length: small ? 34 : 64 }, (_, i) => ({
    mid: new THREE.Vector3(luck(i + 1) - 0.5, luck(i + 101) - 0.5, luck(i + 211) - 0.5).normalize(),
    // Some take more room than others.
    reach: luck(i + 307) * 0.16,
    deep: 0.5 + luck(i + 401) * 0.38,
    luck: luck(i + 503),
  }));
  // Corners are moved the same way for every face that shares them.
  const uneven = (v: THREE.Vector3) => {
    const n = (k: number) => Math.sin(v.x * 37 * k + v.y * 71 + v.z * 53 * k) * 0.035;
    return v.set(v.x + n(1), v.y + n(1.7), v.z + n(2.3)).normalize();
  };
  const name = (v: THREE.Vector3) => `${Math.round(v.x * 500)},${Math.round(v.y * 500)},${Math.round(v.z * 500)}`;
  const faces: { at: THREE.Vector3[]; of: number }[] = [];
  const sides = new Map<string, number>();
  for (let i = 0; i < from.count; i += 3) {
    const at = [0, 1, 2].map((k) => uneven(new THREE.Vector3().fromBufferAttribute(from, i + k)));
    const mid = at[0].clone().add(at[1]).add(at[2]).normalize();
    let [of, best] = [0, -9];
    slabs.forEach((s, k) => {
      const near = mid.dot(s.mid) + s.reach;
      if (near > best) [of, best] = [k, near];
    });
    faces.push({ at, of });
    for (let k = 0; k < 3; k++) sides.set(`${name(at[k])}/${name(at[(k + 1) % 3])}`, of);
  }
  const [spots, mids, own]: number[][] = [[], [], []];
  const put = (of: number, inner: number, ...corners: THREE.Vector3[]) => {
    const s = slabs[of];
    for (const v of corners) {
      spots.push(v.x, v.y, v.z);
      mids.push(s.mid.x, s.mid.y, s.mid.z);
      own.push(s.luck, inner);
    }
  };
  for (const { at, of } of faces) {
    const under = at.map((v) => v.clone().multiplyScalar(slabs[of].deep + 0.14 * luck(Math.round(v.x * 91 + v.y * 57 + v.z * 33))));
    put(of, 0, at[0], at[1], at[2]);
    put(of, 1, under[1], under[0], under[2]);
    for (let k = 0; k < 3; k++) {
      const [p, q] = [k, (k + 1) % 3];
      if (sides.get(`${name(at[q])}/${name(at[p])}`) !== of) put(of, 1, at[q], at[p], under[p], at[q], under[p], under[q]);
    }
  }
  ball.dispose();
  const shape = new THREE.InstancedBufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(spots, 3));
  shape.setAttribute("mid", new THREE.Float32BufferAttribute(mids, 3));
  shape.setAttribute("own", new THREE.Float32BufferAttribute(own, 2));
  const buffer = (size: number, fill = 0) => new THREE.InstancedBufferAttribute(new Float32Array(bursts * size).fill(fill), size).setUsage(THREE.DynamicDrawUsage);
  const [place, into, low, high] = [buffer(4), buffer(4, -100), buffer(3), buffer(3)];
  shape.setAttribute("place", place);
  shape.setAttribute("into", into);
  shape.setAttribute("low", low);
  shape.setAttribute("high", high);
  shape.instanceCount = bursts;
  const uniforms = { ...NOISE_UNIFORMS, time: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      attribute vec3 mid; attribute vec2 own; attribute vec4 place; attribute vec4 into; attribute vec3 low; attribute vec3 high;
      uniform float time;
      varying vec3 spot; varying vec3 was; varying vec3 a; varying vec3 b; varying float inner; varying float since; varying float luck;
      vec3 turn(vec3 p, vec3 k, float t) { return p * cos(t) + cross(k, p) * sin(t) + k * dot(k, p) * (1.0 - cos(t)); }
      void main() {
        float age = time - into.w;
        // The crack runs from where it touches to the far side.
        float far = 0.5 - 0.5 * dot(mid, into.xyz);
        since = max(0.0, age - far * 0.42);
        luck = own.x; inner = own.y; was = position; a = low; b = high;
        vec3 axis = normalize(vec3(fract(luck * 17.1), fract(luck * 31.7), fract(luck * 57.3)) - 0.5);
        // Out to the sides like a splash; what was at the back is the slowest and keeps falling in.
        vec3 side = mid - into.xyz * dot(mid, into.xyz);
        vec3 go = (side * (1.5 + luck) - into.xyz * (0.5 + 1.3 * fract(luck * 7.7)) * (1.15 - far)) * (1.5 - far * 0.8) + mid * 0.5;
        float slow = 1.0 - exp(-since * 0.9);
        float size = place.w * (1.0 - smoothstep(${(LIFE * 0.55).toFixed(2)}, ${LIFE.toFixed(2)}, age));
        vec3 p = place.xyz + into.xyz * min(age, 0.5) * place.w * 1.1
          + (mid + go * slow * 2.6) * place.w + turn(position - mid, axis, since * (0.6 + 2.2 * luck)) * size;
        // They fall back towards the middle.
        p -= normalize(place.xyz + 0.001) * since * since * 0.45 * place.w;
        vec4 w = modelMatrix * vec4(p, 1.0);
        spot = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
        if (age < 0.0 || age > ${LIFE.toFixed(2)}) gl_Position = vec4(0.0, 0.0, 9.0, 1.0);
      }`,
    fragmentShader: `
      varying vec3 spot; varying vec3 was; varying vec3 a; varying vec3 b; varying float inner; varying float since; varying float luck;
      ${NOISE}
      void main() {
        vec3 n = normalize(cross(dFdx(spot), dFdy(spot)));
        if (dot(n, cameraPosition - spot) < 0.0) n = -n;
        float light = 0.05 + 1.2 * max(0.0, dot(n, normalize(vec3(0.62, 0.34, 0.7))));
        float g = noise(was * 5.0) * 0.6 + noise(was * 17.0) * 0.4;
        vec3 crust = mix(a, b, smoothstep(0.3, 0.7, g * 0.75 + luck * 0.25));
        crust = mix(vec3(dot(crust, vec3(0.33))), crust, 0.55) * crust * (0.15 + g * 1.1);
        vec3 stone = vec3(0.085, 0.062, 0.052) * (0.3 + g * 1.3);
        float deep = 1.0 - length(was);
        float heat = clamp((deep * 1.9 + (g - 0.5) * 2.0) * exp(-since * 0.7), 0.0, 1.0) * inner;
        vec3 fire = vec3(1.0, 0.22, 0.04) * heat * 2.2 + vec3(1.0, 0.7, 0.3) * heat * heat * 1.6;
        gl_FragColor = vec4(mix(crust, stone, inner) * light + fire, 1.0);
      }`,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(shape, material);
  mesh.frustumCulled = false;
  let next = 0;
  const attributes = [place, into, low, high];
  return {
    mesh,
    clear() {
      for (let i = 0; i < bursts; i++) into.setW(i, -100);
      into.needsUpdate = true;
    },
    /** An earth at `at` with radius `girth` that falls towards `way` breaks apart. */
    burst(time: number, at: THREE.Vector3, girth: number, way: THREE.Vector3, one: THREE.Color, two: THREE.Color) {
      place.setXYZW(next, at.x, at.y, at.z, girth);
      into.setXYZW(next, way.x, way.y, way.z, time);
      low.setXYZ(next, one.r, one.g, one.b);
      high.setXYZ(next, two.r, two.g, two.b);
      for (const x of attributes) x.needsUpdate = true;
      next = (next + 1) % bursts;
    },
    update: (time: number) => void (uniforms.time.value = time),
    dispose() {
      shape.dispose();
      material.dispose();
    },
  };
}
