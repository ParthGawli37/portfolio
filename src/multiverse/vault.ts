import * as THREE from "three";
import { METAL, PLASTER, WORN, sheet, type createBronze } from "./bronze";
import { NOISE, NOISE_UNIFORMS } from "./noise";

const { clamp } = THREE.MathUtils;
const V = THREE.Vector3;
type Bronze = ReturnType<typeof createBronze>;

/** The round opening: how wide, how high its middle is, and the narrower way in below it. */
export const DOOR = { r: 2.75, y: 3.25, neck: 1.75, slide: 2.95 };
/** The motto, in raised letters around the door. */
const MOTTO = "NOTHING SHIPS UNTESTED";

const BRONZE = 0xa06a34;
const GOLD = 0xd09a50;
const DARK = 0x4a3019;
const STONE = 0x6b4a2d;

const smooth = (k: number) => k * k * (3 - 2 * k);
/** Always the same "random" value for the same number. */
const chance = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** A keyhole: a circle that opens into a straight way down to the floor. */
function keyhole(r: number, neck: number, z: number, steps = 96) {
  const row: THREE.Vector3[] = [];
  const turn = Math.asin(Math.min(1, neck / r));
  const from = -Math.PI / 2 + turn;
  const low = DOOR.y - r * Math.cos(turn);
  row.push(new V(neck + 0.22, 0, z), new V(neck + 0.12, low * 0.55, z));
  for (let i = 0; i <= steps; i++) {
    const a = from + (i / steps) * (Math.PI * 2 - turn * 2);
    row.push(new V(Math.cos(a) * r, DOOR.y + Math.sin(a) * r, z));
  }
  row.push(new V(-neck - 0.12, low * 0.55, z), new V(-neck - 0.22, 0, z));
  return row;
}

/** The letters of the motto as a relief: a picture of heights, bent around the arch. */
function motto(bronze: Bronze) {
  const c = document.createElement("canvas");
  c.width = 4096;
  c.height = 256;
  const pen = c.getContext("2d")!;
  pen.fillStyle = "#000";
  pen.fillRect(0, 0, c.width, c.height);
  pen.font = "500 176px Saira, sans-serif";
  pen.letterSpacing = "46px";
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillStyle = "#fff";
  const wide = pen.measureText(MOTTO).width;
  pen.translate(c.width / 2 + 23, c.height / 2 + 10);
  pen.scale(Math.min(1, (c.width - 260) / wide), 1);
  pen.fillText(MOTTO, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.anisotropy = 8;
  map.generateMipmaps = true;
  const [r0, r1, span] = [3.98, 4.62, Math.PI * 0.86];
  const rows = [r0, r1].map((r) => Array.from({ length: 121 }, (_, i) => {
    const a = Math.PI / 2 + span / 2 - (i / 120) * span;
    return new V(Math.cos(a) * r, DOOR.y + Math.sin(a) * r, 0);
  }));
  const g = sheet(rows);
  const uv = new Float32Array(121 * 2 * 2);
  for (let row = 0; row < 2; row++) for (let i = 0; i < 121; i++) uv.set([i / 120, row], (row * 121 + i) * 2);
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  const m = bronze.material({ color: 0xf0b565, metalness: 1, roughness: 0.3, alphaMap: map, alphaTest: 0.5, bumpMap: map, bumpScale: 3, emissive: 0x3a1c06 }, false);
  // Three layers, one just before the other, make the letters thick.
  const group = new THREE.Group();
  for (const z of [0, 0.025, 0.05]) {
    const layer = new THREE.Mesh(g, m);
    layer.position.z = z;
    layer.castShadow = layer.receiveShadow = true;
    group.add(layer);
  }
  return { group, map };
}

/**
 * A round vault door in a carved wall. Its bolts draw back, the wheel in the
 * middle turns, and then the two halves of the dome roll apart into the wall.
 */
export function createVault(bronze: Bronze, time: { value: number }, small: boolean) {
  const { joiner } = bronze;
  const group = new THREE.Group();
  const frame = joiner();

  // The carved wall: grooves that run out from the door like rays, each with its own depth and a broken edge.
  const rays = small ? 132 : 200;
  const each = 6;
  const start = Math.asin(2.6 / 3.75);
  const from = -Math.PI / 2 + start;
  const carve = (r0: number, r1: number, steps: number, deep: number, z: number) => {
    const rows: THREE.Vector3[][] = [];
    for (let s = 0; s <= steps; s++) {
      const r = r0 + (r1 - r0) * (s / steps);
      const row: THREE.Vector3[] = [];
      for (let i = 0; i <= rays * each; i++) {
        const a = from + (i / (rays * each)) * (Math.PI * 2 - start * 2);
        const n = Math.floor(i / each);
        const f = (i % each) / each;
        // Broken into blocks along its length
        const block = Math.floor(r * (1.1 + chance(n) * 0.9) + chance(n + 60) * 5);
        const ridge = f < 0.17 || f > 0.83 ? 0 : 0.6 + 0.4 * Math.sin(((f - 0.17) / 0.66) * Math.PI);
        const h = ridge * deep * (0.35 + 0.65 * chance(n * 7 + block * 13));
        row.push(new V(Math.cos(a) * r, DOOR.y + Math.sin(a) * r, z + h));
      }
      rows.push(row);
    }
    return sheet(rows, true);
  };
  frame.add(carve(3.72, 4.78, small ? 6 : 10, 0.05, 0.86), DARK, WORN);
  frame.add(carve(4.92, 15, small ? 26 : 46, 0.2, 0.72), STONE, [0.25, 0.7]);
  for (const [r, thick, tint] of [[4.85, 0.075, GOLD], [7.4, 0.06, BRONZE]] as const) frame.add(new THREE.TorusGeometry(r, thick, 12, 160).translate(0, DOOR.y, 0.86), tint);

  // The frame: a gold edge, a wide smooth hollow and an inner edge, all in the shape of a keyhole.
  const band = (r0: number, n0: number, z0: number, r1: number, n1: number, z1: number, tint: number, finish: typeof METAL | typeof WORN = METAL) =>
    frame.add(sheet([keyhole(r0, n0, z0), keyhole(r1, n1, z1)], true), tint, finish);
  band(3.62, 2.5, 0.8, 3.62, 2.5, 1.04, GOLD);
  band(3.62, 2.5, 1.04, 3.76, 2.62, 1.04, GOLD);
  band(3.76, 2.62, 1.04, 3.8, 2.66, 0.8, GOLD);
  for (let i = 0; i < 7; i++) {
    // A hollow, deepest in its middle
    const [k, l] = [i / 7, (i + 1) / 7];
    const z = (q: number) => -0.02 + 0.84 * q * q;
    const r = (q: number) => DOOR.r + 0.16 + (3.62 - DOOR.r - 0.16) * q;
    const n = (q: number) => DOOR.neck + 0.12 + (2.5 - DOOR.neck - 0.12) * q;
    band(r(k), n(k), z(k), r(l), n(l), z(l), BRONZE, WORN);
  }
  band(DOOR.r, DOOR.neck, -0.2, DOOR.r, DOOR.neck, 0.1, GOLD);
  band(DOOR.r, DOOR.neck, 0.1, DOOR.r + 0.13, DOOR.neck + 0.1, 0.1, GOLD);
  band(DOOR.r + 0.13, DOOR.neck + 0.1, 0.1, DOOR.r + 0.16, DOOR.neck + 0.12, -0.02, GOLD);
  // Behind the wall, so that nothing shines through where the door slides away
  const back = new THREE.Shape([new THREE.Vector2(-15, -1), new THREE.Vector2(15, -1), new THREE.Vector2(15, 12), new THREE.Vector2(-15, 12)]);
  back.holes.push(new THREE.Path(keyhole(DOOR.r + 0.05, DOOR.neck + 0.05, 0).map((p) => new THREE.Vector2(p.x, p.y))));
  for (const z of [-0.24, -1.34]) frame.add(new THREE.ShapeGeometry(back, 24).translate(0, 0, z), DARK, WORN);
  // The threshold between the two
  frame.box(4.1, 0.12, 2.4, 0, -0.06, -0.25, DARK, WORN);
  frame.box(3.4, 0.03, 0.12, 0, 0.012, -0.35, GOLD);
  frame.box(3.4, 0.03, 0.12, 0, 0.012, -1.05, GOLD);

  // Steps, and a grating that leads up to them
  for (let i = 0; i < 3; i++) frame.box(8.6 + i * 2.2, 0.2, 1.3 + i * 0.75, 0, -0.1 - i * 0.2, 1.2 + (i * 0.75) / 2 + 0.3, i ? DARK : STONE, WORN, 0.03);
  const deck = -0.5;
  for (let z = 3.2; z < 18; z += 0.16) frame.add(new THREE.BoxGeometry(3.7, 0.05, 0.035).translate(0, deck, z), BRONZE, WORN);
  for (let x = -1.8; x <= 1.81; x += 0.3) frame.add(new THREE.BoxGeometry(0.03, 0.07, 14.9).translate(x, deck - 0.01, 10.6), DARK, WORN);
  for (const side of [-1, 1]) {
    frame.box(0.14, 0.24, 15, side * 1.95, deck, 10.6, DARK, WORN);
    frame.rod(0.045, 14.2, side * 2.05, deck + 1.02, 10.9, "z", GOLD);
    frame.rod(0.03, 14.2, side * 2.05, deck + 0.55, 10.9, "z", BRONZE);
    for (let z = 3.8; z < 18; z += 1.7) {
      frame.rod(0.05, 1.1, side * 2.05, deck + 0.5, z, "y", BRONZE);
      frame.add(new THREE.SphereGeometry(0.085, 16, 12).translate(side * 2.05, deck + 1.06, z), GOLD);
    }
    // Lamps on the wall on either side of the door
    frame.add(new THREE.CylinderGeometry(0.09, 0.2, 0.24, 24).translate(side * 5.55, 1.35, 1.35), GOLD);
    frame.add(new THREE.CylinderGeometry(0.2, 0.09, 0.24, 24).translate(side * 5.55, 2.65, 1.35), GOLD);
    frame.rod(0.045, 0.6, side * 5.55, 2, 1.1, "z", BRONZE);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.8;
      frame.rod(0.014, 1.1, side * 5.55 + Math.cos(a) * 0.15, 2, 1.35 + Math.sin(a) * 0.15, "y", GOLD);
    }
  }
  group.add(frame.mesh());
  const bulbs = new THREE.MeshBasicMaterial({ color: new THREE.Color(5.5, 2.7, 0.9) });
  for (const side of [-1, 1]) {
    const bulb = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.75, 8, 16), bulbs);
    bulb.position.set(side * 5.55, 2, 1.35);
    group.add(bulb);
  }
  const words = motto(bronze);
  words.group.position.z = 0.95;
  group.add(words.group);

  // The two halves of the dome
  const R = DOOR.r + 0.22;
  const bulge = 0.62;
  const surface = (r: number) => bulge * Math.sqrt(Math.max(0, 1 - (r / R) ** 2 * 0.96));
  const halves = [-1, 1].map((side) => {
    const leaf = new THREE.Group();
    const parts = joiner();
    const turn = (k: number) => (side > 0 ? -Math.PI / 2 + k * Math.PI : Math.PI / 2 + k * Math.PI);
    const steps = small ? 26 : 40;
    // Rings of plates, one a little higher than the next
    const edges = [0.001, 0.62, 0.66, 1.42, 1.46, 2.2, 2.24, 2.72, R];
    const lift = [0.05, 0.05, 0, 0, 0.035, 0.035, 0, 0, 0];
    const rows: THREE.Vector3[][] = [];
    for (let e = 0; e < edges.length - 1; e++)
      for (let s = 0; s < 4; s++) {
        const k = s / 4;
        const r = edges[e] + (edges[e + 1] - edges[e]) * k;
        rows.push(Array.from({ length: steps + 1 }, (_, i) => new V(Math.cos(turn(i / steps)) * r, Math.sin(turn(i / steps)) * r, surface(r) + lift[e] + (lift[e + 1] - lift[e]) * k)));
      }
    rows.push(Array.from({ length: steps + 1 }, (_, i) => new V(Math.cos(turn(i / steps)) * R, Math.sin(turn(i / steps)) * R, 0)));
    parts.add(sheet(rows, true), 0x8a5a2c, [1, 0.42]);
    // The cut face, seen once the door is open
    const cut = new THREE.Shape();
    cut.moveTo(-R, 0);
    for (let i = 0; i <= 40; i++) {
      const y = -R + (i / 40) * R * 2;
      cut.lineTo(y, surface(Math.abs(y)));
    }
    cut.lineTo(R, 0);
    parts.add(new THREE.ExtrudeGeometry(cut, { depth: 0.06, bevelEnabled: false })
        .applyMatrix4(new THREE.Matrix4().makeBasis(new V(0, 1, 0), new V(0, 0, 1), new V(1, 0, 0)))
        .translate(side > 0 ? 0 : -0.06, 0, 0), DARK, WORN);
    // Seams between the plates, rivets around the edge, and the four studs near the middle
    for (let i = 1; i < 6; i++) {
      const a = turn(i / 6);
      const seam = [1.46, 1.8, 2.2].map((r) => new V(Math.cos(a) * r, Math.sin(a) * r, surface(r) + 0.035));
      parts.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(seam), 6, 0.018, 6), DARK, WORN);
    }
    for (let i = 0; i < 15; i++) {
      const a = turn((i + 0.5) / 15);
      parts.add(new THREE.SphereGeometry(0.062, 14, 10).translate(Math.cos(a) * 2.5, Math.sin(a) * 2.5, surface(2.5) + 0.01), GOLD);
    }
    for (const k of [0.25, 0.75]) {
      const a = turn(k);
      parts.add(new THREE.CylinderGeometry(0.11, 0.13, 0.1, 24).rotateX(Math.PI / 2).translate(Math.cos(a) * 1.02, Math.sin(a) * 1.02, surface(1.02) + 0.04), GOLD);
    }
    parts.add(new THREE.TorusGeometry(1.44, 0.035, 8, 60, Math.PI).rotateZ(turn(0)).translate(0, 0, surface(1.44) + 0.02), GOLD);
    parts.add(new THREE.TorusGeometry(2.72, 0.05, 8, 80, Math.PI).rotateZ(turn(0)).translate(0, 0, surface(2.72)), GOLD);
    // The plate below the dome, that closes the way in
    parts.box(DOOR.neck + 0.35, 1.6, 0.16, side * (DOOR.neck + 0.35) * 0.5, -DOOR.y + 0.8, -0.1, 0x6a4522, WORN);
    for (let i = 0; i < 4; i++) parts.box(0.05, 0.62, 0.05, side * (0.3 + i * 0.4), -DOOR.y + 0.45, 0, GOLD);
    leaf.add(parts.mesh());

    // Half of the wheel. Both halves turn together until they stand exactly as they did, and then come apart.
    const wheel = joiner();
    wheel.add(new THREE.TorusGeometry(0.62, 0.062, 14, 44, Math.PI).rotateZ(turn(0)), GOLD);
    wheel.add(new THREE.TorusGeometry(0.33, 0.05, 12, 34, Math.PI).rotateZ(turn(0)), BRONZE);
    wheel.add(new THREE.CylinderGeometry(0.24, 0.3, 0.3, 30, 1, false, side > 0 ? 0 : Math.PI, Math.PI).rotateX(Math.PI / 2), BRONZE);
    for (let i = 0; i < 3; i++) {
      const a = turn((i + 0.5) / 3);
      wheel.add(new THREE.CylinderGeometry(0.036, 0.055, 0.62, 14).translate(0, 0.52, 0).rotateZ(a - Math.PI / 2), GOLD);
      wheel.add(new THREE.SphereGeometry(0.085, 18, 14).translate(Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0), GOLD);
    }
    const spin = wheel.mesh();
    spin.position.z = surface(0) + 0.2;
    leaf.add(spin);
    leaf.position.set(0, DOOR.y, -0.94);
    group.add(leaf);
    return { leaf, spin, side };
  });

  // Bolts all round, that hold the dome in its frame
  const bolts = Array.from({ length: 10 }, (_, i) => {
    const a = -0.42 + (i / 9) * (Math.PI + 0.84);
    const parts = joiner();
    parts.rod(0.1, 0.66, 0, 0, 0, "x", GOLD);
    parts.add(new THREE.SphereGeometry(0.1, 16, 12).translate(-0.33, 0, 0), GOLD);
    parts.box(0.3, 0.34, 0.26, 0.52, 0, 0, DARK, WORN, 0.05);
    const bolt = parts.mesh();
    bolt.rotation.z = a;
    group.add(bolt);
    return { bolt, a };
  });

  // Light in the seam
  const seam = new THREE.Mesh(new THREE.PlaneGeometry(0.035, DOOR.r * 2 + 0.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.7, 0.6) }));
  seam.position.set(0, DOOR.y - 0.1, -1);
  group.add(seam);

  // Steam that comes up from under the grating, and rushes out when the door opens
  const rush = { value: 0 };
  const steam = new THREE.ShaderMaterial({
    uniforms: { ...NOISE_UNIFORMS, time, rush },
    transparent: true,
    depthWrite: false,
    vertexShader: `attribute vec4 puff; varying vec2 at; varying float id; varying vec3 w; uniform float time; uniform float rush;
      void main() {
        at = uv * 2.0 - 1.0; id = puff.w;
        vec3 p = puff.xyz;
        p.y += sin(time * 0.09 + id * 20.0) * 0.25;
        p.x += sign(p.x) * rush * 1.1;
        vec4 v = viewMatrix * modelMatrix * vec4(p, 1.0);
        v.xy += position.xy * (1.0 + rush * 0.25);
        w = p;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `varying vec2 at; varying float id; varying vec3 w; uniform float time; uniform float rush; ${NOISE}
      void main() {
        float r = length(at);
        if (r > 1.0) discard;
        vec3 p = vec3(at * 1.25 + vec2(id * 17.0, -time * 0.07), id * 9.0 + time * 0.04);
        float body = noise(p) * 0.55 + noise(p * 2.3) * 0.3 + noise(p * 5.0) * 0.15;
        float a = smoothstep(0.36, 0.95, body + 0.3 - r * 0.5) * smoothstep(1.0, 0.35, r);
        float lit = exp(-pow(abs(abs(w.x + at.x * 1.6) - 5.2) * 0.42, 2.0));
        vec3 c = vec3(0.09, 0.045, 0.018) + vec3(0.85, 0.4, 0.13) * lit * 0.55 + vec3(1.0, 0.55, 0.2) * rush * exp(-abs(w.x) * 0.5) * 0.5;
        gl_FragColor = vec4(c, a * (0.5 + rush * 0.2));
      }`,
  });
  const count = small ? 9 : 16;
  const puffs = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(6.4, 4.6);
  puffs.index = quad.index;
  puffs.setAttribute("position", quad.attributes.position);
  puffs.setAttribute("uv", quad.attributes.uv);
  const spots = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) spots.set([(i % 2 ? 1 : -1) * (2.6 + chance(i) * 5.4), -0.5 + chance(i + 40) * 1.6, 1.9 + (i / count) * 5, chance(i + 9)], i * 4);
  puffs.setAttribute("puff", new THREE.InstancedBufferAttribute(spots, 4));
  puffs.instanceCount = count;
  const cloud = new THREE.Mesh(puffs, steam);
  cloud.frustumCulled = false;
  cloud.renderOrder = 3;
  group.add(cloud);

  // The floor far below
  const dark = joiner();
  dark.box(60, 0.3, 30, 0, -1.7, 14, 0x1c130c, PLASTER);
  group.add(dark.mesh());

  let before = 0;
  return {
    group,
    /** 0 is shut, 1 is open. */
    set(open: number) {
      const free = smooth(clamp(open / 0.2, 0, 1));
      const turned = smooth(clamp((open - 0.12) / 0.33, 0, 1));
      const apart = smooth(clamp((open - 0.42) / 0.58, 0, 1));
      for (const { bolt, a } of bolts) {
        const r = DOOR.r + 0.32 + free * 0.34;
        bolt.position.set(Math.cos(a) * r, DOOR.y + Math.sin(a) * r, -0.42);
      }
      for (const { leaf, spin, side } of halves) {
        leaf.position.x = side * (0.012 + apart * DOOR.slide);
        spin.rotation.z = -turned * Math.PI * 2;
      }
      seam.visible = apart < 0.05;
      rush.value += ((open > before ? Math.sin(clamp((open - 0.38) / 0.62, 0, 1) * Math.PI) : 0) - rush.value) * 0.06;
      before = open;
    },
    dispose() {
      words.map.dispose();
      quad.dispose();
    },
  };
}
