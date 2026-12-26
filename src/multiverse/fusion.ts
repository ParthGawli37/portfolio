import * as THREE from "three";
import type { Impacts } from "./impacts";
import { NOISE, NOISE_UNIFORMS } from "./noise";
import type { Planet } from "./planets";
import { createPortal } from "./portals";
import { createShatter } from "./shatter";
import type { Universe } from "./universes";

const RADIUS = 11;
/** The first earth comes through at EMERGE; the first two meet at FIRST, and the last lands at LAST. */
const EMERGE = 1.1;
const FIRST = 3.7;
const LAST = 8.4;
/** How long an earth takes to come through. */
const THROUGH = 1.2;
/** When the camera starts to fall, and when it reaches the ground. */
const DIVE = 10.6;
export const FUSION_SECONDS = 12.8;
/** When each part of the scene begins. */
export const FUSION_PARTS = [0, 1.7, FIRST - 0.2, LAST + 0.2];
/** The moment that shows best when nothing may move. */
export const FUSION_STILL = 3.86;

const { clamp, lerp } = THREE.MathUtils;
/** The side the scene is played towards. */
const SIDE = 0.8;
const smooth = (k: number) => k * k * (3 - 2 * k);

interface Falling {
  world: Universe;
  planet: Planet;
}

/** Portals and rifts open all over the sky, an earth comes out of each, and they collide until one patched globe is left. */
export function createFusion(impacts: Impacts, small: boolean) {
  const group = new THREE.Group();
  const uniforms = {
    ...NOISE_UNIFORMS,
    skin: { value: null as THREE.DataTexture | null },
    owner: { value: null as THREE.DataTexture | null },
    landed: { value: 0 },
    time: { value: 0 },
  };
  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(1, 128, 80),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        varying vec2 at; varying vec3 spot; varying vec3 n; varying vec3 own;
        uniform sampler2D owner; uniform float landed;
        void main() {
          at = uv; own = position;
          // No two pieces sit at the same height.
          float piece = texture2D(owner, uv).r * 255.0;
          float up = fract(piece * 0.618) * 0.11 * step(piece + 0.5, landed);
          vec4 w = modelMatrix * vec4(position * (1.0 + up), 1.0);
          spot = w.xyz; n = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `
        varying vec2 at; varying vec3 spot; varying vec3 n; varying vec3 own;
        uniform sampler2D skin; uniform sampler2D owner; uniform float landed; uniform float time;
        ${NOISE}
        void main() {
          vec4 ground = texture2D(skin, at);
          float piece = texture2D(owner, at).r * 255.0;
          float here = smoothstep(0.0, 1.2, landed - piece);
          float light = max(0.0, dot(normalize(n), normalize(vec3(0.62, 0.34, 0.7))));
          float grain = smoothstep(0.3, 0.72, fbm(own * 5.0 + piece)) * (0.55 + 0.9 * noise(own * 34.0));
          vec3 solid = ground.rgb * ground.rgb * (0.12 + grain * 0.75) * (0.04 + light * 1.25);
          float flow = fbm(own * 3.0 + vec3(0.0, time * 0.12, 0.0));
          vec3 molten = mix(vec3(0.5, 0.03, 0.01), vec3(1.0, 0.6, 0.2) * 2.2, smoothstep(0.35, 0.7, flow));
          float seam = smoothstep(0.55, 1.0, ground.a) * (0.7 + 0.6 * noise(own * 9.0 + time * 0.5));
          vec3 c = mix(molten, solid, here) + vec3(1.0, 0.2, 0.06) * seam * seam * 2.2 * here;
          float rim = pow(1.0 - max(0.0, dot(normalize(n), normalize(cameraPosition - spot))), 3.0);
          gl_FragColor = vec4(c + vec3(1.0, 0.16, 0.06) * rim * 0.6, 1.0);
        }`,
    }),
  );
  group.add(globe);
  const shatter = createShatter(small);
  group.add(shatter.mesh);
  const colorA = new THREE.Color();
  const colorB = new THREE.Color();

  const openings = Array.from({ length: small ? 6 : 9 }, (_, i) => {
    const portal = createPortal(i * 1.37 + 0.4, i % 3 === 1);
    group.add(portal.group);
    return { ...portal, at: new THREE.Vector3(), way: new THREE.Vector3() };
  });
  let used = 0;

  let falling: Falling[] = [];
  let ways: THREE.Vector3[] = [];
  let baked = "";
  let hits = 0;

  /** Which project owns each point of the globe, and how near that point is to a border. */
  function bake() {
    const key = falling.map((f) => f.world.id).join();
    if (key === baked) return;
    baked = key;
    const [w, h] = [512, 256];
    const colors = falling.map(({ world }) => [world.colors[1], world.colors[2]].map((c) => new THREE.Color(c).offsetHSL((world.seed - 0.5) * 0.12, 0, 0)));
    const skin = new Uint8Array(w * h * 4);
    const owner = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const a = ((x + 0.5) / w) * Math.PI * 2;
        const b = (1 - (y + 0.5) / h) * Math.PI;
        const wave = Math.sin(a * 5 + b * 7) * 0.05;
        const [px, py, pz] = [-Math.cos(a + wave) * Math.sin(b), Math.cos(b + wave), Math.sin(a + wave) * Math.sin(b)];
        let [first, second, own] = [-2, -2, 0];
        ways.forEach((d, i) => {
          const near = px * d.x + py * d.y + pz * d.z;
          if (near > first) [second, first, own] = [first, near, i];
          else if (near > second) second = near;
        });
        const at = (y * w + x) * 4;
        const [low, high] = colors[own];
        const mix = 0.5 + 0.5 * Math.sin(x * 0.11 + own * 2) * Math.cos(y * 0.13 + own);
        skin[at] = Math.sqrt(lerp(low.r, high.r, mix)) * 255;
        skin[at + 1] = Math.sqrt(lerp(low.g, high.g, mix)) * 255;
        skin[at + 2] = Math.sqrt(lerp(low.b, high.b, mix)) * 255;
        skin[at + 3] = clamp(1 - (Math.acos(clamp(second, -1, 1)) - Math.acos(clamp(first, -1, 1))) * 9, 0, 1) * 255;
        owner[at] = own;
      }
    uniforms.skin.value?.dispose();
    uniforms.owner.value?.dispose();
    const texture = (data: Uint8Array, filter: THREE.MagnificationTextureFilter) => {
      const t = new THREE.DataTexture(data, w, h);
      t.wrapS = THREE.RepeatWrapping;
      t.minFilter = t.magFilter = filter;
      t.needsUpdate = true;
      return t;
    };
    uniforms.skin.value = texture(skin, THREE.LinearFilter);
    uniforms.owner.value = texture(owner, THREE.NearestFilter);
  }

  const spot = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const from = new THREE.Vector3();
  const bend = new THREE.Vector3();
  const to = new THREE.Vector3();
  /** The first two arrive together, the rest one after another. */
  const arrival = (i: number) => (i < 2 ? FIRST : FIRST + 0.6 + ((LAST - FIRST - 0.6) * (i - 1)) / Math.max(1, falling.length - 2));

  return {
    group,
    begin(worlds: Falling[]) {
      falling = worlds.slice(0, 200);
      hits = 0;
      shatter.clear();
      const n = falling.length;
      ways = falling.map((_, i) => {
        const y = 1 - (2 * (i + 0.5)) / n;
        const a = i * 2.39996;
        return new THREE.Vector3(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
      });
      // The two that meet first come from either side.
      ways[0]?.set(-0.8, 0.1, 0.6).normalize();
      ways[1]?.set(0.8, -0.1, 0.6).normalize();
      bake();
      used = Math.min(openings.length, n);
      openings.forEach((o, i) => {
        const colors = falling[i]?.world.colors;
        if (colors) o.paint(new THREE.Color(colors[3]), new THREE.Color(colors[1]).lerp(new THREE.Color(0x2a4fb0), 0.5));
      });
    },
    /** Returns how hard the last blow of this frame was, if there was one. */
    update(t: number, time: number, camera: THREE.PerspectiveCamera, tall: boolean) {
      uniforms.time.value = time;
      shatter.update(time);
      let blow = 0;
      let landed = 0;
      const waves = Math.ceil(falling.length / Math.max(1, used));
      const between = Math.min(1.35, 2.8 / Math.max(1, waves - 1));
      const comes = (i: number) => EMERGE + (i % used) * 0.13 + Math.floor(i / used) * between;
      const lastOut = falling.length ? comes(falling.length - 1) + THROUGH : 0;
      // The openings stand in a wide ring behind the middle of the picture and face the viewer.
      openings.forEach((o, i) => {
        // The first two are at opposite ends, then the gaps fill.
        const a = Math.PI - (i % 2) * Math.PI + (Math.floor(i / 2) * 2 * Math.PI) / used + 0.12 * Math.sin(i * 5);
        o.at.set(Math.cos(a) * (tall ? 23 : 50), Math.sin(a) * (tall ? 40 : 25) + (tall ? 6 : 2), -16 + 7 * Math.sin(i * 2.4)).applyAxisAngle(THREE.Object3D.DEFAULT_UP, SIDE);
        o.way.set(Math.sin(SIDE), 0, Math.cos(SIDE)).multiplyScalar(1.25).addScaledVector(o.at, -0.7 / o.at.length()).normalize();
        o.group.position.copy(o.at);
        o.group.lookAt(axis.copy(o.at).add(o.way));
        const start = 0.15 + i * 0.14;
        o.update(time, i < used ? smooth(clamp((t - start) / 0.9, 0, 1)) * (1 - smooth(clamp((t - lastOut - 0.3 - i * 0.05) / 0.8, 0, 1))) : 0);
      });
      falling.forEach(({ world, planet }, i) => {
        const when = arrival(i);
        const start = comes(i);
        const o = openings[i % used];
        if (t >= when) landed = i + 1;
        const out = smooth(clamp((t - start) / THROUGH, 0, 1));
        // Then faster and faster, on a path that curls in.
        const k = clamp((t - start - THROUGH * 0.8) / Math.max(0.1, when - start - THROUGH * 0.8), 0, 1) ** 2.4;
        from.copy(o.at).addScaledVector(o.way, lerp(-9, 9, out));
        bend.copy(o.at).addScaledVector(o.way, 34);
        spot.copy(ways[i]);
        if (i < 2) spot.applyAxisAngle(THREE.Object3D.DEFAULT_UP, SIDE);
        to.copy(spot).multiplyScalar(i < 2 ? 3.4 : RADIUS * 0.75);
        const m = 1 - k;
        planet.group.position.set(0, 0, 0).addScaledVector(from, m * m).addScaledVector(bend, 2 * m * k).addScaledVector(to, k * k);
        planet.group.scale.setScalar(Math.max(0.001, world.size * 1.75 * (0.35 + 0.65 * out)));
        planet.group.visible = t > start && t < when;
        planet.update(time + world.seed * 100);
        planet.skin(0.5 * (1 - k));
        planet.strain(k, axis.copy(planet.group.position).negate().normalize());
        if (i === hits && t >= when) {
          hits++;
          axis.copy(planet.group.position).negate().normalize();
          shatter.burst(time, planet.group.position, world.size * 1.75, axis, colorA.set(world.colors[1]), colorB.set(world.colors[2]));
          blow = i === 1 ? 1 : 0.5 + (i / falling.length) * 0.5;
          impacts.hit(time, axis.copy(spot).multiplyScalar(i < 2 ? 1 : RADIUS), i === 1 ? 40 : 11 + world.size * 3, i === 1 ? 0.7 : 0.35, i % 3 === 1 ? spot : undefined, 0.45);
        }
      });
      uniforms.landed.value = landed + clamp((t - LAST) * 2, 0, 1.3);
      const grown = clamp((t - FIRST) / (LAST - FIRST), 0, 1);
      globe.visible = t > FIRST;
      globe.scale.setScalar(RADIUS * (0.3 + 0.7 * Math.sqrt(grown)));

      const dive = clamp((t - DIVE) / (FUSION_SECONDS - DIVE), 0, 1);
      const around = SIDE - 0.2 + t * 0.035;
      const far = lerp(lerp(84, 42, smooth(clamp((t - 1) / (DIVE - 1), 0, 1))), RADIUS * 1.12, dive ** 2.4) * (tall ? lerp(1.5, 1, dive) : 1);
      camera.position.set(Math.sin(around) * far, far * 0.22 * (1 - dive), Math.cos(around) * far);
      // Beside the words, not behind them, until the fall begins.
      axis.set(Math.cos(around), 0, -Math.sin(around)).multiplyScalar(tall ? 0 : -9 * (1 - dive));
      camera.lookAt(axis.setY(tall ? -10 * (1 - dive) : -3 * (1 - dive)));
      return blow;
    },
    dispose() {
      openings.forEach((o) => o.dispose());
      shatter.dispose();
      globe.geometry.dispose();
      globe.material.dispose();
      uniforms.skin.value?.dispose();
      uniforms.owner.value?.dispose();
    },
  };
}
