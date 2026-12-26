import * as THREE from "three";
import { NOISE, NOISE_UNIFORMS } from "./noise";
import { RINGED, type Universe } from "./universes";

const PASS_THROUGH = `varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
/** The point on a sphere that three.js gives this texture coordinate. */
export const ON_SPHERE = `
  vec3 onSphere(vec2 c) {
    float a = c.x * 6.2831853, b = (1.0 - c.y) * 3.1415927;
    return vec3(-cos(a) * sin(b), cos(b), sin(a) * sin(b));
  }`;

/** Draws a full picture with one shader into a texture, once. */
export function createBaker(renderer: THREE.WebGLRenderer, small: boolean) {
  const camera = new THREE.Camera();
  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  scene.add(quad);
  // Kept between bakes: compiling these is slow on some graphics cards.
  const materials = new Map<string, THREE.ShaderMaterial>();
  return {
    /** How finely an earth is painted when the visitor goes to it. */
    near: small ? 1024 : 2048,
    bake(width: number, fragmentShader: string, uniforms: Record<string, THREE.IUniform>) {
      const target = new THREE.WebGLRenderTarget(width, width / 2, {
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        wrapS: THREE.RepeatWrapping,
        anisotropy: 4,
        depthBuffer: false,
      });
      let material = materials.get(fragmentShader);
      if (!material) {
        material = new THREE.ShaderMaterial({ vertexShader: PASS_THROUGH, fragmentShader, uniforms, depthTest: false, depthWrite: false });
        materials.set(fragmentShader, material);
      }
      for (const name in uniforms) material.uniforms[name].value = uniforms[name].value;
      material.uniformsNeedUpdate = true;
      quad.material = material;
      const tone = renderer.toneMapping;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.toneMapping = tone;
      return target;
    },
    dispose() {
      quad.geometry.dispose();
      materials.forEach((m) => m.dispose());
    },
  };
}
type Baker = ReturnType<typeof createBaker>;

const TERRAIN = `
  varying vec2 at;
  uniform float seed; uniform int surface;
  uniform vec3 deep; uniform vec3 mid; uniform vec3 high; uniform bool relief;
  ${NOISE} ${ON_SPHERE}
  void main() {
    vec3 d = onSphere(at);
    vec3 p = d * 1.7 + seed * 40.0;
    vec3 bend = vec3(fbm(p), fbm(p + 5.2), fbm(p + 9.7));
    float h, glow = 0.0;
    vec3 c;
    if (surface == 0) {
      h = fbm(p + bend * 1.5);
      float land = smoothstep(0.5, 0.53, h);
      c = mix(mix(deep * 0.6, mid, smoothstep(0.3, 0.52, h)), mix(high * 0.55, high, smoothstep(0.53, 0.72, h) + noise(p * 14.0) * 0.25), land);
      c = mix(c, vec3(0.93, 0.96, 1.0), smoothstep(0.78, 0.9, abs(d.y) + bend.x * 0.14));
      h = mix(0.5, h, land);
    } else if (surface == 1) {
      h = ridge(p * 1.1 + bend);
      float crust = fbm(p * 3.0 + bend);
      c = mix(deep, mid, smoothstep(0.35, 0.75, crust));
      c = mix(c, high, smoothstep(0.55, 0.85, h) * 0.55);
      float vein = 1.0 - smoothstep(0.0, 0.075, cells(p * 2.1 + bend * 1.3));
      glow = vein * smoothstep(0.42, 0.62, fbm(p * 1.3 + 3.0)) * 1.0;
      h = h * 0.6 + crust * 0.4 - vein * 0.18;
    } else if (surface == 2) {
      float e = cells(p * 2.4 + bend * 0.5);
      float facet = noise(floor(p * 2.4 + bend * 0.5) * 3.1);
      h = 0.3 + e * 0.6 + facet * 0.1;
      c = mix(mid, high, smoothstep(0.05, 0.7, e) * 0.75 + facet * 0.2);
      c = mix(deep, c, smoothstep(0.02, 0.22, e));
      glow = (1.0 - smoothstep(0.0, 0.05, e)) * 0.6;
    } else if (surface == 3) {
      float y = d.y * 5.5 + (fbm(p * vec3(1.0, 3.0, 1.0) + bend * 2.0) - 0.5) * 2.4;
      float band = 0.5 + 0.5 * sin(y * 3.0 + seed * 20.0);
      float curl = fbm(vec3(d.x, d.y * 6.0, d.z) * 3.0 + bend * 2.6 + seed * 9.0);
      c = mix(mix(deep, mid, band), high, smoothstep(0.42, 0.75, curl) * 0.85);
      h = curl * 0.35 + 0.3;
    } else {
      h = ridge(p * vec3(0.9, 2.1, 0.9) + bend * 1.8);
      float grain = fbm(p * 7.0);
      c = mix(deep, mid, smoothstep(0.2, 0.55, h));
      c = mix(c, high, smoothstep(0.5, 0.8, h * 0.8 + grain * 0.3));
    }
    if (relief) {
      float cloud = smoothstep(0.5, 0.78, fbm(vec3(d.x, d.y * 1.7, d.z) * 2.6 + bend * 1.6 + 21.0));
      // Settlements gather in clumps.
      float town = smoothstep(0.5, 0.8, fbm(p * 3.4 + 4.0)) * step(0.84, hash(floor(d * 170.0) + seed * 90.0));
      // Last, the order in which life reaches each place.
      gl_FragColor = vec4(h, cloud, town, smoothstep(0.24, 0.76, fbm(p * 1.9 + bend * 0.8 + 11.0)));
    } else gl_FragColor = vec4(sqrt(max(c, 0.0)), glow);
  }`;

const SURFACE_VERTEX = `
  varying vec2 at; varying vec3 spot; varying mat3 turn;
  void main() {
    at = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    spot = w.xyz;
    turn = mat3(normalize(modelMatrix[0].xyz), normalize(modelMatrix[1].xyz), normalize(modelMatrix[2].xyz));
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const SURFACE_FRAGMENT = `
  varying vec2 at; varying vec3 spot; varying mat3 turn;
  uniform sampler2D ground; uniform sampler2D shape; uniform vec2 texel; uniform vec3 sun; uniform vec3 glowing;
  uniform vec3 air; uniform float time; uniform float wet; uniform float cloudy;
  uniform float strain; uniform vec3 toward; uniform float dim; uniform float grown;
  ${ON_SPHERE} ${NOISE}
  void main() {
    vec3 n = onSphere(at);
    float a = at.x * 6.2831853, b = (1.0 - at.y) * 3.1415927;
    vec3 east = vec3(sin(a), 0.0, cos(a)), north = vec3(cos(a) * cos(b), sin(b), -sin(a) * cos(b));
    float e = texture2D(shape, at + vec2(texel.x, 0.0)).r - texture2D(shape, at - vec2(texel.x, 0.0)).r;
    float u = texture2D(shape, at + vec2(0.0, texel.y)).r - texture2D(shape, at - vec2(0.0, texel.y)).r;
    vec3 smoothN = normalize(turn * n);
    vec3 bumpy = normalize(turn * (n - (east * e + north * u) * 3.2));
    vec3 view = normalize(cameraPosition - spot);
    vec4 g = texture2D(ground, at);
    vec4 s = texture2D(shape, at);
    vec3 base = g.rgb * g.rgb;
    // Work brings a world to life: rock, then its own colours and air, then green, then towns.
    float bare = 1.0 - smoothstep(0.06, 0.42, grown);
    float land = mix(1.0, step(0.505, s.r), wet);
    float cover = clamp((grown - 0.13) / 0.3, 0.0, 1.0) * 0.68;
    float green = smoothstep(1.0 - cover, 1.1 - cover, s.a) * land * step(0.001, cover);
    float built = smoothstep(0.5, 1.0, grown) * 0.9;
    float town = s.b * smoothstep(1.05 - built, 1.15 - built, s.a);
    vec3 rock = vec3(0.17, 0.155, 0.15) * (0.25 + s.r * 1.2) * (0.6 + 0.8 * noise(n * 13.0));
    base = mix(base, rock, bare * 0.82);
    base = mix(base, mix(vec3(0.008, 0.055, 0.016), vec3(0.05, 0.19, 0.03), noise(n * 21.0)), green * 0.88);
    float cloud = texture2D(shape, at + vec2(time * 0.0016, 0.0)).g * cloudy * (1.0 - bare);
    float facing = dot(smoothN, sun);
    float day = smoothstep(-0.12, 0.35, facing);
    float light = max(0.0, dot(bumpy, sun)) * 1.15 * smoothstep(-0.1, 0.15, facing);
    vec3 lit = base * (light + 0.045);
    lit += wet * (1.0 - bare) * (1.0 - step(0.505, s.r)) * pow(max(0.0, dot(reflect(-sun, bumpy), view)), 60.0) * vec3(1.0, 0.9, 0.75) * 0.9;
    lit = mix(lit, vec3(1.0, 0.97, 0.94) * (max(0.0, facing) * 1.05 + 0.01), cloud * 0.82);
    lit += glowing * (g.a * 1.9 * (1.0 - bare * 0.75) * (1.0 - cloud * 0.6) + town * 2.6 * (1.0 - day) * (1.0 - cloud * 0.8));
    float rim = 1.0 - max(0.0, dot(smoothN, view));
    lit += air * (pow(rim, 3.2) * 1.5 * day + pow(rim, 7.0) * 0.25);
    // Under strain the side that faces the other world splits open.
    if (strain > 0.001) {
      float near = smoothstep(1.0 - strain * 1.7, 1.0, dot(smoothN, toward));
      float split = 1.0 - smoothstep(0.0, 0.03 + strain * 0.09, abs(noise(n * 5.0 + noise(n * 11.0)) - 0.5));
      float fine = 1.0 - smoothstep(0.0, 0.04, abs(noise(n * 17.0) - 0.5));
      lit += (split * 5.0 + fine * 1.2 + 0.25) * near * mix(vec3(1.0, 0.05, 0.03), vec3(1.0, 0.65, 0.35), near * strain) * strain;
    }
    gl_FragColor = vec4(lit * dim, 1.0);
  }`;

const SHELL_VERTEX = `
  varying vec3 out_; varying vec3 spot;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    spot = w.xyz;
    out_ = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const AIR_FRAGMENT = `
  varying vec3 out_; varying vec3 spot; uniform vec3 air; uniform vec3 sun; uniform float dim;
  void main() {
    float edge = max(0.0, dot(normalize(out_), normalize(spot - cameraPosition)));
    float day = smoothstep(-0.5, 0.6, dot(normalize(out_), sun));
    gl_FragColor = vec4(air * pow(edge, 3.5) * (0.12 + day * 1.5) * 1.6 * dim, 1.0);
  }`;
/** The skin of a universe: clear in the middle, oily at the edge. */
const SKIN_FRAGMENT = `
  varying vec3 out_; varying vec3 spot; uniform float time; uniform float show; uniform vec3 air; uniform float seed;
  uniform vec3 toward; uniform float strain;
  ${NOISE}
  void main() {
    vec3 n = normalize(out_);
    float rim = 1.0 - abs(dot(n, normalize(cameraPosition - spot)));
    float swirl = noise(n * 2.4 + vec3(time * 0.09, seed * 9.0, -time * 0.05));
    vec3 oil = 0.5 + 0.5 * cos(6.2831 * (rim * 1.4 + swirl * 0.9 + vec3(0.0, 0.33, 0.62)) + seed * 6.0);
    vec3 c = mix(air, oil, 0.55) * (pow(rim, 4.0) * 0.95 + pow(rim, 14.0) * 1.5 + 0.018);
    float near = smoothstep(0.72, 1.0, dot(n, toward)) * strain;
    c += vec3(1.0, 0.16, 0.08) * near * (0.4 + 2.5 * smoothstep(0.55, 0.8, noise(n * 9.0 + time)));
    gl_FragColor = vec4(c * show, 1.0);
  }`;
const RING_FRAGMENT = `
  varying vec2 at; varying vec3 spot; uniform vec3 tint; uniform float seed; uniform vec3 sun; uniform vec3 heart; uniform float girth; uniform float dim;
  ${NOISE}
  void main() {
    float r = length(at);
    float k = (r - 1.55) / 0.85;
    float grooves = noise(vec3(r * 42.0, seed * 50.0, 1.0)) * 0.6 + noise(vec3(r * 11.0, seed * 20.0, 4.0)) * 0.6;
    float shade = smoothstep(0.86, 1.05, length(cross(spot - heart, sun)) / girth);
    shade = max(shade, step(0.0, dot(spot - heart, sun)));
    float a = smoothstep(0.0, 0.08, k) * smoothstep(1.0, 0.8, k) * smoothstep(0.25, 0.9, grooves) * 0.75;
    gl_FragColor = vec4(tint * (0.08 + shade * 0.9) * dim, a);
  }`;

export interface Planet {
  group: THREE.Group;
  radius: number;
  sharpen: (on: boolean) => void;
  update: (time: number) => void;
  /** 0 far off, 1 with its skin fully drawn. */
  skin: (value: number) => void;
  strain: (value: number, toward: THREE.Vector3) => void;
  dim: (value: number) => void;
  /** 0 bare rock, 1 a world of cities. */
  grow: (value: number) => void;
  dispose: () => void;
}

const ball = new THREE.SphereGeometry(1, 96, 64);
const FAR = 512;

export function createPlanet(world: Universe, baker: Baker, sun: THREE.Vector3): Planet {
  const color = (hex: string) => new THREE.Color(hex);
  // Worlds of one language are family, not copies.
  const tints = world.colors.map((hex) => color(hex).offsetHSL((world.seed - 0.5) * 0.1, 0, 0));
  const air = tints[3].clone().lerp(tints[1], 0.25);
  const bakeBoth = (width: number) =>
    [false, true].map((relief) =>
      baker.bake(width, TERRAIN, {
        ...NOISE_UNIFORMS,
        seed: { value: world.seed },
        surface: { value: world.surface },
        deep: { value: tints[0] },
        mid: { value: tints[1] },
        high: { value: tints[2] },
        relief: { value: relief },
      }),
    );
  let maps = bakeBoth(FAR);
  let sharp = false;

  const shared = {
    ...NOISE_UNIFORMS,
    time: { value: 0 },
    air: { value: air.clone() },
    sun: { value: sun },
    dim: { value: 1 },
    strain: { value: 0 },
    toward: { value: new THREE.Vector3(1, 0, 0) },
    seed: { value: world.seed },
    show: { value: 0 },
  };
  const surface = new THREE.ShaderMaterial({
    vertexShader: SURFACE_VERTEX,
    fragmentShader: SURFACE_FRAGMENT,
    uniforms: {
      ...shared,
      ground: { value: maps[0].texture },
      shape: { value: maps[1].texture },
      texel: { value: new THREE.Vector2(1 / FAR, 2 / FAR) },
      glowing: { value: tints[3] },
      grown: { value: world.growth },
      wet: { value: world.surface === 0 ? 1 : 0 },
      cloudy: { value: [0.9, 0.12, 0.3, 0, 0.35][world.surface] },
    },
  });
  const shell = (fragmentShader: string, side: THREE.Side) =>
    new THREE.ShaderMaterial({
      vertexShader: SHELL_VERTEX,
      fragmentShader,
      uniforms: shared,
      side,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  const airMaterial = shell(AIR_FRAGMENT, THREE.BackSide);
  const skinMaterial = shell(SKIN_FRAGMENT, THREE.FrontSide);

  const group = new THREE.Group();
  const body = new THREE.Mesh(ball, surface);
  body.rotation.set((world.seed - 0.5) * 0.9, world.seed * 6.28, 0.25);
  const haze = new THREE.Mesh(ball, airMaterial);
  haze.scale.setScalar(1.16);
  const skin = new THREE.Mesh(ball, skinMaterial);
  skin.renderOrder = 2;
  group.add(body, haze, skin);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.5, 2.45, 128, 1),
    new THREE.ShaderMaterial({
      vertexShader: `varying vec2 at; varying vec3 spot; void main() { at = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); spot = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: RING_FRAGMENT,
      uniforms: {
        ...NOISE_UNIFORMS,
        sun: shared.sun,
        seed: shared.seed,
        dim: shared.dim,
        tint: { value: tints[2].clone().lerp(color("#ffffff"), 0.35) },
        heart: { value: new THREE.Vector3() },
        girth: { value: 1 },
      },
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    }),
  );
  ring.rotation.set(1.25 + world.seed * 0.4, world.seed - 0.5, 0);
  group.add(ring);
  const grow = (value: number) => {
    surface.uniforms.grown.value = value;
    shared.air.value.copy(air).multiplyScalar(0.3 + 0.7 * value);
    // The rings come out once enough work has gathered.
    const out = THREE.MathUtils.smoothstep(value, RINGED - 0.08, RINGED);
    ring.visible = out > 0;
    ring.scale.setScalar(0.6 + 0.4 * out);
    skin.scale.setScalar(1.75 + 0.85 * out);
  };
  grow(world.growth);
  group.scale.setScalar(world.size);

  return {
    group,
    radius: world.size,
    sharpen(on) {
      if (on === sharp) return;
      sharp = on;
      maps.forEach((m) => m.dispose());
      const width = on ? baker.near : FAR;
      maps = bakeBoth(width);
      surface.uniforms.ground.value = maps[0].texture;
      surface.uniforms.shape.value = maps[1].texture;
      surface.uniforms.texel.value.set(1 / width, 2 / width);
    },
    update(time) {
      shared.time.value = time;
      body.rotation.y = world.seed * 6.28 + time * 0.025;
      group.getWorldPosition(ring.material.uniforms.heart.value);
      ring.material.uniforms.girth.value = group.scale.x;
    },
    skin: (value) => {
      shared.show.value = value;
      skin.visible = value > 0.01;
    },
    strain(value, toward) {
      shared.strain.value = value;
      shared.toward.value.copy(toward);
    },
    dim: (value) => void (shared.dim.value = value),
    grow,
    dispose() {
      maps.forEach((m) => m.dispose());
      surface.dispose();
      airMaterial.dispose();
      skinMaterial.dispose();
      ring.geometry.dispose();
      ring.material.dispose();
    },
  };
}
