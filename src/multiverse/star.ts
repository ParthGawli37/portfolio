import * as THREE from "three";

const quad = new THREE.PlaneGeometry(2, 2);

export interface Star {
  mesh: THREE.Mesh;
  /** Half its width from the tip of one ray to the tip of the other. */
  size: (value: number) => void;
  /** 0 out, 1 as bright as it gets. */
  bright: (value: number) => void;
  /** How red it flickers when it is about to hit another. */
  doom: (value: number) => void;
  update: (time: number) => void;
  dispose: () => void;
}

/** A universe from outside: a point of light with four rays, like a plus sign. It always faces the viewer. `lift` brings it in front of what it hangs on. */
export function createStar(tint: THREE.ColorRepresentation, seed: number, lift = 2.5): Star {
  const uniforms = {
    // Seen from afar all stars are nearly white, with only a hint of their own colour.
    tint: { value: new THREE.Color(tint).lerp(new THREE.Color(0.62, 0.74, 1), 0.6) },
    seed: { value: seed },
    lift: { value: lift },
    size: { value: 1 },
    bright: { value: 1 },
    doom: { value: 0 },
    time: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 at; uniform float size; uniform float lift;
      void main() {
        at = position.xy;
        vec4 v = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        v.z += min(lift, -v.z * 0.4);
        v.xy += position.xy * size;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `
      varying vec2 at; uniform vec3 tint; uniform float seed; uniform float bright; uniform float time; uniform float doom;
      float ray(vec2 p, float reach, float thin) {
        float left = max(0.0, 1.0 - abs(p.x) / reach);
        return left * left * exp(-abs(p.y) / (thin * (0.25 + left)));
      }
      void main() {
        float r = length(at);
        float beat = 1.0 + 0.1 * sin(time * (1.1 + seed) + seed * 40.0) + 0.05 * sin(time * 5.3 + seed * 90.0);
        float reach = (0.55 + 0.45 * bright) * beat;
        float cross = ray(at, reach, 0.02) + ray(at.yx, reach, 0.02);
        vec2 slant = vec2(at.x + at.y, at.x - at.y) * 0.7071;
        cross += 0.35 * (ray(slant, reach * 0.3, 0.012) + ray(slant.yx, reach * 0.3, 0.012));
        float core = exp(-r * r * 700.0) * 3.0 + exp(-r * 22.0) * 0.9;
        float halo = exp(-r * 4.6) * 0.3 * smoothstep(1.0, 0.4, r);
        vec3 own = mix(tint, vec3(1.0, 0.08, 0.04), doom * (0.6 + 0.4 * sin(time * 9.0 + seed * 20.0)));
        vec3 c = own * (halo + cross * 1.2) + vec3(1.0, 0.97, 0.92) * (core + cross * cross * 0.9);
        gl_FragColor = vec4(c * bright * (0.7 + 0.5 * bright) * beat, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(quad, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return {
    mesh,
    size: (value) => void (uniforms.size.value = value),
    bright(value) {
      uniforms.bright.value = value;
      mesh.visible = value > 0.004;
    },
    doom: (value) => void (uniforms.doom.value = value),
    update: (time) => void (uniforms.time.value = time),
    dispose: () => material.dispose(),
  };
}
