import * as THREE from "three";
import { NOISE, NOISE_UNIFORMS } from "./noise";

/** Seconds inside it on the way to an earth, and how long its far end takes to open. */
const THROUGH = 1.9;
const EXIT = 1.15;
/** On the way out of a star its mouth swallows the picture, then the tree is on the other side. */
const SWALLOW = 0.5;

const FRAGMENT = `
  varying vec2 at; uniform float time; uniform float mouth; uniform float far; uniform float aspect; uniform vec2 middle;
  uniform vec3 tint; uniform vec3 other; uniform sampler2D before; uniform float held; uniform float seed;
  ${NOISE}
  const float TURN = 6.2831853;
  /** Stars on the wall: long streaks near the eye, points far down. */
  vec3 stars(float a, float z, float round_, float deep, float some) {
    vec2 g = vec2(a / TURN * round_, z * deep);
    vec2 cell = vec2(mod(floor(g.x), round_), floor(g.y));
    vec4 pick = textureLod(grains, (vec3(cell, round_ + seed * 7.0) + 0.5) / 32.0, 0.0);
    vec2 d = fract(g) - 0.25 - pick.xy * 0.5;
    d.y *= 0.8;
    return mix(vec3(0.7, 0.82, 1.0), vec3(1.0, 0.82, 0.62), pick.y) * step(1.0 - some, pick.z) * exp(-dot(d, d) * 260.0) * (0.35 + pick.w);
  }
  /** Whole galaxies, each turned its own way, that drift past. */
  vec3 galaxies(float a, float z) {
    vec2 g = vec2(a / TURN * 6.0, z * 0.95);
    vec2 cell = vec2(mod(floor(g.x), 6.0), floor(g.y));
    vec4 pick = textureLod(grains, (vec3(cell, 19.0 + seed * 5.0) + 0.5) / 32.0, 0.0);
    vec2 d = (fract(g) - 0.5 - (pick.xy - 0.5) * 0.24) * 2.1;
    float lean = pick.w * TURN;
    d = mat2(cos(lean), sin(lean), -sin(lean), cos(lean)) * d;
    d.y *= 1.4 + pick.x * 1.6;
    float r = length(d);
    if (r > 1.0 || pick.z < 0.36) return vec3(0.0);
    float arms = 0.5 + 0.5 * cos(2.0 * atan(d.y, d.x) + 7.0 * log(r + 0.05) - time * 0.6);
    float dust = noise(vec3(d * 7.0, pick.x * 30.0));
    float disc = exp(-r * 4.2) * (0.15 + arms * arms * 1.5) * (0.45 + dust) * smoothstep(1.0, 0.55, r);
    vec3 arm = mix(vec3(0.36, 0.55, 1.0), mix(vec3(1.0, 0.42, 0.72), vec3(0.3, 0.95, 0.85), pick.y), pick.x);
    return arm * disc * 1.5 + vec3(1.0, 0.86, 0.66) * exp(-r * r * 60.0) * 1.1;
  }
  void main() {
    vec2 p = (at - middle) * vec2(aspect, 1.0);
    float from = length(p);
    float rim = (noise(vec3(p / max(from, 0.001) * 3.0, time * 1.2 + seed)) - 0.5) * 0.16;
    // The mouth grows from the star; the far end opens in the middle of the picture.
    float wide = max(aspect, 1.0) * 1.35 + 1.0;
    float shore = mouth * wide - from + rim * min(1.0, mouth * 5.0);
    float shine = exp(-abs(shore) * 9.0) * step(0.001, mouth) * smoothstep(1.0, 0.7, mouth);
    if (shore < 0.0) {
      vec3 light = tint * shine * 0.9;
      gl_FragColor = held > 0.5 ? vec4(texture2D(before, at * 0.5 + 0.5).rgb + light, 1.0) : vec4(light, 0.0);
      return;
    }
    float gone = from - far * wide - rim * min(1.0, far * 6.0);
    if (far > 0.0 && gone < 0.0) {
      gl_FragColor = vec4(tint * exp(gone * 16.0) * 0.8 * (1.0 - far), 0.0);
      return;
    }
    // The tube bends, more so the further down one looks.
    vec2 q = p + vec2(sin(time * 0.9 + seed), cos(time * 0.7 + seed * 2.0)) * 0.16 * exp(-from * 2.2);
    float r = max(length(q), 0.004);
    float z = 0.55 / r + time * 2.6;
    float a = atan(q.y, q.x) + 0.42 / (r + 0.16) + time * 0.55;
    vec2 way = vec2(cos(a), sin(a));
    float gas = noise(vec3(way * 1.7, z * 0.55)) * 0.62 + noise(vec3(way * 4.2, z * 1.1 + 7.0)) * 0.38;
    float thread = pow(1.0 - abs(noise(vec3(way * 3.1 + gas, z * 0.5 + 20.0)) * 2.0 - 1.0), 5.0);
    float third = noise(vec3(way * 1.2, z * 0.22 + 40.0));
    vec3 hue = mix(mix(vec3(0.07, 0.12, 0.5), vec3(0.4, 0.1, 0.62), smoothstep(0.35, 0.65, third)), mix(other, tint, 0.45), smoothstep(0.55, 0.85, gas) * 0.8);
    vec3 c = hue * (0.03 + pow(gas, 3.2) * 0.85) + mix(hue, tint, 0.4) * thread * gas * 0.42;
    float a0 = mod(a, TURN);
    c += galaxies(a0, z) * 1.5;
    c += stars(a0, z, 26.0, 4.2, 0.5) * 1.7 + stars(a0, z + 9.0, 41.0, 7.5, 0.6) * 1.1;
    // Far down it is night, with a small light at the end.
    c *= smoothstep(0.0, 0.3, r) * (0.6 + 0.4 * smoothstep(0.1, 0.6, r)) * smoothstep(2.6, 0.7, r);
    c += mix(tint, vec3(1.0), 0.35) * (exp(-r * 13.0) * 0.75 + exp(-r * 4.5) * 0.12);
    c += tint * shine * 0.9;
    if (far > 0.0) c += mix(tint, vec3(1.0), 0.3) * exp(-gone * 13.0) * 0.8 * (1.0 - far);
    gl_FragColor = vec4(c, 1.0);
  }`;

const size = new THREE.Vector2();
type Way = "none" | "dive" | "through" | "leave";

/** A tunnel through space, its walls full of stars and galaxies, that joins the tree and the earth inside a star. */
export function createWormhole() {
  // Two, because a picture cannot be drawn into the one that is on show.
  let [before, spare] = [0, 1].map(() => new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType }));
  const uniforms = {
    ...NOISE_UNIFORMS,
    time: { value: 0 },
    mouth: { value: 0 },
    far: { value: 0 },
    aspect: { value: 1 },
    middle: { value: new THREE.Vector2() },
    tint: { value: new THREE.Color(0x9fc4ff) },
    other: { value: new THREE.Color(0x2a4fb0) },
    before: { value: before.texture },
    held: { value: 0 },
    seed: { value: 0 },
  };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `varying vec2 at; void main() { at = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: FRAGMENT,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  mesh.visible = false;
  let way: Way = "none";
  let t = 0;
  const smooth = (k: number) => k * k * (3 - 2 * k);
  const part = (from: number, seconds: number) => THREE.MathUtils.clamp((t - from) / seconds, 0, 1);
  return {
    mesh,
    /** Its colours follow the world it leads to. */
    paint(colors: readonly string[], seed: number) {
      uniforms.tint.value.set(colors[3]);
      uniforms.other.value.set(colors[1]).lerp(new THREE.Color(0x3058c8), 0.35);
      uniforms.seed.value = Math.floor(seed * 9);
    },
    /** 0 a star like the others, 1 the mouth fills the picture. */
    dive(k: number) {
      way = "dive";
      uniforms.held.value = uniforms.far.value = 0;
      uniforms.mouth.value = k;
    },
    through() {
      way = "through";
      t = 0;
      uniforms.held.value = uniforms.far.value = 0;
      uniforms.mouth.value = 1;
    },
    /** What is on the screen now is swallowed, whatever happens behind it. */
    leave(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
      renderer.getDrawingBufferSize(size);
      spare.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2));
      renderer.setRenderTarget(spare);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      [before, spare] = [spare, before];
      uniforms.before.value = before.texture;
      way = "leave";
      t = 0;
      uniforms.held.value = 1;
      uniforms.mouth.value = uniforms.far.value = 0;
    },
    stop() {
      way = "none";
      mesh.visible = false;
    },
    busy: () => way !== "none",
    /** Still on the way: nothing of the earth can be seen yet. */
    inside: () => way === "through" && t < THROUGH - 0.55,
    /** Returns true in the moment the far end opens onto an earth. */
    update(time: number, dt: number, aspect: number, x: number, y: number) {
      const was = t;
      t += dt;
      if (way === "through") {
        uniforms.far.value = smooth(part(THROUGH, EXIT)) ** 1.4;
        if (t > THROUGH + EXIT) way = "none";
      } else if (way === "leave") {
        uniforms.mouth.value = smooth(part(0, SWALLOW));
        uniforms.far.value = smooth(part(SWALLOW + 0.25, 0.9)) ** 1.4;
        if (uniforms.mouth.value === 1) uniforms.held.value = 0;
        if (t > SWALLOW + 1.15) way = "none";
      }
      uniforms.time.value = time;
      uniforms.aspect.value = aspect;
      uniforms.middle.value.set(x, y);
      mesh.visible = way !== "none" && uniforms.mouth.value + uniforms.held.value > 0;
      return way === "through" && was < THROUGH && t >= THROUGH;
    },
    dispose() {
      before.dispose();
      spare.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
