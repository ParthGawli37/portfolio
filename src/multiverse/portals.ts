import * as THREE from "three";
import { NOISE, NOISE_UNIFORMS } from "./noise";

/** Half the width of an opening, with the light around it, and of the hole itself. */
const HALF = 15;
const HOLE = 0.58;

const SHAPE = `
  varying vec2 at; uniform float time; uniform float open; uniform float seed; uniform float torn; uniform vec3 tint; uniform vec3 other;
  ${NOISE}
  /** Below 0 inside the opening, above 0 outside it. */
  float edgeOf(vec2 p) {
    if (torn > 0.5) {
      // A rip: long, narrow and ragged.
      float a = seed * 1.7;
      p = mat2(cos(a), sin(a), -sin(a), cos(a)) * p;
      float jag = (noise(vec3(p.y * 5.0, seed * 7.0, time * 0.3)) - 0.5) * 0.3 + (noise(vec3(p.y * 17.0, seed * 3.0, time * 0.8)) - 0.5) * 0.09;
      float wide = open * 0.44 * pow(max(0.0, 1.0 - p.y * p.y * 1.25), 0.8);
      return abs(p.x - jag * (0.4 + open * 0.6)) - wide;
    }
    // A portal: round, its rim boiling.
    float a = atan(p.y, p.x);
    vec2 way = vec2(cos(a), sin(a));
    return length(p) - open * ${HOLE.toFixed(2)} * (0.94 + 0.12 * noise(vec3(way * 3.0, seed + time * 0.7)));
  }`;
const VERTEX = `varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position * ${HALF.toFixed(1)}, 1.0); }`;

/** An opening into another universe, round or torn. What comes out of it passes through it. */
export function createPortal(seed: number, torn: boolean) {
  const uniforms = {
    ...NOISE_UNIFORMS,
    time: { value: 0 },
    open: { value: 0 },
    seed: { value: seed },
    torn: { value: torn ? 1 : 0 },
    tint: { value: new THREE.Color(0xffb060) },
    other: { value: new THREE.Color(0x183a7a) },
  };
  const quad = new THREE.PlaneGeometry(2, 2);
  /** The sky on the other side. It is solid, so it hides what has not come through yet. */
  const hole = new THREE.Mesh(
    quad,
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      vertexShader: VERTEX,
      fragmentShader: `${SHAPE}
        void main() {
          float e = edgeOf(at);
          if (e > 0.0 || open < 0.01) discard;
          float r = length(at);
          float a = atan(at.y, at.x) + (1.0 - r) * 5.0 - time * 0.9;
          vec3 p = vec3(cos(a) * r * 4.0, sin(a) * r * 4.0, time * 0.25 + seed);
          float gas = noise(p) * 0.6 + noise(p * 2.7 + 3.0) * 0.4;
          vec3 c = other * 0.12 + mix(other, tint, smoothstep(0.45, 0.85, gas)) * smoothstep(0.3, 0.85, gas) * 0.85;
          c += vec3(0.8, 0.9, 1.0) * step(0.985, hash(floor(vec3(at * 60.0, seed)))) * 0.7;
          c += mix(tint, vec3(1.0, 0.95, 0.85), 0.5) * exp(e * 26.0) * 1.8;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  const light = new THREE.Mesh(
    quad,
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: VERTEX,
      fragmentShader: `${SHAPE}
        void main() {
          float e = edgeOf(at);
          if (e < 0.0) discard;
          float r = length(at);
          vec2 way = at / max(r, 0.001);
          float flare = noise(vec3(way * 5.0, seed + time * 1.3));
          float sparks = pow(noise(vec3(way * 24.0, r * 5.0 - time * 2.4)), 5.0) * 5.0;
          vec3 c = mix(tint, vec3(1.0, 0.95, 0.85), exp(-e * 40.0)) * (exp(-e * 34.0) * 2.0 + exp(-e * 8.0) * (0.22 + flare * 0.5) + sparks * exp(-e * 11.0) * 0.8);
          gl_FragColor = vec4(c * open * smoothstep(1.0, 0.7, r), 1.0);
        }`,
    }),
  );
  light.renderOrder = 2;
  const group = new THREE.Group();
  group.add(hole, light);
  return {
    group,
    paint(tint: THREE.Color, other: THREE.Color) {
      uniforms.tint.value.copy(tint);
      uniforms.other.value.copy(other);
    },
    update(time: number, open: number) {
      uniforms.time.value = time;
      uniforms.open.value = open;
      group.visible = open > 0.005;
    },
    dispose() {
      quad.dispose();
      hole.material.dispose();
      light.material.dispose();
    },
  };
}
