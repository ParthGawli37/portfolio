import * as THREE from "three";

/**
 * What one sees from the cafe: a city without an end, indoors like everything here. Towers of
 * stacked discs with lit rims, bridges between them, and small cabins that glide past.
 * It lies along -z, with its middle at the height of the eyes.
 */
export function createCity(time: { value: number }, small: boolean) {
  const group = new THREE.Group();
  const haze = `vec3 haze(vec3 way) { float up = way.y; return mix(vec3(0.16, 0.05, 0.015), vec3(0.52, 0.23, 0.06), smoothstep(-0.6, 0.1, up)) * (0.35 + 0.65 * exp(-up * up * 14.0)); }`;
  const material = new THREE.ShaderMaterial({
    uniforms: { time },
    vertexShader: `varying vec3 w; varying vec3 n; varying vec3 at; varying float seed;
      void main() {
        vec4 p = instanceMatrix * vec4(position, 1.0);
        seed = fract(instanceMatrix[3].x * 0.731 + instanceMatrix[3].z * 0.317);
        at = position * vec3(1.0, length(instanceMatrix[1].xyz), 1.0);
        n = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        p = modelMatrix * p; w = p.xyz;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `varying vec3 w; varying vec3 n; varying vec3 at; varying float seed; uniform float time; ${haze}
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
      void main() {
        vec3 way = w - cameraPosition;
        float far = length(way);
        way /= far;
        vec3 body = mix(vec3(0.2, 0.09, 0.04), vec3(0.03, 0.12, 0.11), step(0.62, seed));
        vec3 c = body * (0.25 + 0.55 * max(0.0, n.y) + 0.25 * max(0.0, dot(n, normalize(vec3(0.4, 0.2, 0.8)))));
        // Windows in rows round the rims
        float turn = atan(at.z, at.x) * 14.0;
        vec2 g = vec2(turn, at.y * 1.6);
        vec2 f = abs(fract(g) - 0.5);
        float lit = step(0.42, h(floor(g) + floor(seed * 90.0))) * step(f.x, 0.34) * step(f.y, 0.26) * step(abs(n.y), 0.5);
        c = mix(c, vec3(1.5, 0.8, 0.24) * (0.6 + 0.5 * h(floor(g) + 3.0)), lit * smoothstep(130.0, 20.0, far));
        c = mix(haze(way), c, exp(-max(0.0, far - 20.0) * 0.016));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  // One tower: wide saucers on a thin stem
  const points: THREE.Vector2[] = [];
  const stem = 0.34;
  for (let i = 0; i < 5; i++) {
    const y = i * 2.4;
    const r = 1.05 + ((i * 7) % 5) * 0.17;
    points.push(new THREE.Vector2(stem, y), new THREE.Vector2(stem, y + 0.7), new THREE.Vector2(r * 0.8, y + 1.05), new THREE.Vector2(r, y + 1.25), new THREE.Vector2(r, y + 1.7), new THREE.Vector2(r * 0.9, y + 1.8), new THREE.Vector2(stem, y + 1.95));
  }
  points.push(new THREE.Vector2(stem, 13), new THREE.Vector2(0.04, 15.5));
  const tower = new THREE.LatheGeometry(points, small ? 16 : 28).toNonIndexed();
  tower.computeVertexNormals();
  const many = small ? 34 : 70;
  const towers = new THREE.InstancedMesh(tower, material, many);
  const [m, q, one] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3()];
  const chance = (i: number, k: number) => Math.abs(Math.sin(i * 127.1 + k * 311.7) * 43758.5) % 1;
  for (let i = 0; i < many; i++) {
    const deep = 24 + (i / many) ** 1.3 * 120;
    const wide = 1.6 + chance(i, 1) * 2 + deep * 0.022;
    const x = (((i * 0.618) % 1) - 0.5) * (16 + deep * 1.7);
    m.compose(one.set(x, -34 + chance(i, 3) * 12, -deep), q, new THREE.Vector3(wide, 2.6 + chance(i, 4) * 2.2, wide));
    towers.setMatrixAt(i, m);
  }
  towers.frustumCulled = false;
  // Bridges from tower to tower
  const beams = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.28, 0.9), material, small ? 8 : 18);
  for (let i = 0; i < beams.count; i++) {
    m.compose(one.set((chance(i, 5) - 0.5) * 40, -9 + chance(i, 6) * 19, -17 - i * 4), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (chance(i, 7) - 0.5) * 0.9), new THREE.Vector3(60 + i * 5, 1, 1));
    beams.setMatrixAt(i, m);
  }
  beams.frustumCulled = false;
  const back = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 260).translate(0, 0, -150),
    new THREE.ShaderMaterial({
      vertexShader: `varying vec3 w; void main() { w = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
      fragmentShader: `varying vec3 w; ${haze} void main() { gl_FragColor = vec4(haze(normalize(w - cameraPosition)), 1.0); }`,
    }),
  );
  // Cabins on their rounds
  const count = small ? 24 : 60;
  const spots = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) spots.set([chance(i, 8), (chance(i, 9) - 0.5) * 24, -11 - chance(i, 10) * 70], i * 3);
  const cabins = new THREE.BufferGeometry();
  cabins.setAttribute("position", new THREE.BufferAttribute(spots, 3));
  const cars = new THREE.Points(
    cabins,
    new THREE.ShaderMaterial({
      uniforms: { time },
      transparent: true,
      depthWrite: false,
      vertexShader: `uniform float time; varying float a; void main() { vec3 p = position; float s = fract(p.x * 91.7); float go = fract(p.x + time * (0.008 + s * 0.014)); p.x = (s > 0.5 ? go - 0.5 : 0.5 - go) * (30.0 - p.z * 1.5); vec4 v = modelViewMatrix * vec4(p, 1.0); a = 1.0; gl_Position = projectionMatrix * v; gl_PointSize = clamp(150.0 / -v.z, 1.5, 9.0); }`,
      fragmentShader: `varying float a; void main() { vec2 q = gl_PointCoord - 0.5; float body = smoothstep(0.46, 0.4, length(q * vec2(1.0, 1.9))); gl_FragColor = vec4(mix(vec3(0.5, 0.16, 0.05), vec3(3.0, 2.1, 1.0), step(abs(q.y), 0.07) * step(abs(q.x), 0.3)), body * a); }`,
    }),
  );
  cars.frustumCulled = false;
  group.add(back, towers, beams, cars);
  return group;
}
