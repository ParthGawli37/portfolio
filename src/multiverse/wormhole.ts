import * as THREE from "three";
import { NOISE, NOISE_UNIFORMS } from "./noise";

/** Seconds inside it on the way to an earth, and how long its far end takes to open. */
const THROUGH = 1.9;
const EXIT = 1.15;
/** On the way out of a star its mouth swallows the picture, then the tree is on the other side. */
const SWALLOW = 0.5;

const FRAGMENT = `
  varying vec2 at; uniform float time; uniform float mouth; uniform float far; uniform float aspect; uniform vec2 middle;
  uniform vec3 tint; uniform sampler2D before; uniform float held; uniform float seed;
  ${NOISE}
  const float TURN = 6.2831853;
  const float RIBS = 5.2;
  /** The tube bends away, so its walls hide what lies behind the bend. */
  vec2 heart(float z) {
    float a = time * 0.17 + seed * 1.3;
    return vec2(cos(a), sin(a) * 0.8) * z * z * 0.034 + vec2(sin(z * 0.45 + time * 0.3), cos(z * 0.38 + time * 0.23)) * 0.1 * min(z, 1.0);
  }
  /** Narrow places along the way, like the lips of a throat. */
  float lip(float s) { return pow(0.5 + 0.5 * cos(s / RIBS * TURN), 9.0); }
  float girth(float s) { return 1.0 - 0.3 * lip(s) + 0.06 * sin(s * 1.9); }
  float ridged(vec3 p) { float n = 1.0 - abs(noise(p) * 2.0 - 1.0); return n * n; }
  /** A bright, thin line where noise crosses its middle: threads and lightning. */
  float hair(vec3 p, float thin) { return exp(-abs(noise(p) - 0.5) * thin); }

  vec3 tube(vec2 p) {
    float run = time * 1.7;
    // Along the line of sight until it meets the wall.
    float z = 0.25, last = 0.0, gap = -1.0, was = -1.0;
    for (int i = 0; i < 28; i++) {
      gap = length(p * z * 0.9 - heart(z)) - girth(z + run);
      if (gap > 0.0) break;
      was = gap; last = z;
      z += 0.09 + z * 0.12;
    }
    if (gap > 0.0) for (int i = 0; i < 6; i++) {
      float half_ = (last + z) * 0.5;
      float g = length(p * half_ * 0.9 - heart(half_)) - girth(half_ + run);
      if (g > 0.0) z = half_; else last = half_;
    }
    else return vec3(0.0);
    vec2 out_ = p * z * 0.9 - heart(z);
    float s = z + run;
    float a = atan(out_.y, out_.x) + s * 0.16;
    vec2 way = vec2(cos(a), sin(a));
    // What is too fine for this distance melts into an even tone; what is right at the eye is out of focus.
    float sharp = smoothstep(0.5, 1.7, z);
    float clear_ = 1.0 / (1.0 + z * z * 0.028);

    // Gas, folded over itself.
    vec3 q = vec3(way * 1.5, s * 1.05 + seed * 5.0);
    vec3 bend = vec3(noise(q * 1.3), noise(q * 1.3 + 7.0), noise(q * 1.3 + 13.0)) - 0.5;
    float big = noise(q * 1.1 + bend * 1.6);
    float folds = ridged(q * 2.3 + bend * 2.4) * 0.5 + ridged(q * 4.9 + bend * 3.4) * 0.3 * mix(0.4, 1.0, sharp) + ridged(q * 10.5 + bend * 4.0) * 0.2 * sharp;
    float grain = noise(q * 23.0 + bend * 6.0) * 0.6 + noise(q * 47.0 + bend * 9.0) * 0.4;
    float cloud = smoothstep(0.44, 0.74, big + (folds - 0.5) * 0.35);

    // Thousands of threads wound round the throat, slightly aslant and never quite even.
    float along = s + bend.x * 0.34 + bend.y * 0.12;
    float wind = noise(vec3(way * 1.3, along * 9.0)) * 0.34 + noise(vec3(way * 2.1, along * 27.0 + 3.0)) * 0.4 + noise(vec3(way * 3.7, along * 61.0 + 9.0)) * 0.34 * clear_ * sharp;
    float threads = pow(clamp(wind * 1.25, 0.0, 1.0), 5.0) * 1.7 * mix(0.12, 1.0, sharp);
    threads += pow(noise(vec3(way * 5.0, along * 118.0)), 6.0) * 2.4 * clear_ * sharp;

    vec3 slate = mix(vec3(0.012, 0.018, 0.042), vec3(0.07, 0.1, 0.19), folds * folds);
    vec3 c = slate * (0.55 + folds * 1.5) * (0.7 + grain * 0.6);
    c += mix(vec3(0.16, 0.2, 0.36), vec3(0.42, 0.4, 0.58), wind) * threads * (0.12 + 0.88 * smoothstep(0.28, 0.62, folds)) * smoothstep(0.32, 0.68, noise(vec3(way * 0.9, s * 0.5 + 70.0)) + 0.12) * 0.42;
    // Crimson gas with veins of light in it.
    vec3 blood = mix(vec3(0.13, 0.004, 0.035), vec3(0.8, 0.055, 0.1), folds);
    blood = mix(blood, vec3(0.3, 0.05, 0.36), smoothstep(0.45, 0.68, noise(q * 0.8 + 31.0)) * 0.75);
    blood = mix(blood, tint * 0.35, 0.16);
    c = mix(c, c * 0.35 + blood * (0.22 + pow(folds, 2.4) * 2.3) * (0.45 + grain * 0.95), cloud * 0.85);
    if (cloud > 0.02) {
      // Broken off and branching, never a closed line.
      vec3 jag = vec3(grain, noise(q * 13.0 + 4.0), noise(q * 9.0 + 17.0)) - 0.5;
      float vein = hair(vec3(q.xy * 2.2, q.z * 1.3) + bend * 3.4 + jag * 0.42, 70.0) * smoothstep(0.42, 0.75, noise(q * 3.1 + 50.0));
      vein += hair(vec3(q.xy * 4.4, q.z * 2.9) + bend * 4.6 + jag * 0.5, 46.0) * 0.5 * sharp * smoothstep(0.45, 0.8, noise(q * 4.7 + 61.0));
      vein *= mix(0.25, 1.0, sharp);
      vein += pow(folds, 6.0) * 1.0;
      float live = 0.55 + 0.45 * noise(vec3(way, s * 0.7 + time * 1.4));
      c += mix(vec3(0.95, 0.1, 0.13), vec3(1.0, 0.56, 0.5), clamp(vein * 0.55, 0.0, 1.0)) * vein * smoothstep(0.35, 0.95, cloud * (0.45 + folds)) * live * 1.5;
    }

    // The lips catch the light of whatever burns behind the eye.
    float crest = lip(s);
    float ahead = fract(s / RIBS + 0.5) - 0.5;
    c *= 0.62 + 0.75 * crest;
    c += vec3(0.62, 0.58, 0.74) * exp(-pow((ahead + 0.012) * 58.0, 2.0)) * (0.12 + threads * 0.9 + grain * 0.35) * smoothstep(0.3, 0.6, noise(vec3(way * 1.1, floor(s / RIBS + 0.5) * 3.7))) * 1.3 * sharp;
    // Just past a lip lies its shadow.
    c *= 1.0 - 0.8 * smoothstep(0.0, 0.1, ahead) * smoothstep(0.42, 0.12, ahead);

    // Small far stars and a few distant galaxies between the threads.
    vec2 g = vec2(a / TURN * 34.0, s * 5.0);
    vec4 pick = textureLod(grains, (vec3(mod(floor(g.x), 34.0), floor(g.y), 11.0) + 0.5) / 32.0, 0.0);
    vec2 d = fract(g) - 0.2 - pick.xy * 0.6;
    float point = step(0.66, pick.z) * exp(-dot(d, d) * mix(1500.0, 420.0, pow(pick.w, 6.0))) * (0.25 + pow(pick.w, 4.0) * 2.4);
    c += mix(vec3(0.75, 0.84, 1.0), vec3(1.0, 0.7, 0.66), pick.x) * point * sharp * (1.0 - cloud * 0.6);
    vec2 h = vec2(a / TURN * 7.0, s * 0.62);
    vec4 far_ = textureLod(grains, (vec3(mod(floor(h.x), 7.0), floor(h.y), 23.0) + 0.5) / 32.0, 0.0);
    vec2 e = (fract(h) - 0.3 - far_.xy * 0.4) * vec2(1.0, 1.7);
    float tilt = far_.w * TURN;
    e = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * e * 9.0;
    e.y *= 2.6;
    float reach = length(e);
    float coil = 0.6 + 0.4 * cos(2.0 * atan(e.y, e.x) + 5.0 * log(reach + 0.1));
    float disc = step(0.52, far_.z) * (exp(-reach * 2.6) * coil * (0.5 + grain) * 0.5 + exp(-reach * reach * 26.0) * 0.8) * smoothstep(1.9, 0.8, reach);
    c += mix(vec3(0.62, 0.45, 0.95), vec3(0.95, 0.7, 0.62), far_.x) * disc * 0.75 * sharp;

    // It gets darker with every bend, until there is nothing.
    c *= exp(-z * 0.13) * 0.9;
    c *= mix(0.42, 1.0, smoothstep(0.4, 1.6, z));

    // Haze between the eye and the wall gives it air.
    float haze = 0.0;
    for (int i = 1; i <= 3; i++) {
      float at_ = min(z, 9.0) * float(i) * 0.26;
      vec3 w = vec3(p * at_ * 0.9 - heart(at_), at_ + run * 1.15);
      haze += smoothstep(0.45, 0.85, noise(w * 1.7 + 40.0) * 0.7 + noise(w * 4.3 + 11.0) * 0.3) * exp(-at_ * 0.2) * smoothstep(0.7, 2.6, at_);
    }
    c += mix(vec3(0.05, 0.065, 0.13), vec3(0.2, 0.035, 0.07), smoothstep(0.42, 0.62, noise(vec3(p * 0.9, run * 0.25 + 60.0)))) * haze * 0.5;
    return c;
  }

  void main() {
    vec2 p = (at - middle) * vec2(aspect, 1.0);
    float from = length(p);
    vec2 to = p / max(from, 0.001);
    // Its edges are torn gas, not a drawn line.
    float torn = noise(vec3(to * 1.7, time * 0.35 + seed)) * 0.5 + noise(vec3(to * 4.3 + from, time * 0.5 + 5.0)) * 0.3 + noise(vec3(p * 11.0, time * 0.6)) * 0.2 - 0.5;
    float wide = max(aspect, 1.0) * 1.35 + 1.0;
    float shore = mouth * wide - from + torn * 0.42 * smoothstep(0.0, 0.25, mouth);
    float gone = from - far * wide * 1.15 + 0.12 * step(far, 0.0) - torn * 0.42 * smoothstep(0.0, 0.25, far);
    float inner = smoothstep(-0.02, 0.16, shore);
    if (far > 0.0) inner *= smoothstep(-0.02, 0.22, gone);
    // Fine threads of light are drawn round the opening, and the dark reaches a little beyond it.
    float lit = 0.0;
    float edge = far > 0.0 ? gone : shore;
    if (edge > -0.45 && edge < 0.6) for (int i = 0; i < 7; i++) {
      float n = float(i);
      float sway = (noise(vec3(to * (1.4 + n * 0.5), n * 5.0 + time * 0.4)) - 0.5) * 0.09 + (noise(vec3(to * 7.0, n * 3.0 + 40.0 + time * 0.6)) - 0.5) * 0.018;
      float part = smoothstep(0.5, 0.82, noise(vec3(to * 2.3, n * 9.0 + 3.0 - time * 0.3)));
      lit += (exp(-abs(edge - 0.03 - n * 0.02 + sway) * 230.0) * 0.36 + exp(-abs(edge - 0.07 + sway) * 14.0) * 0.12) * part;
    }
    vec3 fire = mix(vec3(0.95, 0.22, 0.25), vec3(0.5, 0.52, 0.8), smoothstep(0.35, 0.65, noise(vec3(to * 1.1, 80.0 + time * 0.2)))) * lit;
    float ring = far > 0.0 ? smoothstep(1.0, 0.6, far) : smoothstep(0.0, 0.03, mouth) * smoothstep(1.0, 0.75, mouth);
    float veil = smoothstep(-0.34, 0.05, shore) * step(shore, 0.2) * 0.7 * smoothstep(0.0, 0.05, mouth);
    if (far > 0.0) veil = smoothstep(-0.3, 0.05, gone) * 0.7;
    vec3 c = inner > 0.001 ? tube(p) * inner : vec3(0.0);
    c += fire * ring * 0.7;
    if (held > 0.5) {
      // Space itself is pulled round the opening.
      float pull = 0.1 * exp(-max(0.0, -shore) * 3.5) * smoothstep(0.0, 0.1, mouth);
      vec2 bent = p - to * pull;
      bent = mat2(cos(pull * 3.0), sin(pull * 3.0), -sin(pull * 3.0), cos(pull * 3.0)) * bent;
      vec3 old = texture2D(before, (bent / vec2(aspect, 1.0) + middle) * 0.5 + 0.5).rgb;
      gl_FragColor = vec4(c + old * (1.0 - max(inner, veil)), 1.0);
    } else gl_FragColor = vec4(c, max(inner, veil));
  }`;

const size = new THREE.Vector2();
type Way = "none" | "dive" | "through" | "leave";

/** A tunnel through space, wound from threads of dust and burning gas, that joins the tree and the earth inside a star. */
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
  mesh.layers.enable(1);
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
    /** Nothing else can be seen, so nothing else has to be drawn. */
    covers: () => mesh.visible && uniforms.mouth.value === 1 && uniforms.far.value === 0,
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
