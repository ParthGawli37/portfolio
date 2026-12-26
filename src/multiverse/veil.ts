import * as THREE from "three";
import { NOISE, NOISE_UNIFORMS } from "./noise";

/** Banks of dark dust in front of the tree, thick enough that it and its stars only half show through. They thin out round the star that the visitor points at. */
export function createVeil(small: boolean) {
  const count = small ? 26 : 60;
  const uniforms = {
    ...NOISE_UNIFORMS,
    time: { value: 0 },
    /** How much of it there is, 0 to 1. */
    thick: { value: 1 },
    /** The place where it parts, and how far. */
    gap: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
  const geometry = new THREE.BufferGeometry();
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `
        attribute vec4 corner; uniform float time; varying vec2 at; varying vec3 spot; varying float id; varying float front; varying float high;
        void main() {
          vec3 p = position + vec3(sin(time * 0.04 + corner.w * 3.0), sin(time * 0.06 + corner.w * 7.0) * 0.6, cos(time * 0.05 + corner.w)) * 1.4;
          vec4 v = modelViewMatrix * vec4(p, 1.0);
          float middle = (modelViewMatrix * vec4(0.0, p.y, 0.0, 1.0)).z;
          at = corner.xy; id = corner.w; high = p.y;
          // Those behind the tree must not cover what is in front of it.
          front = smoothstep(-6.0, 9.0, v.z - middle) * smoothstep(10.0, 34.0, -v.z);
          v.xy += corner.xy * corner.z * vec2(1.35, 1.0);
          spot = (inverse(viewMatrix) * v).xyz;
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: `
        uniform float time; uniform float thick; uniform vec4 gap; varying vec2 at; varying vec3 spot; varying float id; varying float front; varying float high;
        ${NOISE}
        void main() {
          float r = length(at);
          if (r > 1.0 || front * thick < 0.004) discard;
          vec3 p = vec3(at * 1.2, id + time * 0.012);
          float big = noise(p);
          float body = big * 0.5 + noise(p * 2.6 + big * 1.6) * 0.32 + noise(p * 6.5 + big * 2.0) * 0.18;
          float a = smoothstep(0.36, 0.86, body + 0.26 - r * 0.5) * smoothstep(1.0, 0.45, r);
          vec3 way = normalize(spot - cameraPosition);
          vec3 off = gap.xyz - cameraPosition;
          float aside = length(off - way * dot(off, way));
          a *= front * thick * (1.0 - gap.w * exp(-aside * aside * 0.03));
          // Teal low down and violet above, a little lighter on its upper folds.
          vec3 tint = mix(vec3(0.012, 0.05, 0.075), vec3(0.034, 0.028, 0.085), smoothstep(-28.0, 6.0, high + (big - 0.5) * 24.0));
          tint *= 0.35 + 1.3 * smoothstep(0.75, -0.65, -at.y * 0.7 + (body - 0.5) * 2.4);
          gl_FragColor = vec4(tint * a * 0.62, a * 0.6);
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 3.5;
  return {
    mesh,
    uniforms,
    /** Spreads it round a tree this wide, from `low` to `high`. */
    spread(wide: number, low: number, high: number) {
      const [spots, corners, index]: number[][] = [[], [], []];
      for (let i = 0; i < count; i++) {
        // Most of it hangs in the crown, where the stars are.
        const up = ((i * 0.618 + 0.2) % 1) ** 0.6;
        const a = i * 4.4429;
        const r = (0.45 + 0.6 * ((i * 0.377) % 1)) * wide * (0.6 + 0.5 * up);
        const size = ((small ? 11 : 8) + ((i * 0.713) % 1) * 7) * Math.max(1, wide / 36);
        for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          spots.push(Math.sin(a) * r, low + (high - low) * up, Math.cos(a) * r);
          corners.push(x, y, size, i * 5.3);
        }
        index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
      }
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(spots, 3));
      geometry.setAttribute("corner", new THREE.Float32BufferAttribute(corners, 4));
      geometry.setIndex(index);
    },
    dispose() {
      geometry.dispose();
      mesh.material.dispose();
    },
  };
}
