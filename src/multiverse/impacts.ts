import * as THREE from "three";
import { NOISE, NOISE_UNIFORMS } from "./noise";

const POOL = 6;
const SECONDS = 2.6;

/** Worlds hitting worlds: a fireball, a ring that runs outward, and hot rock thrown clear. */
export function createImpacts(small: boolean) {
  const group = new THREE.Group();
  const quad = new THREE.PlaneGeometry(2, 2);
  const blasts = Array.from({ length: POOL }, (_, i) => {
    const uniforms = { ...NOISE_UNIFORMS, age: { value: 9 }, seed: { value: i * 3.7 }, power: { value: 1 } };
    const mesh = new THREE.Mesh(
      quad,
      new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          varying vec2 at; uniform float age; uniform float seed; uniform float power;
          ${NOISE}
          void main() {
            float r = length(at);
            vec2 way = at / max(r, 0.001);
            float ragged = noise(vec3(way * 3.0, seed + age * 0.8)) * 0.6 + noise(vec3(way * 9.0, seed - age)) * 0.4;
            float left = 1.0 - age;
            float ball = smoothstep(0.34 * (0.35 + age) * (0.6 + ragged * 0.8), 0.0, r) * left * left;
            float torn = noise(vec3(way * 26.0, seed + 7.0));
            float front = 0.95 * (1.0 - pow(1.0 - age, 2.6));
            float ring = smoothstep(0.022 + age * 0.03, 0.0, abs(r - front * (0.985 + ragged * 0.03))) * left * (0.35 + torn);
            float rays = pow(noise(vec3(way * 14.0, seed)), 5.0) * smoothstep(0.9, 0.1, r) * pow(left, 3.0) * 5.0;
            vec3 c = vec3(1.0, 0.86, 0.66) * ball * 5.0 + vec3(1.0, 0.36, 0.12) * (ring * 0.7 + rays) + vec3(1.0, 0.12, 0.04) * smoothstep(0.8, 0.0, r) * left * left * 0.35;
            gl_FragColor = vec4(c * power * smoothstep(1.0, 0.8, r), 1.0);
          }`,
      }),
    );
    mesh.renderOrder = 6;
    mesh.visible = false;
    group.add(mesh);
    return { mesh, uniforms, start: -99 };
  });

  const count = small ? 140 : 360;
  const rockUniforms = { since: { value: 99 }, reach: { value: 100 }, axis: { value: new THREE.Vector3(1, 0, 0) }, grit: { value: 1 } };
  const rocks = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.ShaderMaterial({
      uniforms: rockUniforms,
      vertexShader: `
        uniform float since; uniform float reach; uniform float grit; uniform vec3 axis; varying vec3 n; varying float heat;
        vec3 spread(float i) { return fract(sin(vec3(i * 12.98, i * 78.23, i * 37.71)) * 43758.5) * 2.0 - 1.0; }
        void main() {
          float id = float(gl_InstanceID) + 1.0;
          vec3 way = spread(id);
          // Rock leaves sideways, in the plane where the two met.
          way = normalize(way - axis * dot(way, axis) * 0.75);
          float speed = 0.25 + abs(spread(id + 500.0).x) * 0.9;
          float far = speed * (1.0 - exp(-since * 1.1)) * reach;
          float a = since * (1.0 + speed * 3.0) + id;
          mat3 spin = mat3(cos(a), sin(a), 0.0, -sin(a), cos(a), 0.0, 0.0, 0.0, 1.0);
          float size = pow(abs(spread(id + 900.0).y), 3.0) * 0.05 + 0.006;
          vec3 p = spin * position * size * grit * reach * smoothstep(3.6, 1.6, since) + way * far;
          n = spin * normal;
          heat = exp(-since * 1.7) * (1.2 - speed * 0.6);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `varying vec3 n; varying float heat;
        void main() { float lit = max(0.0, dot(normalize(n), normalize(vec3(-0.5, 0.6, 0.6)))); gl_FragColor = vec4(vec3(0.05, 0.035, 0.03) * (0.3 + lit * 2.0) + vec3(1.0, 0.3, 0.07) * heat * (0.25 + 1.4 * max(0.0, -normalize(n).y)), 1.0); }`,
    }),
    count,
  );
  rocks.frustumCulled = false;
  rocks.visible = false;
  group.add(rocks);
  let thrown = -99;
  let next = 0;

  return {
    group,
    /** One blow at a place in the group's own space. `grit` is the size of the rock it throws. */
    hit(time: number, at: THREE.Vector3, size: number, power: number, axis?: THREE.Vector3, grit = 1) {
      const b = blasts[next++ % POOL];
      b.start = time;
      b.mesh.position.copy(at);
      b.mesh.scale.setScalar(size);
      b.uniforms.power.value = power;
      if (!axis) return;
      thrown = time;
      rocks.position.copy(at);
      rockUniforms.reach.value = size;
      rockUniforms.grit.value = grit;
      rockUniforms.axis.value.copy(axis);
    },
    update(time: number, camera: THREE.Camera) {
      for (const b of blasts) {
        const age = (time - b.start) / SECONDS;
        b.mesh.visible = age >= 0 && age < 1;
        b.uniforms.age.value = age;
        b.mesh.quaternion.copy(camera.quaternion);
      }
      rockUniforms.since.value = time - thrown;
      rocks.visible = time - thrown < 3.6;
    },
    clear() {
      thrown = -99;
      for (const b of blasts) b.start = -99;
    },
    dispose() {
      quad.dispose();
      blasts.forEach((b) => b.mesh.material.dispose());
      rocks.geometry.dispose();
      rocks.material.dispose();
      rocks.dispose();
    },
  };
}
export type Impacts = ReturnType<typeof createImpacts>;
