import * as THREE from "three";
import { NOISE, NOISE_UNIFORMS } from "../noise";
import { ON_SPHERE, type createBaker } from "../planets";

const MAPS = `
  varying vec2 at; uniform float seed; uniform bool relief;
  ${NOISE} ${ON_SPHERE}
  void main() {
    vec3 n = onSphere(at);
    vec3 p = n * 1.75 + seed;
    vec3 w = vec3(fbm(p + 4.0), fbm(p + 9.0), fbm(p + 14.0)) - 0.5;
    float h = fbm(p + w * 1.5) + 0.05 * (fbm(p * 6.0) - 0.5);
    float land = smoothstep(0.5, 0.507, h);
    if (relief) {
      vec3 q = n * vec3(2.2, 3.4, 2.2) + seed * 3.0;
      vec3 v = vec3(fbm(q), fbm(q + 5.0), fbm(q + 11.0)) - 0.5;
      float cloud = smoothstep(0.44, 0.72, fbm(q + v * 2.8) * 0.7 + fbm(q * 5.0 + v * 7.0) * 0.3);
      float town = smoothstep(0.42, 0.72, fbm(n * 11.0 + seed)) * land * (pow(noise(n * 170.0), 4.0) * 1.6 * smoothstep(0.4, 0.7, fbm(n * 40.0)) + pow(ridge(n * 24.0), 6.0) * 1.8);
      gl_FragColor = vec4(h, cloud, min(1.0, town), ridge(n * 6.0 + fbm(n * 9.0) * 1.2));
      return;
    }
    float cold = abs(n.y), dry = fbm(n * 3.0 + seed + 20.0);
    vec3 g = mix(vec3(0.035, 0.07, 0.018), vec3(0.3, 0.21, 0.11), smoothstep(0.42, 0.6, dry));
    g = mix(g, vec3(0.16, 0.13, 0.1), smoothstep(0.6, 0.72, h));
    g = mix(g, vec3(0.8), smoothstep(0.74, 0.87, cold + (h - 0.5)));
    g *= 0.65 + 0.7 * fbm(n * 34.0);
    vec3 sea = mix(vec3(0.004, 0.018, 0.05), vec3(0.012, 0.085, 0.12), smoothstep(0.45, 0.503, h));
    gl_FragColor = vec4(sqrt(mix(sea, g, land)), land);
  }`;

/**
 * The face of an earth at one point. 'n' is the way from its middle in its own space; 'N',
 * 'east' and 'north' are the ways up and along the ground in the world. 'veil' is how much cloud is left, and 'home' where the point stood before anything broke.
 */
export const PAINT = `
  uniform sampler2D ground; uniform sampler2D shape; uniform vec2 texel; uniform vec3 sun; uniform float bright; uniform float time; uniform vec3 toward; uniform float fire; uniform vec4 other;
  ${ON_SPHERE} ${NOISE}
  vec3 paint(vec2 at, vec3 n, vec3 N, vec3 east, vec3 north, vec3 spot, vec3 home, float veil) {
    vec4 g = texture2D(ground, at), s = texture2D(shape, at);
    float land = g.a;
    float e = texture2D(shape, at + vec2(texel.x, 0.0)).r - texture2D(shape, at - vec2(texel.x, 0.0)).r;
    float u = texture2D(shape, at + vec2(0.0, texel.y)).r - texture2D(shape, at - vec2(0.0, texel.y)).r;
    vec3 V = normalize(cameraPosition - spot);
    vec3 rough = normalize(N - land * (east * e + north * u) * 5.0);
    vec2 drift = vec2(time * 0.0006, 0.0);
    float cloud = texture2D(shape, at + drift).g * veil;
    float shade = texture2D(shape, at + drift + vec2(0.004, 0.003)).g;
    float facing = dot(N, sun), day = smoothstep(-0.08, 0.25, facing);
    vec3 light = mix(vec3(1.0, 0.42, 0.16), vec3(1.0, 0.98, 0.94), smoothstep(0.0, 0.35, facing)) * bright;
    vec3 c = g.rgb * g.rgb * light * max(0.0, dot(rough, sun)) * smoothstep(-0.05, 0.1, facing) * (1.0 - 0.65 * shade);
    c += (1.0 - land) * light * pow(max(0.0, dot(N, normalize(sun + V))), 36.0) * 0.13 * (1.0 - cloud) * day;
    // Thin cloud lets the ground through, thick cloud has a lit and a dark side.
    float thick = (cloud - texture2D(shape, at + drift + vec2(0.0025, 0.0)).g) * 2.2;
    c = mix(c, vec3(0.86, 0.9, 0.95) * light * max(0.0, facing + 0.03) * (0.85 + thick), cloud * 0.94);
    c += vec3(1.0, 0.62, 0.26) * s.b * 1.7 * (1.0 - smoothstep(-0.12, 0.06, facing)) * (1.0 - cloud * 0.75);
    if (other.w > 0.0) {
      vec3 o = other.xyz - spot;
      float along = dot(o, sun);
      if (along > 0.0) c *= mix(0.16, 1.0, smoothstep(0.86, 1.06, length(o - sun * along) / other.w));
    }
    float rim = 1.0 - max(0.0, dot(N, V));
    c = mix(c, vec3(0.16, 0.42, 1.0) * light * max(0.0, facing + 0.18), pow(rim, 3.0) * 0.85 * smoothstep(-0.2, 0.2, facing));
    if (fire > 0.001) {
      float far = length(home - toward);
      float k = smoothstep(1.25 * fire, 0.0, far) * min(1.0, fire * 2.0);
      float crack = smoothstep(0.66 - 0.24 * k, 0.95, s.a) * k * k;
      float beat = 0.8 + 0.35 * noise(n * 7.0 + vec3(0.0, time * 0.35, 0.0));
      c = mix(c, c * 0.14 + vec3(0.012, 0.008, 0.006), smoothstep(0.95 * fire, 0.2 * fire, far + (noise(n * 9.0) - 0.5) * 0.3) * 0.9);
      c += (vec3(1.0, 0.23, 0.03) * crack * 6.0 + vec3(1.0, 0.5, 0.16) * pow(crack, 3.0) * 18.0) * beat;
      c += vec3(1.0, 0.36, 0.1) * exp(-far * 7.0) * 2.4 * fire * (0.5 + noise(n * 20.0));
      // Pressure runs outward through the clouds.
      c *= 1.0 + 0.3 * fire * sin(far * 52.0 - time * 2.2 - noise(n * 6.0) * 7.0) * exp(-pow((far - 0.8) * 5.0, 2.0));
    }
    return c;
  }`;

const ball = new THREE.SphereGeometry(1, 128, 80);

/** An earth as seen from close by: sea, weather, towns at night, and fire where the other one pulls at it. */
export function createEarth(baker: ReturnType<typeof createBaker>, seed: number, small: boolean) {
  const wide = small ? 1024 : 2048;
  const [ground, shape] = [false, true].map((relief) => baker.bake(wide, MAPS, { ...NOISE_UNIFORMS, seed: { value: seed }, relief: { value: relief } }));
  const uniforms = {
    ...NOISE_UNIFORMS,
    ground: { value: ground.texture },
    shape: { value: shape.texture },
    texel: { value: new THREE.Vector2(1 / wide, 2 / wide) },
    sun: { value: new THREE.Vector3(1, 0, 0) },
    bright: { value: 3 },
    time: { value: 0 },
    /** Where the other earth touches it, from its middle, and how far the fire reaches. */
    toward: { value: new THREE.Vector3(0, 1, 0) },
    fire: { value: 0 },
    heart: { value: new THREE.Vector3() },
    girth: { value: 1 },
    /** How much is left of the air around it. */
    thin: { value: 1 },
    /** The middle of the other earth, and its size: it throws a shadow. */
    other: { value: new THREE.Vector4() },
  };
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    ball,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `varying vec2 at; varying vec3 spot; varying mat3 turn;
        void main() { at = uv; vec4 w = modelMatrix * vec4(position, 1.0); spot = w.xyz; turn = mat3(normalize(modelMatrix[0].xyz), normalize(modelMatrix[1].xyz), normalize(modelMatrix[2].xyz)); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        varying vec2 at; varying vec3 spot; varying mat3 turn;
        ${PAINT}
        void main() {
          vec3 n = onSphere(at);
          float a = at.x * 6.2831853, b = (1.0 - at.y) * 3.1415927;
          vec3 east = vec3(sin(a), 0.0, cos(a)), north = vec3(cos(a) * cos(b), sin(b), -sin(a) * cos(b));
          gl_FragColor = vec4(paint(at, n, normalize(turn * n), turn * east, turn * north, spot, normalize(turn * n), 1.0), 1.0);
        }`,
    }),
  );
  const air = new THREE.Mesh(
    ball,
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec3 spot; void main() { vec4 w = modelMatrix * vec4(position, 1.0); spot = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        varying vec3 spot; uniform vec3 sun; uniform vec3 heart; uniform float girth; uniform vec3 toward; uniform float fire; uniform float bright; uniform float thin;
        void main() {
          vec3 way = normalize(spot - cameraPosition);
          vec3 near = cameraPosition + way * dot(heart - cameraPosition, way) - heart;
          float up = length(near) / girth - 1.0;
          if (up < 0.0) discard;
          vec3 n = normalize(near);
          float day = smoothstep(-0.35, 0.45, dot(n, sun));
          vec3 c = (vec3(0.18, 0.45, 1.0) * exp(-up * 85.0) * 1.3 + vec3(0.12, 0.3, 0.9) * exp(-up * 22.0) * 0.17) * (day * 0.75 * bright + 0.04);
          c += vec3(1.0, 0.3, 0.06) * exp(-up * 30.0) * exp(-length(n - toward) * 3.5) * 1.8 * fire;
          gl_FragColor = vec4(c * smoothstep(0.25, 0.15, up) * thin, 1.0);
        }`,
    }),
  );
  air.scale.setScalar(1.3);
  group.add(body, air);
  return {
    group,
    body,
    uniforms,
    place(at: THREE.Vector3, girth: number, time: number) {
      group.position.copy(at);
      group.scale.setScalar(girth);
      uniforms.heart.value.copy(at);
      uniforms.girth.value = girth;
      uniforms.time.value = time;
    },
    dispose() {
      body.material.dispose();
      air.material.dispose();
      ground.dispose();
      shape.dispose();
    },
  };
}
export type Earth = ReturnType<typeof createEarth>;
