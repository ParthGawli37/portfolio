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
  uniform float seed; uniform int land; uniform float water; uniform float ice; uniform float shining;
  uniform vec3 deep; uniform vec3 shallow; uniform vec3 plants; uniform vec3 heights; uniform bool relief;
  ${NOISE} ${ON_SPHERE}
  void main() {
    vec3 d = onSphere(at);
    vec3 p = d * 1.7 + seed * 40.0;
    vec3 bend = vec3(fbm(p), fbm(p + 5.2), fbm(p + 9.7));
    // How the land lies, each kind brought to about the same range.
    float h, river = 0.0;
    if (land == 0) h = (fbm(p + bend * 1.5) - 0.5) * 1.9 + 0.5;
    else if (land == 1) h = (fbm(p * 2.5 + bend * 1.1) - 0.5) * 1.7 + 0.38 + (bend.x - 0.5) * 0.9;
    else if (land == 2) h = (ridge(p * 0.9 + bend * 1.3) - 0.38) * 1.5 + 0.5;
    else if (land == 3) {
      float hole = cells(p * 1.9 + bend * 1.4);
      h = 0.56 + (bend.y - 0.5) * 1.3 - smoothstep(0.24, 0.62, hole) * 0.34 + (fbm(p * 3.0) - 0.5) * 0.5;
    } else if (land == 4) {
      h = (fbm(p * vec3(0.8, 1.5, 0.8) + bend * 1.9) - 0.5) * 1.6 + 0.55;
      river = smoothstep(0.055, 0.012, abs(noise(p * 1.6 + bend * 3.2 + 15.0) - 0.5));
    } else {
      h = (fbm(p * 1.2 + bend * 2.6) - 0.5) * 2.1 + 0.5 - pow(ridge(p * 2.6 + bend * 2.0), 3.0) * 0.55;
    }
    float over = h - mix(0.2, 0.8, water);
    over = mix(over, -0.012, river * smoothstep(0.34, 0.05, over) * step(0.0, over));
    float dry = smoothstep(0.0, 0.006, over);
    float fine = fbm(p * 7.0 + bend);
    float crest = ridge(p * 3.4 + bend * 1.4);
    // Water: dark far out, bright over the shelf along the coast.
    float shelf = exp(min(over, 0.0) * 11.0);
    vec3 c = mix(deep * (0.9 + fine * 0.9), shallow, shelf * (0.6 + fine * 0.4));
    // Land: a line of sand, then plants where it is wet enough, bare heights, and snow on the highest.
    float up = clamp(over * 1.75 + (crest - 0.42) * 0.6, 0.0, 1.0);
    float wetland = smoothstep(0.36, 0.52, fbm(p * 1.7 + bend * 1.2 + 31.0) + 0.1 - up * 0.2);
    vec3 soil = mix(heights, vec3(0.62, 0.5, 0.32), 0.35) * (0.5 + fine * 0.7);
    vec3 green = plants * (0.45 + fine * 0.95) * mix(1.0, 0.62, smoothstep(0.45, 0.7, noise(p * 9.0)));
    vec3 ground = mix(soil, green, wetland * (1.0 - smoothstep(0.5, 0.8, up)));
    ground = mix(ground, heights * (0.45 + crest * 0.9), smoothstep(0.5, 0.85, up));
    ground = mix(mix(heights, vec3(0.86, 0.76, 0.55), 0.6), ground, smoothstep(0.004, 0.03, over));
    float cold = abs(d.y) + (bend.x - 0.5) * 0.34 + up * 0.22;
    float frost = smoothstep(0.0, 0.07, cold - mix(1.12, 0.6, ice)) * step(0.001, ice);
    ground = mix(ground, vec3(0.93, 0.96, 1.0), max(frost, smoothstep(0.98, 1.06, up + ice * 0.22) * step(0.1, ice)));
    c = mix(c, ground, dry);
    c = mix(c, vec3(0.8, 0.9, 0.97) * (0.8 + fine * 0.3), smoothstep(0.05, 0.12, cold - mix(1.14, 0.66, ice)) * (1.0 - dry) * step(0.001, ice));
    if (relief) {
      float swirl = fbm(vec3(d.x, d.y * 1.9, d.z) * 2.3 + bend * 1.9 + 21.0);
      float cloud = smoothstep(0.52, 0.76, swirl * 0.82 + fbm(vec3(d.x, d.y * 2.6, d.z) * 6.0 + bend * 3.0) * 0.2);
      // Settlements gather in clumps, on land.
      float town = smoothstep(0.42, 0.7, fbm(p * 3.4 + 4.0)) * step(0.8, hash(floor(d * 170.0) + seed * 90.0)) * dry;
      // The sea is at a half exactly. Last, the order in which life reaches each place.
      gl_FragColor = vec4(mix(0.5, 0.51 + clamp(over, 0.0, 0.6) * 0.34 + crest * 0.2, dry), cloud, town, smoothstep(0.24, 0.76, fbm(p * 1.9 + bend * 0.8 + 11.0)));
    } else {
      float shore = exp(-abs(over + 0.012) * 60.0) * smoothstep(0.42, 0.7, fine);
      float vent = smoothstep(0.62, 0.8, up) * smoothstep(0.055, 0.0, abs(noise(p * 8.0 + bend * 2.0) - 0.5));
      gl_FragColor = vec4(sqrt(max(c, 0.0)), shining * max(shore * 0.55, vent));
    }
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
  uniform vec3 air; uniform float time; uniform vec3 shining; uniform float cloudy;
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
    // Every world has water, air and some life. Work brings the rest: plants over all the land, then towns.
    float land = step(0.505, s.r);
    float cover = 0.55 + 0.55 * smoothstep(0.0, 0.5, grown);
    float wild = (1.0 - smoothstep(cover - 0.12, cover + 0.04, s.a)) * land;
    float built = smoothstep(0.35, 1.0, grown) * 0.9;
    float town = s.b * smoothstep(1.05 - built, 1.15 - built, s.a);
    float pale = dot(base, vec3(0.3, 0.55, 0.15));
    base = mix(base, mix(vec3(pale), vec3(0.3, 0.2, 0.12), 0.45) * (0.7 + 0.6 * noise(n * 13.0)), (1.0 - wild) * land * 0.6 * smoothstep(0.75, 0.45, pale));
    float cloud = texture2D(shape, at + vec2(time * 0.0016, 0.0)).g;
    float over_ = texture2D(shape, at + vec2(0.31 - time * 0.0007, 0.0)).g;
    cloud = clamp(max(cloud, over_ * 0.45) * cloudy, 0.0, 1.0);
    float shadow = texture2D(shape, at + vec2(time * 0.0016 + 0.004, 0.003)).g * cloudy;
    // Deep colours, so that the light does not wash them out.
    float grey = dot(base, vec3(0.3, 0.59, 0.11));
    base = max(vec3(0.0), mix(vec3(grey), base, 1.2)) * (0.42 + 0.7 * smoothstep(0.0, 0.7, grey));
    float facing = dot(smoothN, sun);
    float day = smoothstep(-0.12, 0.35, facing);
    float light = max(0.0, dot(bumpy, sun)) * 1.15 * smoothstep(-0.1, 0.15, facing);
    vec3 lit = base * (light * (1.0 - shadow * 0.45) + 0.05);
    lit += (1.0 - land) * (1.0 - cloud) * pow(max(0.0, dot(reflect(-sun, bumpy), view)), 60.0) * vec3(1.0, 0.9, 0.75) * 0.7;
    lit = mix(lit, vec3(0.86, 0.88, 0.92) * (max(0.0, facing) * 0.62 + 0.008), cloud * 0.74);
    lit += shining * g.a * (0.25 + 1.5 * (1.0 - day)) * (1.0 - cloud * 0.7);
    lit += glowing * town * 2.6 * (1.0 - day) * (1.0 - cloud * 0.8);
    float rim = 1.0 - max(0.0, dot(smoothN, view));
    lit += air * (pow(rim, 3.6) * 1.15 * day + pow(rim, 7.0) * 0.25);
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
  /** 0 a young world, 1 a world of cities. */
  grow: (value: number) => void;
  dispose: () => void;
}

const ball = new THREE.SphereGeometry(1, 96, 64);
const FAR = 512;

export function createPlanet(world: Universe, baker: Baker, sun: THREE.Vector3): Planet {
  const color = (hex: string) => new THREE.Color(hex);
  const { climate } = world;
  const glow = color(world.colors[3]);
  const air = color(climate.air);
  const bakeBoth = (width: number) =>
    [false, true].map((relief) =>
      baker.bake(width, TERRAIN, {
        ...NOISE_UNIFORMS,
        seed: { value: world.seed },
        land: { value: climate.land },
        water: { value: climate.water },
        ice: { value: climate.ice },
        shining: { value: climate.shine ? 1 : 0 },
        deep: { value: color(climate.sea[0]) },
        shallow: { value: color(climate.sea[1]) },
        plants: { value: color(climate.plants) },
        heights: { value: color(climate.heights) },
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
      glowing: { value: glow },
      grown: { value: world.growth },
      shining: { value: color(climate.shine ?? "#000000") },
      cloudy: { value: climate.clouds },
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
        tint: { value: color(climate.heights).lerp(color("#ffffff"), 0.35) },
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
    shared.air.value.copy(air).multiplyScalar(0.62 + 0.38 * value);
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
