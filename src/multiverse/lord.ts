import * as THREE from "three";
import { NOISE, NOISE_UNIFORMS } from "./noise";

/** What his body is written in. */
const LOG = [
  "FAIL LoginTest.signIn", "expected 200 but was 500", "NullPointerException", "at Checkout.pay(line 88)", "BUG-4041 reopened", "git revert HEAD~3",
  "FAIL CartTest.addItem", "total was 0.00", "v2.4.1 -> v2.4.0", "TimeoutException: 30 s", "at Driver.findElement", "element not found", "BUG-1187 reopened",
  "FAIL SearchTest.filter", "StaleElementReference", "retry 3 of 3 failed", "rollback started", "undefined is not a function", "FAIL SmokeSuite", "it worked yesterday",
];
/** Windows that will not close, and where they hang. */
const WINDOWS: [title: string, lines: string[], x: number, y: number, z: number, size: number][] = [
  ["Regression found", ["BUG-4041 is back.", "Fixed 3 times."], -5.7, 3.2, -0.6, 1],
  ["Test run", ["Passed    0", "Failed  128"], 5.7, 3.1, -0.8, 1],
  ["Rollback", ["v2.4.1 -> v2.4.0"], -5.9, 1.2, -1.6, 0.85],
  ["Timeout", ["No answer in 30 s"], 6, 1.1, -1.6, 0.85],
  ["Error", ["It worked", "yesterday."], -5.2, 5.6, -2.8, 0.8],
  ["Merge conflict", ["<<<<<<< HEAD", ">>>>>>> main"], 5.3, 5.7, -2.8, 0.8],
];
const TYPE = 'ui-monospace, Consolas, Menlo, "DejaVu Sans Mono", monospace';

function draw(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void, sharp = false) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d");
  if (c) paint(c);
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (sharp) t.magFilter = THREE.NearestFilter;
  t.anisotropy = 4;
  return t;
}

/** Letters in red, in green how much a line matters, and in blue the same page after everything has been fixed. */
const logs = () =>
  draw(1024, 1024, (c) => {
    c.fillStyle = "#000";
    c.fillRect(0, 0, 1024, 1024);
    c.font = `700 31px ${TYPE}`;
    c.textBaseline = "middle";
    c.globalCompositeOperation = "lighter";
    for (let row = 0, n = 0; row < 27; row++)
      for (let x = -((row * 173) % 260); x < 1024; n++) {
        const line = LOG[(n * 7 + row * 3) % LOG.length];
        const loud = /^(FAIL|BUG)/.test(line);
        c.fillStyle = loud ? "#ff0" : `rgb(${110 + ((n * 53) % 90)}, 0, 0)`;
        c.fillText(line, x, (row + 0.5) * (1024 / 27));
        c.fillStyle = loud ? "#00f" : "#000082";
        c.fillText(line.replace("FAIL", "PASS").replace("reopened", "closed"), x, (row + 0.5) * (1024 / 27));
        x += c.measureText(line).width + 44;
      }
  });

/** His face, dot by dot: the one he fights with on the left, and the one of a build that passes on the right. */
const faces = () => {
  const angry = ["............", "##........##", "###......###", ".###....###.", "..###..###..", "...##..##...", "............", "............", ".#.#.#.#.#..", "#.#.#.#.#.#.", "............"];
  const passed = ["............", "..........##", ".........###", "........###.", ".##....###..", ".###..###...", "..#####.....", "...###......", "....#.......", "............", "............"];
  return draw(
    24,
    11,
    (c) => {
      c.fillStyle = "#000";
      c.fillRect(0, 0, 24, 11);
      c.fillStyle = "#fff";
      [angry, passed].forEach((face, f) => face.forEach((row, y) => [...row].forEach((dot, x) => dot === "#" && c.fillRect(f * 12 + x, y, 1, 1))));
    },
    true,
  );
};

const windows = () =>
  draw(1024, 768, (c) => {
    WINDOWS.forEach(([title, lines], i) => {
      c.save();
      c.translate((i % 2) * 512, Math.floor(i / 2) * 256);
      c.fillStyle = "#200407";
      c.fillRect(0, 0, 512, 256);
      c.strokeStyle = c.fillStyle = "#ff4a2c";
      c.lineWidth = 8;
      c.strokeRect(4, 4, 504, 248);
      c.fillRect(0, 0, 512, 62);
      c.fillStyle = "#200407";
      c.font = `700 36px ${TYPE}`;
      c.fillText(title, 20, 44);
      c.fillText("x", 470, 42);
      c.fillStyle = "#ffc4a8";
      c.font = `600 40px ${TYPE}`;
      lines.forEach((line, n) => c.fillText(line, 28, 124 + n * 58));
      c.restore();
    });
  });

const ball = (x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) =>
  (Math.hypot((x - cx) / rx, (y - cy) / ry, (z - cz) / rz) - 1) * Math.min(rx, ry, rz);
type Limb = [ax: number, ay: number, az: number, bx: number, by: number, bz: number, from: number, to: number];
const ARM: Limb[] = [
  [1.45, 1.6, 0, 2.6, 0.5, 0.4, 0.55, 0.42],
  [2.6, 0.5, 0.4, 3.5, 0.75, 1.7, 0.46, 0.62],
  ...[0, 1, 2, 3].flatMap((f): Limb[] => {
    const up = 1.7 - Math.abs(f - 1.5) * 0.08;
    return [
      [3.25 + f * 0.24, 1, 1.95, 3.18 + f * 0.36, up, 2.15, 0.15, 0.13],
      [3.18 + f * 0.36, up, 2.15, 3.1 + f * 0.43, up + 0.55, 2.55, 0.13, 0.09],
    ];
  }),
  [3.1, 0.75, 1.9, 2.72, 1.35, 2.3, 0.15, 0.1],
];
/** How far a point is from the skin of a hooded ruler who raises both hands. Below zero is inside. */
function skin(x: number, y: number, z: number) {
  let d = Math.min(ball(x, y, z, 0, 3.35, 0, 0.98, 1.32, 1.02), ball(x, y, z, 0, 4.35, -0.35, 0.4, 0.75, 0.45));
  d = Math.max(d, -ball(x, y, z, 0, 3.15, 0.95, 0.66, 0.95, 0.72));
  d = Math.min(d, ball(x, y, z, 0, 1.75, 0, 1.95, 0.62, 0.85));
  if (y < 2.1) {
    const k = Math.max(0, 1.6 - y);
    const rx = 1.45 + k * 0.18 + (y < 0 ? k * 0.1 : 0);
    const rz = 0.8 + k * 0.12;
    d = Math.min(d, (Math.hypot(x / rx, z / rz) - 1 - 0.05 * Math.sin(Math.atan2(z, x) * 13 + y)) * 0.8 * Math.min(rx, rz));
  }
  const side = Math.abs(x);
  if (side > 0.8)
    for (const [ax, ay, az, bx, by, bz, from, to] of ARM) {
      const [ux, uy, uz, vx, vy, vz] = [side - ax, y - ay, z - az, bx - ax, by - ay, bz - az];
      const h = Math.max(0, Math.min(1, (ux * vx + uy * vy + uz * vz) / (vx * vx + vy * vy + vz * vz)));
      d = Math.min(d, Math.hypot(ux - vx * h, uy - vy * h, uz - vz * h) - from - (to - from) * h);
    }
  return d;
}

/** Every block that can be seen from the front, and how firmly it still belongs to him. */
function blocks(size: number) {
  const cells: number[] = [];
  const looks: number[] = [];
  let seed = 5;
  const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const add = (x: number, y: number, z: number, loose: number) => {
    cells.push(x, y, z);
    looks.push(dice() < 0.05 ? 2.4 : 0.55 + dice() * 0.7, loose, Math.sign(x) * THREE.MathUtils.smoothstep(Math.abs(x), 1.6, 3.2));
  };
  const step = 6;
  const wide = size * step;
  for (let gx = -4.8; gx < 4.8; gx += wide)
    for (let gy = -4.6; gy < 5.4; gy += wide)
      for (let gz = -1.2; gz < 3; gz += wide) {
        // Whole lumps of empty space or of solid inside are passed over at once.
        const middle = skin(gx + wide / 2, gy + wide / 2, gz + wide / 2);
        if (middle > wide || middle < -wide * 1.6) continue;
        for (let i = 0; i < step ** 3; i++) {
          const x = gx + ((i % step) + 0.5) * size;
          const y = gy + ((Math.floor(i / step) % step) + 0.5) * size;
          const z = gz + (Math.floor(i / step / step) + 0.5) * size;
          if (skin(x, y, z) > 0) continue;
          if (skin(x, y, z + size) <= 0 && skin(x + size, y, z) <= 0 && skin(x - size, y, z) <= 0 && skin(x, y + size, z) <= 0) continue;
          // Towards the hem and the fingers more and more of him is missing.
          if (dice() < Math.max(0, (-y - 0.6) / 5) * 0.8 + 0.008) continue;
          add(x, y, z, dice());
        }
      }
  const own = cells.length / 3;
  for (let i = 0; i < own * 0.09; i++) {
    const o = Math.floor(dice() * own) * 3;
    const far = (cells[o + 1] < 0 ? 2.6 : 1.2) * dice() ** 2.4;
    add(cells[o] + Math.sign(cells[o] || 1) * far * (0.3 + dice() * 1.3), cells[o + 1] + (dice() * 1.4 - 0.2) * far, cells[o + 2] + (dice() * 1.2 - 0.6) * far, dice() * 0.2);
  }
  return { cells: new Float32Array(cells), looks: new Float32Array(looks), count: cells.length / 3 };
}

/** Rows of him jump out of place now and then, and more of them when he is hit. */
const SLIP = `
  uniform float time; uniform float hurt; uniform float wounds; uniform float still;
  float dice(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float slip(float y) {
    float row = floor(y / 0.36);
    float beat = floor(time * 2.6 * (1.0 - still) + dice(vec2(row, 3.0)));
    float jump = step(1.0 - 0.1 - wounds * 0.12 - hurt * 0.4, dice(vec2(row, beat)));
    return jump * (dice(vec2(beat, row + 9.0)) - 0.5) * (0.55 + wounds * 0.7 + hurt * 2.2);
  }`;

/** Lord Regression: a crash that has taken a shape, made of the logs of everything that failed. */
export function createLord(small: boolean, lite = false) {
  const group = new THREE.Group();
  const size = lite ? 0.145 : small ? 0.125 : 0.085;
  const uniforms = {
    time: { value: 0 },
    hurt: { value: 0 },
    /** 0 unharmed, 1 nothing left. */
    wounds: { value: 0 },
    fall: { value: 0 },
    /** The attack that grows between his hands. */
    charge: { value: 0 },
    /** Where his hands go: together and up, or out. */
    pull: { value: new THREE.Vector3() },
    still: { value: 0 },
    haze: { value: new THREE.Color() },
    text: { value: logs() },
    face: { value: faces() },
    sheet: { value: windows() },
    size: { value: size },
  };
  const { cells, looks, count } = blocks(size);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const shape = new THREE.InstancedBufferGeometry();
  // He is always seen from the front and from below, so the backs and tops of the blocks are left out.
  const corners = [...(box.index?.array ?? [])];
  shape.setIndex([...corners.slice(0, 12), ...corners.slice(18, 30)]);
  shape.setAttribute("position", box.getAttribute("position"));
  shape.setAttribute("normal", box.getAttribute("normal"));
  shape.setAttribute("cell", new THREE.InstancedBufferAttribute(cells, 3));
  shape.setAttribute("look", new THREE.InstancedBufferAttribute(looks, 3));
  shape.instanceCount = count;
  const body = new THREE.Mesh(
    shape,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        attribute vec3 cell; attribute vec3 look;
        uniform float fall; uniform vec3 pull; uniform float size;
        varying vec3 spot; varying vec3 n; varying float lit; varying float height; varying float ends; varying vec3 side;
        ${SLIP}
        void main() {
          n = normal; side = position; lit = look.x; height = cell.y;
          vec3 c = cell;
          c += look.z * look.z * vec3(sign(look.z) * pull.x, pull.y, pull.z);
          // What comes loose floats round him.
          float gone = smoothstep(0.0, 0.25, wounds * 0.55 - look.y);
          vec3 out_ = normalize(vec3(cell.x, cell.y - 1.5, 0.6) + 0.001);
          c += out_ * gone * (0.5 + 2.6 * fract(look.y * 91.7)) + gone * 0.25 * vec3(sin(time + look.y * 50.0), cos(time * 0.8 + look.y * 80.0), 0.0) * (1.0 - still);
          c.x += slip(cell.y);
          // Beaten, he goes up in single blocks, from the hem to the hood.
          float k = clamp((fall - 0.28 - look.y * 0.28 - (cell.y + 4.6) * 0.035) * 2.6, 0.0, 1.0);
          ends = k;
          c += k * k * vec3((fract(look.y * 37.0) - 0.5) * 7.0, 3.0 + 6.0 * fract(look.y * 71.0), 2.0);
          float whole = size * (1.0 - k) * (1.0 - gone * 0.35);
          // The letters are read off where the block belongs, so that a line breaks when a row jumps.
          spot = cell + position * size;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(c + position * whole, 1.0);
        }`,
      fragmentShader: `
        varying vec3 spot; varying vec3 n; varying float lit; varying float height; varying float ends; varying vec3 side;
        uniform sampler2D text; uniform float time; uniform float hurt; uniform float wounds; uniform float fall; uniform float charge; uniform float still; uniform vec3 haze;
        void main() {
          // New lines keep coming in below.
          float line = floor(time * 1.1 * (1.0 - still));
          vec2 at = vec2((spot.x + spot.z * 0.6) / 10.4, (spot.y * 27.0 / 7.8 - line) / 27.0);
          vec3 t = texture2D(text, at).rgb;
          float front = n.z > 0.5 ? 1.0 : 0.3;
          float freed = smoothstep(0.0, 0.05, fall * 4.0 - 0.1 - (height + 4.6) * 0.1);
          vec3 low = mix(vec3(0.62, 0.035, 0.02), vec3(0.02, 0.42, 0.16), freed);
          vec3 loud = mix(vec3(1.0, 0.17, 0.07), vec3(0.2, 1.0, 0.45), freed);
          vec3 c = vec3(0.013, 0.013, 0.022) * (0.5 + 0.5 * n.z + 0.4 * n.y);
          c += vec3(0.03, 0.13, 0.19) * max(0.0, -n.x) + vec3(0.03, 0.11, 0.17) * max(0.0, n.y) * 0.8 + mix(vec3(0.16, 0.012, 0.01), vec3(0.012, 0.12, 0.05), freed) * (max(0.0, n.x) + max(0.0, -n.y));
          c += mix(low, loud, t.g) * pow(mix(t.r, t.b, freed), 2.0) * lit * front * (1.9 + hurt * 1.6 + charge * 0.7);
          c += mix(vec3(0.011, 0.001, 0.0015), vec3(0.001, 0.008, 0.003), freed) * lit;
          // A dark joint round every block.
          vec3 rim = abs(side) + abs(n);
          c *= mix(0.25, 1.0, smoothstep(0.5, 0.45, max(max(rim.x * step(abs(n.x), 0.5), rim.y * step(abs(n.y), 0.5)), rim.z * step(abs(n.z), 0.5))));
          c += vec3(0.5, 0.75, 1.0) * hurt * step(2.0, lit) * 1.2 + loud * ends * 1.5;
          gl_FragColor = vec4(mix(c, haze, 0.55 * smoothstep(0.5, -4.6, height)), 1.0);
        }`,
    }),
  );
  body.frustumCulled = false;
  group.add(body);

  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3, 1.45),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `varying vec2 at; varying float high; void main() { at = uv; high = position.y + 3.1; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 at; varying float high; uniform sampler2D face; uniform float fall; uniform float charge;
        ${SLIP}
        void main() {
          vec2 p = vec2(at.x + slip(high) * 0.35, at.y);
          float freed = step(0.12, fall);
          vec2 dot_ = vec2(12.0, 11.0) * (p * 1.24 - 0.12);
          float inside = step(0.0, dot_.x) * step(dot_.x, 12.0) * step(0.0, dot_.y) * step(dot_.y, 11.0);
          vec2 cell = abs(fract(dot_) - 0.5);
          float on = texture2D(face, vec2((dot_.x + freed * 12.0) / 24.0, dot_.y / 11.0)).r * inside;
          float round_ = smoothstep(0.5, 0.4, max(cell.x, cell.y));
          float edge = smoothstep(0.47, 0.5, max(abs(at.x - 0.5), abs(at.y - 0.5)));
          vec3 tint = mix(vec3(1.0, 0.16, 0.07), vec3(0.2, 1.0, 0.45), freed);
          vec3 c = tint * 0.028 * (0.7 + 0.3 * step(0.5, fract(at.y * 34.0))) + tint * (on * round_ * (1.7 + charge * 1.2 + hurt * 1.6) + on * 0.3 + edge * 0.35);
          if (fall > 0.75 + dice(floor(dot_)) * 0.2) discard;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  face.position.set(0, 3.1, 0.72);
  group.add(face);

  // Each window has left a few copies behind, the way they do when a program hangs.
  const copies = small ? 2 : 4;
  const shown = small ? WINDOWS.slice(0, 4) : WINDOWS;
  const plane = new THREE.PlaneGeometry(2.6, 1.3);
  const panes = new THREE.InstancedBufferGeometry();
  panes.index = plane.index;
  panes.setAttribute("position", plane.getAttribute("position"));
  panes.setAttribute("uv", plane.getAttribute("uv"));
  const place: number[] = [];
  const which: number[] = [];
  shown.forEach(([, , x, y, z, scale], i) => {
    for (let k = copies - 1; k >= 0; k--) {
      place.push(x + k * 0.13 * Math.sign(x), y + k * 0.11, z - k * 0.12, scale);
      which.push(i, k);
    }
  });
  panes.setAttribute("place", new THREE.InstancedBufferAttribute(new Float32Array(place), 4));
  panes.setAttribute("which", new THREE.InstancedBufferAttribute(new Float32Array(which), 2));
  panes.instanceCount = which.length / 2;
  const errors = new THREE.Mesh(
    panes,
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      vertexShader: `
        attribute vec4 place; attribute vec2 which; uniform float fall; varying vec2 at; varying float back;
        ${SLIP}
        void main() {
          at = vec2((mod(which.x, 2.0) + uv.x) / 2.0, 1.0 - (floor(which.x / 2.0) + 1.0 - uv.y) / 3.0);
          back = which.y;
          float shut = smoothstep(0.0, 0.06, fall - 0.1 - which.x * 0.05);
          float turn = -sign(place.x) * 0.35;
          vec3 p = position * place.w * vec3(1.0, 1.0 - shut, 1.0);
          p = vec3(p.x * cos(turn), p.y, -p.x * sin(turn));
          p += place.xyz + vec3(0.0, sin(time * 0.6 + which.x * 2.0) * 0.08 * (1.0 - still), 0.0);
          p.x += slip(place.y + which.x) * 0.5;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `varying vec2 at; varying float back; uniform sampler2D sheet; uniform vec3 haze;
        void main() {
          vec3 c = texture2D(sheet, at).rgb;
          gl_FragColor = vec4(mix(c * c * (back > 0.5 ? 0.3 : 1.05), haze, 0.12 + back * 0.12), 1.0);
        }`,
    }),
  );
  errors.frustumCulled = false;
  group.add(errors);

  // The cold light of a dead screen behind him, in drifting mist.
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 17),
    new THREE.ShaderMaterial({
      uniforms: { ...NOISE_UNIFORMS, time: uniforms.time, fall: uniforms.fall },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 at; void main() { at = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 at; uniform float time; uniform float fall; ${NOISE}
        void main() {
          float r = length(at);
          if (r > 1.0) discard;
          vec3 p = vec3(at * vec2(2.6, 1.8), time * 0.05);
          float mist = ${lite ? "noise(p * 1.4 + noise(p * 2.0) * 1.5)" : "noise(p * 1.4 + noise(p * 2.0) * 1.5) * 0.6 + noise(p * 4.3 + 7.0) * 0.4"};
          vec3 c = mix(vec3(0.03, 0.17, 0.26), vec3(0.12, 0.1, 0.24), smoothstep(-0.2, -0.8, at.y));
          gl_FragColor = vec4(c * (0.35 + smoothstep(0.3, 0.75, mist) * 1.5) * pow(1.0 - r, 1.5) * 1.15 * (1.0 - min(1.0, fall)), 1.0);
        }`,
    }),
  );
  glow.position.set(0, 2.4, -4);
  glow.renderOrder = -1;
  group.add(glow);
  box.dispose();
  plane.dispose();

  return {
    group,
    uniforms,
    dispose() {
      for (const t of [uniforms.text, uniforms.face, uniforms.sheet]) t.value.dispose();
    },
  };
}
