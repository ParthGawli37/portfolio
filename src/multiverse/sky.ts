import * as THREE from "three";
import { POLE, createDeep } from "./deep";
import { NOISE, NOISE_UNIFORMS } from "./noise";
import { ON_SPHERE, type createBaker } from "./planets";

const NEBULA = `
  varying vec2 at;
  ${NOISE} ${ON_SPHERE}
  void main() {
    vec3 d = onSphere(at);
    vec3 p = d * 2.1;
    vec3 bend = vec3(fbm(p), fbm(p + 4.1), fbm(p + 8.3));
    float gas = smoothstep(0.42, 0.85, fbm(p * 1.2 + bend * 2.2));
    float dust = smoothstep(0.35, 0.75, ridge(p * 0.9 + bend * 1.6 + 6.0));
    float other = smoothstep(0.45, 0.8, fbm(p * 0.8 + bend * 1.3 + 12.0));
    gl_FragColor = vec4(gas * (1.0 - dust * 0.75), other * (1.0 - dust * 0.6), dust, 1.0);
  }`;

/** The far background, the stars, and the streaks of a jump. All of it travels with the camera. */
export function createSky(baker: ReturnType<typeof createBaker>, small: boolean) {
  const nebula = baker.bake(small ? 1024 : 2048, NEBULA, NOISE_UNIFORMS);
  const deep = createDeep(baker, small);
  const group = new THREE.Group();
  const uniforms = {
    gas: { value: nebula.texture },
    galaxy: { value: deep.galaxy },
    warm: { value: new THREE.Color(0x3a1668) },
    cold: { value: new THREE.Color(0x07304f) },
    horizon: { value: new THREE.Color(0x0a1020) },
    /** 1 over the street, 0 in open space. */
    ground: { value: 1 },
    doom: { value: 0 },
    /** 1 where the doom is a cold one: the blue of a screen that has crashed. */
    crash: { value: 0 },
    /** 1 where the tree is the only light there is. */
    dark: { value: 0 },
    /** The way from the eye to the tree. */
    lamp: { value: new THREE.Vector3(0, 0, -1) },
    time: { value: 0 },
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(900, 48, 32),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `varying vec2 at; varying vec3 way; void main() { at = uv; way = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 at; varying vec3 way;
        uniform sampler2D gas; uniform sampler2D galaxy; uniform vec3 warm; uniform vec3 cold; uniform vec3 horizon; uniform float ground; uniform float doom; uniform float crash; uniform float time; uniform float dark; uniform vec3 lamp;
        void main() {
          vec3 g = texture2D(gas, at).rgb;
          vec3 drift = texture2D(gas, at * vec2(1.0, 1.0) + vec2(time * 0.002, 0.0)).rgb;
          vec3 c = vec3(0.004, 0.005, 0.012) + warm * g.r * 0.9 + cold * drift.g * 0.8;
          // Out in space, clouds of rose and gold with dark lanes through them.
          float far = 1.0 - ground;
          c += far * (vec3(0.2, 0.05, 0.13) * pow(drift.g, 1.3) + vec3(0.05, 0.045, 0.16) * g.r + vec3(0.3, 0.13, 0.035) * pow(g.r * drift.g, 1.2) * 1.6 + vec3(0.03, 0.02, 0.045)) * (1.0 - g.b * 0.7);
          // Round the tree there is almost nothing: gas shows only where the tree's light reaches it.
          float reach = acos(clamp(dot(way, lamp), -1.0, 1.0));
          float lit = 0.035 + 0.34 * exp(-reach * 2.3);
          vec3 teal = mix(vec3(0.03, 0.34, 0.36), vec3(0.24, 0.12, 0.62), smoothstep(-0.35, 0.4, way.y - lamp.y));
          vec3 deep = vec3(0.0012, 0.0014, 0.003) + (teal * pow(g.r, 1.6) * 1.1 + vec3(0.1, 0.12, 0.5) * pow(drift.g, 2.0) * 0.7) * lit * (1.0 - g.b * 0.9);
          vec3 band = texture2D(galaxy, at).rgb;
          deep += band * band * 0.11;
          c = mix(c, deep, dark);
          vec3 burning = mix(vec3(0.09, 0.004, 0.008), vec3(0.42, 0.025, 0.02), pow(drift.r, 1.4)) + vec3(1.0, 0.35, 0.12) * pow(drift.g, 4.0) * 0.55;
          vec3 frozen = mix(vec3(0.003, 0.01, 0.026), vec3(0.018, 0.085, 0.15), pow(drift.r, 1.4)) + vec3(0.12, 0.45, 0.62) * pow(drift.g, 4.0) * 0.5;
          c = mix(c, mix(burning, frozen, crash), doom * 0.85);
          float low = exp(-max(0.0, way.y) * 7.0);
          c = mix(c, mix(horizon, mix(vec3(0.34, 0.04, 0.02), vec3(0.045, 0.14, 0.2), crash), doom), low * ground);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  dome.renderOrder = -2;

  const count = small ? 3400 : 9000;
  const spots = new Float32Array(count * 3);
  const looks = new Float32Array(count * 2);
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    v.randomDirection();
    // More than half of them crowd into the band of the galaxy.
    if (i % 5 > 1) v.addScaledVector(POLE, -v.dot(POLE) * (1 - 0.3 * Math.random())).normalize();
    v.multiplyScalar(820).toArray(spots, i * 3);
    looks.set([Math.random() ** (i % 5 > 1 ? 14 : 8), Math.random()], i * 2);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.BufferAttribute(spots, 3));
  starGeometry.setAttribute("look", new THREE.BufferAttribute(looks, 2));
  const starUniforms = { scale: { value: 1 }, fade: { value: 1 }, time: uniforms.time };
  const stars = new THREE.Points(
    starGeometry,
    new THREE.ShaderMaterial({
      uniforms: starUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec2 look; uniform float scale; uniform float time; varying vec3 c;
        void main() {
          float twinkle = 0.75 + 0.25 * sin(time * (0.6 + look.y * 2.0) + look.y * 60.0);
          c = mix(vec3(0.65, 0.78, 1.0), vec3(1.0, 0.85, 0.68), look.y) * (0.32 + look.x * 2.2) * twinkle;
          gl_PointSize = scale * (1.0 + look.x * 2.6);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `uniform float fade; varying vec3 c; void main() { gl_FragColor = vec4(c * fade, smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5))); }`,
    }),
  );
  stars.renderOrder = -1;
  group.add(dome, stars, deep.group);

  // Streaks, seen only while jumping. They live in front of the camera.
  const lines = small ? 260 : 620;
  const ends = new Float32Array(lines * 6);
  const tails = new Float32Array(lines * 4);
  for (let i = 0; i < lines; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 2.5 + Math.random() ** 0.6 * 26;
    const seed = Math.random();
    for (const end of [0, 1]) {
      ends.set([Math.cos(a) * r, Math.sin(a) * r, 0], i * 6 + end * 3);
      tails.set([end, seed], i * 4 + end * 2);
    }
  }
  const streakGeometry = new THREE.BufferGeometry();
  streakGeometry.setAttribute("position", new THREE.BufferAttribute(ends, 3));
  streakGeometry.setAttribute("tail", new THREE.BufferAttribute(tails, 2));
  const streakUniforms = { warp: { value: 0 }, run: { value: 0 }, tint: { value: new THREE.Color(0x9fc4ff) } };
  const streaks = new THREE.LineSegments(
    streakGeometry,
    new THREE.ShaderMaterial({
      uniforms: streakUniforms,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec2 tail; uniform float warp; uniform float run; varying float glow;
        void main() {
          float z = -mod(tail.y * 130.0 - run, 130.0) - tail.x * (2.0 + warp * 46.0);
          glow = warp * (1.0 - tail.x) * smoothstep(-130.0, -50.0, z);
          gl_Position = projectionMatrix * vec4(position.xy, z, 1.0);
        }`,
      fragmentShader: `uniform vec3 tint; varying float glow; void main() { gl_FragColor = vec4(mix(tint, vec3(1.0), 0.4) * glow * 1.6, 1.0); }`,
    }),
  );
  streaks.frustumCulled = false;
  streaks.renderOrder = 5;

  return {
    group,
    streaks,
    uniforms,
    starUniforms,
    streakUniforms,
    update(time: number, dt: number, warp: number, camera: THREE.Camera, sights: boolean) {
      group.position.copy(camera.position);
      uniforms.time.value = time;
      deep.update(time, sights ? uniforms.dark.value : 0);
      streakUniforms.warp.value = warp;
      streakUniforms.run.value += dt * (30 + warp * 260);
      streaks.visible = warp > 0.01;
      starUniforms.fade.value = (1 - uniforms.doom.value * 0.8) * (1 - uniforms.dark.value * 0.35);
    },
    dispose() {
      nebula.dispose();
      deep.dispose();
      for (const o of [dome, stars, streaks]) {
        o.geometry.dispose();
        o.material.dispose();
      }
    },
  };
}
