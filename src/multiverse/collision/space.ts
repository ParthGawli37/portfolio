import * as THREE from "three";
import { disposeAll } from "../dispose";
import { createImpacts } from "../impacts";
import { NOISE, NOISE_UNIFORMS } from "../noise";
import type { Earth } from "./earths";
import { createRubble } from "./facades";
import { SMASH_END, createSmash } from "./smash";
import pieces from "./smash.txt?raw";

const HOME = new THREE.Vector3(-55, -112, 0);
const WAY = new THREE.Vector3(117, 205, -25).normalize();
const [RA, RB] = [100, 128];
/** Where they touch. */
export const MEET = HOME.clone().addScaledVector(WAY, RA);
/** The simulation lies with its first axis from one earth to the other, and its second across the picture. */
const ACROSS = new THREE.Vector3().crossVectors(WAY, new THREE.Vector3(72, -28, -152)).normalize();
const DEPTH = new THREE.Vector3().crossVectors(WAY, ACROSS);
/** They do not meet head-on. */
const COURSE = WAY.clone().multiplyScalar(2.91).addScaledVector(ACROSS, 0.89).normalize();
/** How far each stands from the meeting point, beyond its own size, when the simulation begins. */
const TOUCH = 2.3;
/** Seconds that the picture stands still when they hit. */
export const FREEZE = 0.3;
const SUN = new THREE.Vector3(-0.95, 0.34, 0.12).normalize();

const LIGHT = `
  uniform vec3 meet; uniform float shock;
  vec3 lightOn(vec3 p, vec3 n) {
    vec3 l = meet - p;
    float d = length(l);
    return vec3(3.0, 2.85, 2.65) * max(0.0, dot(n, vec3(${SUN.toArray().map((v) => v.toFixed(4)).join(",")}))) + vec3(0.05, 0.08, 0.14) + vec3(1.0, 0.36, 0.09) * max(0.0, dot(n, l / d) * 0.8 + 0.2) * shock * 9.0 / (1.0 + d * d * 0.0011);
  }
  vec3 air(vec3 c, vec3 p) { return c; }`;

/** Both earths from outside. Here they touch. */
export function createSpace(earths: [Earth, Earth], small: boolean) {
  const group = new THREE.Group();
  const smash = createSmash(pieces, earths, small);
  smash.lay(new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeBasis(WAY, ACROSS, DEPTH)), MEET);
  group.add(smash.group);
  const uniforms = { ...NOISE_UNIFORMS, burst: { value: 0 }, meet: { value: MEET.clone() }, shock: { value: 0 }, time: { value: 0 }, pull: { value: 0 } };
  const fire = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 at; uniform float shock; uniform float time; uniform float burst;
        ${NOISE}
        void main() {
          // Wide along the line between them, thin across it
          float r = length(at * vec2(1.0, 3.4));
          float n = fbm(vec3(at * vec2(4.0, 8.0) - normalize(at + 0.0001) * time * 0.09, time * 0.05));
          float torn = smoothstep(0.38, 0.72, n);
          float hot = exp(-r * 7.0), wide = exp(-r * 2.7);
          vec3 c = vec3(1.0, 0.72, 0.42) * hot * 3.2 + vec3(1.0, 0.3, 0.07) * wide * torn * 1.5 + vec3(0.8, 0.13, 0.03) * exp(-length(at) * 3.2) * 0.28 * (0.5 + n);
          // Lines of force, as a comic draws them
          vec2 d = at / max(length(at), 0.001);
          float ray = pow(noise(vec3(d * 21.0, floor(time * 9.0) * 0.37)), 7.0) * 2.4;
          c += vec3(1.0, 0.62, 0.34) * ray * burst * smoothstep(1.0, 0.25, length(at)) * smoothstep(0.03, 0.2, length(at));
          gl_FragColor = vec4(c * shock * smoothstep(1.0, 0.7, length(at)), 1.0);
        }`,
    }),
  );
  fire.renderOrder = 3;
  fire.position.copy(MEET);
  group.add(fire);

  const [side, up] = [new THREE.Vector3(0, 0, 1).cross(WAY).normalize(), new THREE.Vector3()];
  up.crossVectors(WAY, side);
  const v = new THREE.Vector3();
  group.add(
    createRubble(small ? 130 : 420, 16, (r) => {
      const a = r() * Math.PI * 2;
      const far = 22 + r() ** 0.8 * 125;
      // Between the two, where the gap widens with the distance
      v.copy(MEET).addScaledVector(side, Math.cos(a) * far).addScaledVector(up, Math.sin(a) * far).addScaledVector(WAY, (r() - 0.5) * (4 + far * 0.32));
      return { at: [v.x, v.y - 8, v.z], size: 0.28 + r() ** 5 * 2.4 };
    }, uniforms, LIGHT),
  );
  const impacts = createImpacts(small);
  group.add(impacts.group);

  const [a, b] = [HOME.clone(), new THREE.Vector3()];
  return {
    group,
    impacts,
    axis: WAY,
    resize: smash.resize,
    /**
     * `gap` is the room left between them. `hit` counts the seconds since they touched; it is
     * negative before that, and from then on the pieces take the place of the two earths.
     */
    update(time: number, gap: number, hit: number, strength: number, camera: THREE.Camera) {
      const broken = hit >= 0;
      const room = broken ? 0 : gap;
      a.copy(HOME).addScaledVector(WAY, -TOUCH).addScaledVector(COURSE, -room * 0.68);
      b.copy(MEET).addScaledVector(WAY, RB + TOUCH).addScaledVector(COURSE, room * 0.32);
      const s = Math.max(0, hit - FREEZE);
      // Slow at first, so that the eye can follow the shock around the globe
      const t = Math.min(SMASH_END, 0.27 * s + 0.05 * s * s);
      const heat = strength * (broken ? 0.95 * Math.exp(-t * 1.1) : THREE.MathUtils.clamp(1.05 - gap / 60, 0.12, 1.05));
      uniforms.time.value = time;
      uniforms.shock.value = heat;
      uniforms.burst.value = broken ? Math.exp(-t * 3) : 0;
      uniforms.pull.value = strength;
      fire.quaternion.copy(camera.quaternion);
      // The flat side of the fire follows the line between them.
      v.copy(WAY).applyQuaternion(camera.quaternion.clone().invert());
      fire.rotateZ(Math.atan2(v.y, v.x) - Math.PI / 2 + t * 0.12);
      fire.scale.setScalar(75 + heat * 42 + (broken ? 60 + t * 50 : 0));
      if (!broken) {
        earths[0].group.rotation.set(0.5, 3.6 + time * 0.012, -0.3);
        earths[1].group.rotation.set(0.35, 2.1 - time * 0.01, 0.2);
      }
      earths.forEach((e, i) => {
        e.place(i ? b : a, i ? RB : RA, time);
        e.body.visible = !broken;
        const u = e.uniforms;
        u.sun.value.copy(SUN);
        u.bright.value = 3;
        u.toward.value.copy(WAY).multiplyScalar(i ? -1 : 1);
        u.fire.value = broken ? 1 : heat;
        u.thin.value = broken ? Math.max(0, 1 - t * 5) : 1;
        const other = i ? a : b;
        u.other.value.set(other.x, other.y, other.z, broken ? 0 : i ? RA : RB);
      });
      smash.group.visible = broken;
      if (broken) smash.show(t);
      impacts.update(time, camera);
    },
    dispose() {
      impacts.dispose();
      smash.dispose();
      disposeAll(group);
    },
  };
}
