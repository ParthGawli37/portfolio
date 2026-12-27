import * as THREE from "three";
import { NOISE } from "./noise";

type Line = (u: number, to: THREE.Vector3) => void;

const COLUMNS = 64;

const PREMULTIPLIED = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
} as const;

/** The energy of the tree: it gathers thickly round the tips of the roots and runs along the vines up into the crown. */
export function createSap(lines: Line[], feet: THREE.Vector3[], ground: number, fork: number, shared: Record<string, THREE.IUniform>, small: boolean) {
  // Every vine is one row of the picture, from its root to its tip, so that the graphics card can move the sparks along them.
  const points = new Float32Array(COLUMNS * lines.length * 4);
  const at = new THREE.Vector3();
  lines.forEach((line, row) => {
    for (let i = 0; i < COLUMNS; i++) {
      line(i / (COLUMNS - 1), at);
      at.toArray(points, (row * COLUMNS + i) * 4);
    }
  });
  const path = new THREE.DataTexture(points, COLUMNS, lines.length, THREE.RGBAFormat, THREE.FloatType);
  path.needsUpdate = true;

  const count = small ? 420 : 1300;
  const spots = new Float32Array(count * 3);
  const looks = new Float32Array(count * 4);
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    v.randomDirection().toArray(spots, i * 3);
    looks.set([Math.random(), i % lines.length, Math.random(), Math.random()], i * 4);
  }
  const sparkGeometry = new THREE.BufferGeometry();
  sparkGeometry.setAttribute("position", new THREE.BufferAttribute(spots, 3));
  sparkGeometry.setAttribute("look", new THREE.BufferAttribute(looks, 4));
  const sparks = new THREE.Points(
    sparkGeometry,
    new THREE.ShaderMaterial({
      uniforms: { ...shared, path: { value: path } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec4 look; uniform float time; uniform float scale; uniform highp sampler2D path; varying vec3 c;
        vec3 along(float u) {
          float w = clamp(u, 0.0, 1.0) * ${(COLUMNS - 1).toFixed(1)};
          int k = int(min(w, ${(COLUMNS - 2).toFixed(1)})), row = int(look.y);
          return mix(texelFetch(path, ivec2(k, row), 0).xyz, texelFetch(path, ivec2(k + 1, row), 0).xyz, w - float(k));
        }
        void main() {
          // First it is drawn in to the tip of the root, then it climbs.
          float life = fract(look.x + time * (0.045 + look.z * 0.035));
          float come = min(1.0, life / 0.26);
          float u = max(0.0, (life - 0.26) / 0.74);
          float far = pow(1.0 - come, 1.5);
          float turn = far * 4.0;
          vec3 off = vec3(position.x * cos(turn) - position.z * sin(turn), position.y * 0.7, position.x * sin(turn) + position.z * cos(turn));
          vec3 p = along(u) + off * (0.5 + far * 13.0 + smoothstep(0.7, 1.0, u) * 2.0);
          vec4 v = modelViewMatrix * vec4(p, 1.0);
          vec3 hue = mix(vec3(0.16, 1.0, 0.78), vec3(1.0, 0.62, 0.24), smoothstep(${(ground + 3).toFixed(1)}, ${(ground + 11).toFixed(1)}, p.y));
          hue = mix(hue, vec3(0.66, 0.42, 1.0), smoothstep(${(fork - 5).toFixed(1)}, ${(fork + 6).toFixed(1)}, p.y));
          c = hue * (0.25 + look.w * look.w * 0.75) * smoothstep(0.0, 0.3, come) * smoothstep(1.0, 0.8, u) * smoothstep(4.0, 14.0, -v.z);
          gl_PointSize = min(scale * 0.02, (0.5 + look.w * 0.7) * scale / max(1.0, -v.z));
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: `uniform float fade; varying vec3 c;
        void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4((c * pow(max(0.0, 1.0 - d), 2.0) + smoothstep(0.35, 0.0, d) * c * 0.8) * fade, 1.0); }`,
    }),
  );

  const each = small ? 12 : 24;
  const heaps = new Float32Array(feet.length * each * 3);
  const shapes = new Float32Array(feet.length * each * 3);
  feet.forEach((foot, f) => {
    const out = foot.clone().setY(0).normalize();
    for (let i = 0; i < each; i++) {
      const k = (i + 0.5) / each;
      const a = i * 2.39996;
      const r = k * 9;
      // Most of it lies over the tip itself, the rest trails off beyond it.
      v.copy(foot).addScaledVector(out, (k - 0.2) * 13);
      v.x += Math.cos(a) * r * -out.z;
      v.z += Math.cos(a) * r * out.x;
      v.y += Math.sin(a) * r * 0.55 - k * 3;
      v.toArray(heaps, (f * each + i) * 3);
      shapes.set([5 + k * 11 + ((i * 7) % 5) * 0.9, 1 - k, f * 9 + i * 1.7], (f * each + i) * 3);
    }
  });
  const poolGeometry = new THREE.BufferGeometry();
  poolGeometry.setAttribute("position", new THREE.BufferAttribute(heaps, 3));
  poolGeometry.setAttribute("look", new THREE.BufferAttribute(shapes, 3));
  const pools = new THREE.Points(
    poolGeometry,
    new THREE.ShaderMaterial({
      uniforms: shared,
      ...PREMULTIPLIED,
      vertexShader: `
        attribute vec3 look; uniform float time; uniform float scale; varying float core; varying float id; varying float near;
        void main() {
          vec4 v = modelViewMatrix * vec4(position + vec3(sin(time * 0.3 + look.z), cos(time * 0.24 + look.z * 2.0), 0.0) * 0.5, 1.0);
          core = look.y; id = look.z;
          near = smoothstep(7.0, 26.0, -v.z);
          gl_Position = projectionMatrix * v;
          gl_PointSize = min(900.0, look.x * 1.6 * scale / max(1.0, -v.z));
        }`,
      fragmentShader: `
        uniform float time; uniform float fade; varying float core; varying float id; varying float near;
        ${NOISE}
        void main() {
          vec2 c = gl_PointCoord * 2.0 - 1.0;
          float r = length(c);
          if (r > 1.0) discard;
          // It is wound round and drawn towards the middle.
          float turn = (1.0 - r) * 2.4 + time * 0.12;
          vec2 q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * c;
          vec3 p = vec3(q * 1.7, id + time * 0.08);
          float body = noise(p);
          float fine = noise(p * 2.6 + body * 2.4);
          float thread = pow(1.0 - abs(noise(p * 1.9 + fine * 1.3 + 7.0) * 2.0 - 1.0), 7.0);
          float thick = smoothstep(0.3, 0.85, body * 0.6 + fine * 0.4 + 0.34 - r * 0.6) * smoothstep(1.0, 0.35, r);
          float beat = 0.8 + 0.2 * sin(time * 1.4 + id);
          float hot = core * core;
          vec3 hue = mix(vec3(0.05, 0.16, 0.6), vec3(0.03, 0.62, 0.55), smoothstep(0.1, 0.7, core + body - 0.5));
          vec3 light = hue * thick * (0.07 + hot * 0.2) + mix(vec3(0.1, 0.95, 0.8), vec3(0.9, 1.0, 0.9), hot) * thread * thick * smoothstep(1.0, 0.2, r) * (0.05 + hot * 0.85) * beat;
          gl_FragColor = vec4(light * near * fade, thick * (0.12 + hot * 0.3) * near * fade);
        }`,
    }),
  );
  sparks.frustumCulled = pools.frustumCulled = false;
  pools.renderOrder = 2;
  sparks.renderOrder = 3;
  return { sparks, pools, path };
}
