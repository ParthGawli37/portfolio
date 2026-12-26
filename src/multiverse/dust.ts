import * as THREE from "three";
import { NOISE, NOISE_UNIFORMS } from "./noise";

const WIDE = 170;

/** What the tree stands in: a slowly turning wheel of dust, and grains of it that drift up past the branches. */
export function createDust(ground: number, small: boolean) {
  const group = new THREE.Group();
  const uniforms = { ...NOISE_UNIFORMS, time: { value: 0 }, fade: { value: 1 }, scale: { value: small ? 420 : 560 }, high: { value: 1000 } };
  const wheel = new THREE.Mesh(
    new THREE.PlaneGeometry(WIDE * 2, WIDE * 2),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 at; varying vec3 spot; void main() { at = position.xy / ${WIDE}.0; vec4 w = modelMatrix * vec4(position, 1.0); spot = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        varying vec2 at; varying vec3 spot; uniform float time; uniform float fade;
        ${NOISE}
        void main() {
          float r = length(at);
          if (r > 1.0) discard;
          // Wound up like a spring: the middle has turned further than the rim.
          float wind = 2.6 * log(r + 0.09) - time * 0.012;
          vec2 q = vec2(at.x * cos(wind) - at.y * sin(wind), at.x * sin(wind) + at.y * cos(wind));
          float cloud = noise(vec3(q * 4.0, 1.0)) * 0.55 + noise(vec3(q * 9.0, 4.0)) * 0.3 + noise(vec3(at * 24.0, time * 0.02)) * 0.15;
          float arms = 0.5 + 0.5 * sin(atan(q.y, q.x) * 2.0);
          float thick = smoothstep(0.34, 0.8, cloud * (0.62 + arms * 0.6));
          vec3 tint = mix(vec3(0.12, 0.3, 0.6), vec3(0.03, 0.34, 0.46), smoothstep(0.04, 0.24, r));
          tint = mix(tint, vec3(0.2, 0.16, 0.66), smoothstep(0.24, 0.62, r));
          float grains_ = step(0.985, hash(floor(vec3(q * 190.0, 3.0)))) * thick * 0.2;
          // Seen edge-on it would be a hard line, and right at the eye a wall.
          float tilt = smoothstep(0.02, 0.3, abs(normalize(cameraPosition - spot).y));
          float near = smoothstep(6.0, 45.0, distance(cameraPosition, spot));
          gl_FragColor = vec4((tint * thick * 0.42 + tint * grains_) * exp(-r * 3.4) * 0.85 * smoothstep(1.0, 0.5, r) * smoothstep(0.02, 0.12, r) * tilt * near * fade, 1.0);
        }`,
    }),
  );
  wheel.rotation.x = -Math.PI / 2;
  wheel.position.y = ground - 6;
  wheel.renderOrder = -1;

  const count = small ? 420 : 1300;
  const spots = new Float32Array(count * 3);
  const looks = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    spots.set([Math.random(), Math.random(), Math.random()], i * 3);
    looks.set([Math.random() ** 4, Math.random()], i * 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(spots, 3));
  geometry.setAttribute("look", new THREE.BufferAttribute(looks, 2));
  const motes = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec2 look; uniform float time; uniform float scale; varying vec3 c;
        void main() {
          float up = fract(position.y + time * (0.004 + look.y * 0.006));
          float r = 14.0 + sqrt(position.x) * 115.0;
          float a = position.z * 6.2832 + time * 0.5 / (6.0 + r * 0.25) + up * 0.8;
          vec4 v = modelViewMatrix * vec4(sin(a) * r, ${(ground - 12).toFixed(1)} + up * 95.0, cos(a) * r, 1.0);
          float life = smoothstep(0.0, 0.12, up) * smoothstep(1.0, 0.7, up) * smoothstep(4.0, 14.0, -v.z);
          c = mix(vec3(0.5, 0.95, 0.65), vec3(0.4, 0.5, 1.0), smoothstep(16.0, 70.0, r)) * life * (0.14 + look.x * 0.7) * (0.7 + 0.3 * sin(time * 1.3 + look.y * 50.0));
          gl_PointSize = min(scale * 0.016, (0.35 + look.x * 1.1) * scale / max(1.0, -v.z));
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: `uniform float fade; varying vec3 c; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(c * pow(max(0.0, 1.0 - d), 1.6) * fade, 1.0); }`,
    }),
  );
  motes.frustumCulled = false;

  // Clouds that the roots go down into.
  // Gas so far off and so large that the tree only just lights the side turned to it. It gives the dark its depth.
  const banks = small ? 7 : 13;
  const bankSpots: number[] = [];
  const bankCorners: number[] = [];
  const bankIndex: number[] = [];
  for (let i = 0; i < banks; i++) {
    // All round, but not in front of the door.
    const a = 0.75 + ((i + 0.5) / banks) * (Math.PI * 2 - 1.5);
    const r = 250 + ((i * 137) % 100) * 2.6;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      bankSpots.push(Math.sin(a) * r, ((i * 61) % 100) * 2.6 - 110, Math.cos(a) * r);
      bankCorners.push(x, y, 100 + ((i * 41) % 100) * 0.9, i * 7.3);
    }
    bankIndex.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const bankGeometry = new THREE.BufferGeometry();
  bankGeometry.setAttribute("position", new THREE.Float32BufferAttribute(bankSpots, 3));
  bankGeometry.setAttribute("corner", new THREE.Float32BufferAttribute(bankCorners, 4));
  bankGeometry.setIndex(bankIndex);
  const gas = new THREE.Mesh(
    bankGeometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec4 corner; varying vec2 at; varying vec2 toward; varying float id; varying float far; varying float high;
        void main() {
          vec4 v = modelViewMatrix * vec4(position, 1.0);
          vec4 lamp = modelViewMatrix * vec4(0.0, ${(ground + 30).toFixed(1)}, 0.0, 1.0);
          at = corner.xy; id = corner.w; high = position.y;
          toward = normalize(lamp.xy - v.xy + 0.001);
          far = length(position.xz);
          v.xy += corner.xy * corner.z * vec2(1.5, 1.0);
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: `
        uniform float time; uniform float fade; varying vec2 at; varying vec2 toward; varying float id; varying float far; varying float high;
        ${NOISE}
        void main() {
          float r = length(at);
          if (r > 1.0) discard;
          vec3 p = vec3(at * 1.1, id + time * 0.004);
          float big = noise(p);
          float body = big * 0.55 + noise(p * 2.4 + big * 1.5) * 0.3 + noise(p * 6.0 + big * 2.0) * 0.15;
          float thick = smoothstep(0.38, 0.8, body + 0.24 - r * 0.42) * smoothstep(1.0, 0.5, r);
          float side = 0.18 + 0.82 * smoothstep(-0.7, 0.9, dot(at, toward) + (body - 0.5) * 1.2);
          vec3 tint = mix(vec3(0.03, 0.36, 0.4), vec3(0.26, 0.16, 0.8), smoothstep(-60.0, 60.0, high + (big - 0.5) * 90.0));
          gl_FragColor = vec4(tint * thick * side * 0.09 * (330.0 / (far + 80.0)) * fade, 1.0);
        }`,
    }),
  );
  gas.frustumCulled = false;
  gas.renderOrder = -1;

  const puffs = small ? 22 : 46;
  const heaps = new Float32Array(puffs * 3);
  const shapes = new Float32Array(puffs * 2);
  for (let i = 0; i < puffs; i++) {
    const a = i * 2.39996;
    const r = 9 + Math.sqrt(i / puffs) * 34;
    heaps.set([Math.sin(a) * r, ground - 7.5 - (i % 4) * 0.9, Math.cos(a) * r], i * 3);
    shapes.set([13 + (i % 5) * 2.6, i / puffs], i * 2);
  }
  const cloudGeometry = new THREE.BufferGeometry();
  cloudGeometry.setAttribute("position", new THREE.BufferAttribute(heaps, 3));
  cloudGeometry.setAttribute("look", new THREE.BufferAttribute(shapes, 2));
  const clouds = new THREE.Points(
    cloudGeometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute vec2 look; uniform float time; uniform float high; varying float id; varying float near;
        void main() {
          vec4 v = modelViewMatrix * vec4(position + vec3(sin(time * 0.05 + look.y * 9.0) * 1.6, sin(time * 0.11 + look.y * 40.0) * 0.5, 0.0), 1.0);
          id = look.y;
          near = smoothstep(8.0, 24.0, -v.z);
          gl_Position = projectionMatrix * v;
          gl_PointSize = min(900.0, look.x * high / max(1.0, -v.z));
        }`,
      fragmentShader: `
        uniform float time; uniform float fade; varying float id; varying float near;
        ${NOISE}
        void main() {
          vec2 c = (gl_PointCoord - 0.5) * 2.0;
          float r = length(c);
          if (r > 1.0) discard;
          vec3 p = vec3(c * 1.5, id * 31.0 + time * 0.02);
          float body = noise(p) * 0.6 + noise(p * 2.3 + 5.0) * 0.28 + noise(p * 5.1) * 0.12;
          float a = smoothstep(0.32, 0.78, body + 0.32 - r * 0.62) * smoothstep(1.0, 0.55, r);
          vec3 tint = mix(vec3(0.05, 0.13, 0.2), vec3(0.05, 0.05, 0.15), smoothstep(0.0, 0.6, id)) * (1.15 - id) * 0.7;
          gl_FragColor = vec4(tint * (0.35 + 0.95 * smoothstep(0.7, -0.7, c.y + (body - 0.5))) * mix(0.55, 1.0, fade), a * 0.85 * near);
        }`,
    }),
  );
  clouds.frustumCulled = false;
  clouds.renderOrder = 1;
  group.add(gas, wheel, motes, clouds);
  return {
    group,
    /** The height of the picture in real pixels, which the size of the clouds follows. */
    setHeight: (pixels: number) => {
      uniforms.high.value = pixels * 1.18;
      uniforms.scale.value = pixels * 0.6;
    },
    update(time: number, fade: number) {
      uniforms.time.value = time;
      uniforms.fade.value = fade;
    },
    dispose() {
      for (const o of [gas, wheel, motes, clouds]) {
        o.geometry.dispose();
        o.material.dispose();
      }
    },
  };
}
