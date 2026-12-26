import * as THREE from "three";
import { NOISE, NOISE_UNIFORMS } from "./noise";

/** The wounds in the sky: ragged slits of light, one for each check still to run. */
export function createRift(seed: number) {
  const uniforms = { ...NOISE_UNIFORMS, time: { value: 0 }, open: { value: 0 }, seed: { value: seed }, shut: { value: 0 } };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 at; void main() { at = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 at; uniform float time; uniform float open; uniform float seed; uniform float shut;
        ${NOISE}
        void main() {
          float a = seed * 2.4;
          vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * at;
          float jag = (noise(vec3(p.y * 4.0, seed * 7.0, time * 0.25)) - 0.5) * 0.55 + (noise(vec3(p.y * 15.0, seed * 3.0, time * 0.7)) - 0.5) * 0.14;
          float wide = open * 0.16 * pow(max(0.0, 1.0 - p.y * p.y * 1.4), 1.5) + 0.0001;
          float d = abs(p.x - jag) / wide;
          float core = smoothstep(1.0, 0.45, d);
          float halo = exp(-abs(p.x - jag) * 7.0) * max(0.0, 1.0 - length(at)) * open;
          vec3 hot = mix(vec3(1.0, 0.07, 0.05), vec3(0.15, 1.0, 0.6), shut);
          vec3 c = hot * halo * 1.1 + mix(hot * 2.6, vec3(1.0, 0.95, 0.85) * 3.2, smoothstep(0.9, 0.2, d)) * core;
          gl_FragColor = vec4(c * max(0.0, 1.0 - length(at)), 1.0);
        }`,
    }),
  );
  mesh.renderOrder = 4;
  return { mesh, uniforms };
}
