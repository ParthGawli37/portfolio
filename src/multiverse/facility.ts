import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CARPET, CHECK, CONCRETE, MARBLE, METAL, PARQUET, PLASTER, TILE, TRAVERTINE, WALNUT, WORN, sheet, type createBronze } from "./bronze";
import { createCity } from "./city";
import { BRONZE, CREAM, GOLD, NUT, ORANGE, PANEL, TEAL, arch, type createDisplays } from "./displays";
import type { Lamp } from "./glow";
import type { Person } from "./people";
import { ATRIUM, FLOOR, LIFT, LONG, RECEPTION, SIDE, SIDES, STAIR, TOP, around, fromRoom, stairHeight, type Block, type RoomId, type SideRoom } from "./plan";
import { posterOf } from "./posters";
import { deskLoad, type Papers } from "./props";

const V = THREE.Vector3;
const TURN = Math.PI * 2;
const deg = Math.PI / 180;
type Finish = readonly [number, number];
type Tone = readonly [number, number, number];

const MUSTARD = 0xc98a24;
const RUST = 0x7c2a12;
const INK = 0x14100e;
const SAND = 0xb99468;
/** What lamps shine with. */
const AMBER: Tone = [1, 0.66, 0.34];
const WARM: Tone = [1, 0.78, 0.5];
const HONEY: Tone = [1, 0.7, 0.2];
const EMBER: Tone = [1, 0.42, 0.13];
const SEA: Tone = [0.3, 0.9, 0.8];
/** How bright the lamps themselves look. */
const LIT = { warm: [2.5, 1.4, 0.5], soft: [0.86, 0.54, 0.24], honey: [1.05, 0.6, 0.09], ember: [2.6, 0.95, 0.22], sea: [0.35, 1.5, 1.3], dim: [0.72, 0.45, 0.2] } satisfies Record<string, Tone>;

/** The way through a wall: straight sides and a flat round top. */
const DOORWAY = { half: 2.1, spring: 3.1, rise: 1.15 };

export interface Built {
  id: RoomId;
  group: THREE.Group;
}
export interface Display {
  id: string;
  place: THREE.Group;
  marks: THREE.Vector3[];
  room: SideRoom;
}

/** Part of a flat ring lying on the floor, from angle a0 to a1, h high. Its middle is at 0. */
function sector(r0: number, r1: number, a0: number, a1: number, h: number, steps = 48) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, r1, -a1, -a0, false);
  if (r0 > 0) {
    if (a1 - a0 > TURN - 0.001) shape.holes.push(new THREE.Path().absarc(0, 0, r0, 0, TURN, true));
    else shape.absarc(0, 0, r0, -a0, -a1, true);
  }
  return new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: steps }).rotateX(-Math.PI / 2);
}
/** An outline (distance from the middle, height) swept round from a0 to a1. An outline that rises faces inwards. */
function swept(outline: [number, number][], a0: number, a1: number, steps: number) {
  return sheet(outline.map(([r, y]) => Array.from({ length: steps + 1 }, (_, i) => new V(Math.cos(a0 + ((a1 - a0) * i) / steps) * r, y, Math.sin(a0 + ((a1 - a0) * i) / steps) * r))));
}
/** Turns something built facing +z so that it stands at an angle of the ring and faces the middle. */
const facing = <G extends THREE.BufferGeometry>(g: G, angle: number, r: number) => g.rotateY(Math.atan2(-Math.cos(angle), -Math.sin(angle))).translate(Math.cos(angle) * r, 0, Math.sin(angle) * r);

/** Builds the reception, the atrium with its stairs, and the six rooms beside it. */
export function createFacility(bronze: ReturnType<typeof createBronze>, displays: ReturnType<typeof createDisplays>, time: { value: number }, small: boolean) {
  const { plate, panel } = displays;
  const lampPaint = new THREE.MeshBasicMaterial({ vertexColors: true });
  const lamps: Lamp[] = [];
  const blocks: Block[] = [];
  const crew: Person[] = [];
  const doors: { id: string; at: THREE.Vector3; level: number }[] = [];
  let rooms: Built[] = [];
  const steps = (n: number) => Math.round(small ? n * 0.6 : n);

  /** Everything needed to fill one room, in the measures of that room. */
  function kit(id: RoomId, level: number, place: (x: number, y: number, z: number) => THREE.Vector3, turn: number) {
    const group = new THREE.Group();
    group.position.copy(place(0, 0, 0));
    group.rotation.y = turn;
    const frame = bronze.joiner();
    const lit: THREE.BufferGeometry[] = [];
    const k = {
      id,
      group,
      frame,
      /** A plain block, for things of which there are many. */
      flat: (w: number, h: number, d: number, x: number, y: number, z: number, tint: number, finish: Finish = METAL) => frame.add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), tint, finish),
      /** Something that glows. */
      glow(g: THREE.BufferGeometry, tone: Tone) {
        const plain = g.index ? g.toNonIndexed() : g;
        if (plain !== g) g.dispose();
        const n = plain.attributes.position.count;
        const colors = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) colors.set(tone, i * 3);
        plain.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        plain.deleteAttribute("uv");
        plain.deleteAttribute("normal");
        lit.push(plain);
      },
      lamp: (x: number, y: number, z: number, color: Tone, power: number) => void lamps.push({ room: id, at: place(x, y, z), color, power: power * 0.62 }),
      block(x: number, z: number, r: number) {
        const p = place(x, 0, z);
        blocks.push({ x: p.x, z: p.z, r, level });
      },
      person(p: Person) {
        const at = place(p.at[0], 0, p.at[1]);
        crew.push({ ...p, at: [at.x, at.z], face: p.face + turn, up: level * FLOOR + (p.up ?? 0) });
      },
      poster(i: number, x: number, y: number, z: number, face: number, size = 1) {
        const paper = new THREE.Mesh(new THREE.PlaneGeometry(1.5 * size, 2.1 * size), bronze.material({ map: posterOf(i), metalness: 0, roughness: 0.55 }, false, false));
        paper.position.set(x, y, z).add(new V(Math.sin(face), 0, Math.cos(face)).multiplyScalar(0.07));
        paper.rotation.y = face;
        group.add(paper);
        frame.add(new THREE.BoxGeometry(1.5 * size + 0.14, 2.1 * size + 0.14, 0.1).rotateY(face).translate(x, y, z), GOLD);
      },
      plant(x: number, z: number, size = 1) {
        frame.add(new THREE.CylinderGeometry(0.42 * size, 0.3 * size, 0.7 * size, 20).translate(x, 0.35 * size, z), ORANGE, PLASTER);
        const leaves = small ? 9 : 17;
        for (let i = 0; i < leaves; i++) {
          const a = i * 2.4;
          const tall = (1.1 + ((i * 7) % 5) * 0.14) * size;
          const leaf = new THREE.SphereGeometry(0.5, 6, 6).scale(0.2 * size, tall, 0.03).translate(0, tall * 0.42, 0);
          frame.add(leaf.rotateX(0.25 + (i % 4) * 0.24).rotateY(a).translate(x, 0.62 * size, z), i % 3 ? 0x2f4f2c : 0x476a34, PLASTER);
        }
        k.block(x, z, 0.4 * size);
      },
      /** Cushions along a curve, turned towards its middle. */
      sofa(cx: number, cz: number, r: number, a0: number, a1: number, tint: number, solid = true) {
        const n = Math.max(2, Math.round(((a1 - a0) * r) / 1.15));
        const wide = ((a1 - a0) * r) / n;
        for (let i = 0; i < n; i++) {
          const a = a0 + ((i + 0.5) / n) * (a1 - a0);
          const put = (g: THREE.BufferGeometry, color: number, finish: Finish) => frame.add(facing(g, a, r).translate(cx, 0, cz), color, finish);
          put(new THREE.BoxGeometry(wide * 1.02, 0.34, 1.1).translate(0, 0.3, 0), NUT, WALNUT);
          put(cushion(wide * 0.98, 0.3, 1).translate(0, 0.62, 0.05), tint, PLASTER);
          put(cushion(wide * 0.98, 0.85, 0.32).rotateX(-0.14).translate(0, 1.05, -0.5), tint, PLASTER);
          if (solid) k.block(cx + Math.cos(a) * r, cz + Math.sin(a) * r, 0.62);
        }
        for (const a of [a0, a1]) frame.add(facing(new THREE.BoxGeometry(0.12, 0.9, 1.2).translate(0, 0.5, -0.02), a, r).translate(cx, 0, cz), NUT, WALNUT);
      },
      close() {
        if (lit.length) group.add(new THREE.Mesh(mergeGeometries(lit), lampPaint));
        lit.forEach((g) => g.dispose());
        group.add(frame.mesh());
        rooms.push({ id, group });
      },
    };
    return k;
  }
  type Kit = ReturnType<typeof kit>;
  const cushion = (w: number, h: number, d: number) => {
    // A block with all its edges pressed soft
    const g = new THREE.BoxGeometry(w, h, d, 4, 3, 4);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i) / (w / 2), p.getY(i) / (h / 2), p.getZ(i) / (d / 2)];
      const s = 1 - 0.1 * (x * x * y * y + y * y * z * z + x * x * z * z);
      p.setXYZ(i, (x * s * w) / 2, (y * s * h) / 2, (z * s * d) / 2);
    }
    g.computeVertexNormals();
    return g;
  };
  /** A wall with a doorway in it, facing +z at 0, and brass round the opening. */
  function gate(k: Kit, half: number, high: number, thick: number, tint: number, finish: Finish, put: (g: THREE.BufferGeometry) => THREE.BufferGeometry, hole = DOORWAY) {
    const shape = new THREE.Shape([new THREE.Vector2(-half, 0), new THREE.Vector2(half, 0), new THREE.Vector2(half, high), new THREE.Vector2(-half, high)]);
    shape.holes.push(new THREE.Path(arch(hole.half, hole.spring, hole.rise, 0, 24).map((p) => new THREE.Vector2(p.x, p.y))));
    k.frame.add(put(new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }).translate(0, 0, -thick)), tint, finish);
    for (const [grow, r] of [[0, 0.075], [0.3, 0.035]]) {
      const line = new THREE.CatmullRomCurve3(arch(hole.half + grow, hole.spring, hole.rise + grow, 0.02, 24), false, "catmullrom", 0.02);
      k.frame.add(put(new THREE.TubeGeometry(line, steps(70), r, 6)), GOLD);
    }
  }

  /** Dark glass with a round tube in each field: traces, dials and rings that turn. */
  function tubes(w: number, h: number, cols: number, rows: number) {
    return new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.ShaderMaterial({
        uniforms: { time, grid: { value: new THREE.Vector2(cols, rows) } },
        vertexShader: `varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying vec2 at; uniform vec2 grid; uniform float time;
          float h(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
          void main() {
            vec2 cell = floor(at * grid);
            vec2 q = (fract(at * grid) - 0.5) * 2.3;
            float r = length(q), a = atan(q.y, q.x), kind = h(cell + 1.7), go = time * (0.3 + kind);
            vec3 ink = kind > 0.72 ? vec3(0.25, 1.0, 0.85) : vec3(1.0, 0.55, 0.16);
            float line;
            if (kind < 0.3) { float y = 0.3 * sin(q.x * 5.0 + go * 2.0) * sin(q.x * 1.7 + kind * 9.0); line = smoothstep(0.06, 0.0, abs(q.y - y)) + 0.3 * smoothstep(0.25, 0.0, abs(q.y - y)); }
            else if (kind < 0.6) { float s = mod(a - go, 6.2832) / 6.2832; line = s * s * 0.7 + smoothstep(0.03, 0.0, abs(fract(r * 3.0) - 0.5) / 3.0) * 0.6; }
            else { line = smoothstep(0.03, 0.0, abs(r - 0.7)) + smoothstep(0.03, 0.0, abs(r - 0.35 - 0.1 * sin(go))) + step(0.75, fract(a * 3.0 + go * 0.4)) * step(0.45, r) * step(r, 0.62) * 0.8; }
            vec3 c = ink * (0.05 + line * 0.95) * (0.82 + 0.18 * sin(at.y * grid.y * 90.0)) * (1.0 - 0.45 * r * r);
            c = mix(vec3(0.014, 0.009, 0.006), c, smoothstep(1.0, 0.96, r));
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
  }
  /** Light that turns slowly in arms, like cream in coffee. */
  function swirl(r: number, strength: number) {
    return new THREE.Mesh(
      new THREE.CircleGeometry(r, 64),
      new THREE.ShaderMaterial({
        uniforms: { time, strength: { value: strength } },
        vertexShader: `varying vec2 at; void main() { at = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying vec2 at; uniform float time; uniform float strength;
          void main() {
            float r = length(at), a = atan(at.y, at.x);
            float turn = a * 3.0 + 7.0 * log(r + 0.12) - time * 0.35;
            float arms = 0.5 + 0.5 * sin(turn + 0.8 * sin(a * 2.0 + r * 6.0 - time * 0.2));
            float fine = 0.5 + 0.5 * sin(turn * 4.0 + r * 30.0 + sin(a * 5.0 + time * 0.3) * 1.5);
            vec3 c = mix(vec3(0.015, 0.2, 0.19), vec3(1.25, 0.5, 0.08), smoothstep(0.35, 0.95, arms * 0.75 + fine * 0.25));
            c += vec3(1.6, 0.8, 0.2) * exp(-r * r * 9.0);
            gl_FragColor = vec4(c * strength * smoothstep(1.0, 0.93, r), 1.0);
          }`,
      }),
    );
  }

  /** The round reception: a glowing disc above, a desk like a bowl below, and walnut all the way round. */
  function reception() {
    const k = kit("reception", 0, (x, y, z) => new V(x, y, RECEPTION.z + z), 0);
    const { frame, glow, lamp } = k;
    const { r, high } = RECEPTION;
    const [front, back] = [30 * deg, 14.5 * deg];
    // From the door into the round
    const begin = -1.35 - RECEPTION.z;
    frame.add(sheet([arch(4, 5.3, 1.1, begin), arch(4, 4.2, 1.1, r * 0.86)]), NUT, WALNUT);
    // Walls of walnut slats on dark panels, open at the door and at the back
    for (const [a0, a1] of [[90 * deg + front, 270 * deg - back], [-90 * deg + back, 90 * deg - front]]) {
      frame.add(swept([[r, 0], [r, high]], a0, a1, steps(60)), PANEL, WALNUT);
      frame.add(swept([[r - 0.16, 0], [r - 0.16, 0.42], [r, 0.42]], a0, a1, steps(60)), INK, MARBLE);
      for (const y of [0.46, high - 1.02]) frame.add(swept([[r, y - 0.03], [r - 0.2, y - 0.03], [r - 0.2, y + 0.03], [r, y + 0.03]], a0, a1, steps(60)), GOLD);
      const many = Math.round((a1 - a0) / (small ? 0.075 : 0.045));
      for (let i = 0; i <= many; i++) frame.add(facing(new THREE.BoxGeometry(0.17, high - 1.5, 0.15).translate(0, (high - 1.5) / 2 + 0.48, 0), a0 + ((a1 - a0) * i) / many, r - 0.06), i % 9 === 4 ? ORANGE : NUT, i % 9 === 4 ? PLASTER : WALNUT);
    }
    // Over both openings the wall goes on
    frame.add(swept([[r, 4.3], [r, high]], 90 * deg - front, 90 * deg + front, 16), PANEL, WALNUT);
    frame.add(swept([[r, 4.2], [r, high]], 270 * deg - back, 270 * deg + back, 10), PANEL, WALNUT);
    // The ceiling steps up in rings to one great disc of light
    frame.add(swept([[r, high - 0.9], [r - 1.3, high - 0.9], [r - 1.3, high - 0.45], [r - 2.6, high - 0.45], [r - 2.6, high], [0, high]], 0, TURN, steps(90)), CREAM, PLASTER);
    for (const [d, y] of [[r - 1.3, high - 0.9], [r - 2.6, high - 0.45], [4.15, high - 0.02]]) frame.add(new THREE.TorusGeometry(d, 0.07, 8, steps(110)).rotateX(Math.PI / 2).translate(0, y, 0), GOLD);
    glow(new THREE.CircleGeometry(4.1, steps(80)).rotateX(Math.PI / 2).translate(0, high - 0.03, 0), LIT.soft);
    for (let i = 0; i < 12; i++) frame.add(new THREE.BoxGeometry(0.05, 0.06, 4.1).translate(0, high - 0.05, 2.05).rotateY((i / 12) * TURN), GOLD);
    for (const d of [1.4, 2.8]) frame.add(new THREE.TorusGeometry(d, 0.035, 6, steps(80)).rotateX(Math.PI / 2).translate(0, high - 0.05, 0), GOLD);
    glow(new THREE.TorusGeometry(r - 1.45, 0.05, 6, steps(110)).rotateX(Math.PI / 2).translate(0, high - 0.6, 0), LIT.ember);
    lamp(0, high - 0.6, 0, WARM, 26);
    for (let i = 0; i < 8; i++) lamp(Math.cos((i / 8) * TURN) * 6.6, high - 1.2, Math.sin((i / 8) * TURN) * 6.6, i % 2 ? EMBER : AMBER, 5.5);
    lamp(0, 3.6, 8.4, AMBER, 8);
    lamp(0, 3.6, -9.6, AMBER, 7);
    // The floor: carpet, with a round of terrazzo under the desk
    frame.add(new THREE.CircleGeometry(r + 0.1, steps(80)).rotateX(-Math.PI / 2), ORANGE, CARPET);
    frame.add(new THREE.RingGeometry(3.3, 3.42, steps(80)).rotateX(-Math.PI / 2).translate(0, 0.012, 0), GOLD);
    frame.add(new THREE.CircleGeometry(3.3, steps(60)).rotateX(-Math.PI / 2).translate(0, 0.01, 0), INK, MARBLE);
    // The desk
    const bowl: [number, number][] = [[1.75, 1.32], [2.42, 1.32], [2.46, 1.24], [2.3, 0.86], [1.95, 0.42], [1.62, 0.12], [1.6, 0]];
    frame.add(swept(bowl, 0, TURN, steps(72)), ORANGE, PLASTER);
    frame.add(swept([[1.75, 0], [1.75, 1.32]], 0, TURN, steps(50)), RUST, PLASTER);
    frame.add(swept([[1.7, 1.36], [2.5, 1.36], [2.52, 1.33], [2.5, 1.29]], 0, TURN, steps(72)), NUT, WALNUT);
    frame.add(new THREE.TorusGeometry(2.36, 0.035, 8, steps(80)).rotateX(Math.PI / 2).translate(0, 0.98, 0), GOLD);
    glow(new THREE.TorusGeometry(1.72, 0.03, 6, steps(70)).rotateX(Math.PI / 2).translate(0, 0.05, 0), LIT.ember);
    lamp(0, 0.4, 3, EMBER, 1.4);
    k.block(0, 0, 2.55);
    k.person({ kind: "clerk", at: [0.25, 0.1], face: 0.1, act: "read" });
    // A round lamp and a small bell on the desk
    for (const a of [40, 215]) {
      const [x, z] = [Math.cos(a * deg) * 2.1, Math.sin(a * deg) * 2.1];
      frame.rod(0.025, 0.5, x, 1.6, z, "y", GOLD);
      frame.add(new THREE.CylinderGeometry(0.14, 0.17, 0.05, 20).translate(x, 1.38, z), GOLD);
      glow(new THREE.SphereGeometry(0.17, 16, 12).translate(x, 1.95, z), LIT.warm);
    }
    // Benches along the wall, for those who wait
    k.sofa(0, 0, 7.1, 148 * deg, 205 * deg, ORANGE, false);
    k.sofa(0, 0, 7.1, -25 * deg, 32 * deg, MUSTARD, false);
    for (const a of [150, 160, 170, 180, 190, 200, -22, -12, -2, 8, 18, 28]) k.block(Math.cos(a * deg) * 7.2, Math.sin(a * deg) * 7.2, 0.7);
    k.person({ kind: "operator", at: polar(163, 7), face: Math.atan2(-Math.cos(163 * deg), -Math.sin(163 * deg)), act: "sit" });
    k.person({ kind: "engineer", at: polar(12, 7), face: Math.atan2(-Math.cos(12 * deg), -Math.sin(12 * deg)), act: "sit" });
    k.plant(-6.2, 4.1);
    k.plant(6.2, 4.1);
    for (const s of [-1, 1]) {
      k.poster(s > 0 ? 0 : 3, s * 5.95, 2.75, -5.6, Math.atan2(-s * 5.95, 5.6), 0.9);
      k.person({ kind: "guard", at: [s * 2.95, -6.9], face: -s * 0.25, act: "guard" });
    }
    k.close();
  }

  /** The atrium: three floors of balconies round one tall space, with the stairs along its back. */
  function atrium() {
    const k = kit("atrium", 0, (x, y, z) => new V(x, y, ATRIUM.z + z), 0);
    const { frame, glow, lamp } = k;
    const { r, edge, high } = ATRIUM;
    const gap = 9.6 * deg;
    const openings = [
      [0, 90, 180],
      [0, 180],
      [0, 180, 270],
    ];
    openings.forEach((list, level) => {
      const base = level * FLOOR;
      // Concrete between the doorways, and above them
      list.forEach((a, i) => {
        const next = list[i + 1] ?? list[0] + 360;
        frame.add(swept([[r, base], [r, base + FLOOR]], a * deg + gap, next * deg - gap, steps((next - a) / 3)), level === 1 ? 0xa9805a : SAND, CONCRETE);
        frame.add(swept([[r - 0.12, base], [r - 0.12, base + 0.3], [r, base + 0.3]], a * deg + gap, next * deg - gap, steps((next - a) / 3)), INK, MARBLE);
        frame.add(swept([[r, base + 4.25], [r, base + FLOOR]], a * deg - gap, a * deg + gap, 8), SAND, CONCRETE);
        gate(k, 2.75, 4.95, 0.34, a === 90 ? NUT : ORANGE, a === 90 ? WALNUT : PLASTER, (g) => facing(g, a * deg, r - 0.42).translate(0, base, 0));
        const side = SIDES.find((s) => s.level === level && s.side === (a === 0 ? 1 : -1));
        const name = a === 90 ? "Way out" : a === 270 ? "Control room" : side!.name;
        const sign = plate(name, 0.46);
        const holder = new THREE.Group();
        holder.position.copy(around(a * deg, r - 0.72, base + 4.72)).setZ(Math.sin(a * deg) * (r - 0.72));
        holder.rotation.y = Math.atan2(-Math.cos(a * deg), -Math.sin(a * deg));
        holder.add(sign);
        k.group.add(holder);
        const wide = (sign.geometry as THREE.PlaneGeometry).parameters.width;
        frame.add(facing(new THREE.BoxGeometry(wide + 0.16, 0.6, 0.14).translate(0, base + 4.72, 0), a * deg, r - 0.65), GOLD);
        doors.push({ id: a === 90 ? "lobby" : a === 270 ? "control" : side!.page, at: around(a * deg, r - 0.6, base + 2.6), level });
        lamp(Math.cos(a * deg) * (r - 1.6), base + 4.6, Math.sin(a * deg) * (r - 1.6), AMBER, 4.5);
      });
      // Pillars, teal with brass rings, where the wall leaves room for them
      for (let i = 0; i < 16; i++) {
        const a = (i + 0.5) * 22.5 * deg;
        frame.add(new THREE.CylinderGeometry(0.3, 0.3, FLOOR, small ? 10 : 18).translate(Math.cos(a) * (r - 0.25), base + FLOOR / 2, Math.sin(a) * (r - 0.25)), TEAL, TILE);
        for (const y of [0.45, 4.9]) frame.add(new THREE.TorusGeometry(0.33, 0.05, 6, small ? 10 : 18).rotateX(Math.PI / 2).translate(Math.cos(a) * (r - 0.25), base + y, Math.sin(a) * (r - 0.25)), GOLD);
        if (i % 2) continue;
        // A shell of light on every other pillar
        const [x, z] = [Math.cos(a) * (r - 0.72), Math.sin(a) * (r - 0.72)];
        glow(new THREE.SphereGeometry(0.2, 14, 10).scale(1, 0.75, 1).translate(x, base + 3.3, z), LIT.warm);
        frame.add(new THREE.TorusGeometry(0.24, 0.03, 6, 16).rotateX(Math.PI / 2).translate(x, base + 3.3, z), GOLD);
        lamp(x, base + 3.3, z, AMBER, 3.2);
      }
    });
    // Two balconies, one above the other
    for (const level of [1, 2]) {
      const y = level * FLOOR;
      frame.add(sector(edge, r, 0, TURN, 0.4, steps(90)).translate(0, y - 0.42, 0), CREAM, PLASTER);
      frame.add(new THREE.RingGeometry(edge, r, steps(110)).rotateX(-Math.PI / 2).translate(0, y, 0), level === 1 ? RUST : 0x2c4a46, CARPET);
      // The parapet swells outwards, with a line of light under its foot
      const open: [number, number][] = level === 1 ? [[191, 206], [324, 340]] : [[191, 206]];
      let from = open.at(-1)![1] - 360;
      for (const [a0, a1] of open) {
        const [b0, b1] = [from * deg, a0 * deg];
        const n = steps((a0 - from) / 3);
        frame.add(swept([[edge + 0.3, y + 1.16], [edge + 0.02, y + 1.16], [edge - 0.2, y + 0.92], [edge - 0.28, y + 0.45], [edge - 0.2, y - 0.1], [edge + 0.02, y - 0.5], [edge + 0.4, y - 0.5]].reverse() as [number, number][], b0, b1, n), level === 1 ? 0xc27a3a : 0xc9a06a, CONCRETE);
        frame.add(swept([[edge + 0.3, y], [edge + 0.3, y + 1.16]].reverse() as [number, number][], b0, b1, n), NUT, WALNUT);
        frame.add(swept([[edge - 0.06, y + 1.17], [edge - 0.06, y + 1.24], [edge + 0.36, y + 1.24], [edge + 0.36, y + 1.17]], b0, b1, n), GOLD);
        for (const b of [b0, b1]) frame.add(facing(new THREE.BoxGeometry(0.14, 1.75, 0.7).translate(0, y + 0.37, 0), b, edge + 0.03), GOLD);
        from = a1;
      }
      frame.add(new THREE.TorusGeometry(edge - 0.02, 0.05, 6, steps(130)).rotateX(Math.PI / 2).translate(0, y - 0.55, 0), GOLD);
      glow(new THREE.TorusGeometry(edge + 0.25, 0.06, 6, steps(130)).rotateX(Math.PI / 2).translate(0, y - 0.53, 0), LIT.ember);
      for (let i = 0; i < 14; i++) lamp(Math.cos((i / 14) * TURN) * (edge + 0.2), y - 0.9, Math.sin((i / 14) * TURN) * (edge + 0.2), i % 2 ? EMBER : AMBER, 5);
      // Round lamps in the underside
      for (let i = 0; i < 24; i++) glow(new THREE.CircleGeometry(0.28, 16).rotateX(Math.PI / 2).translate(Math.cos((i + 0.5) * 15 * deg) * 11.5, y - 0.43, Math.sin((i + 0.5) * 15 * deg) * 11.5), LIT.soft);
    }
    // The roof: a field of round skylights
    frame.add(new THREE.CylinderGeometry(r + 0.3, r + 0.3, 0.4, steps(80)).translate(0, high + 0.6, 0), 0x8d6b48, CONCRETE);
    frame.add(swept([[r, high - 0.4], [r, high + 0.4]], 0, TURN, steps(80)), SAND, CONCRETE);
    for (let q = -4; q <= 4; q++)
      for (let p = -4; p <= 4; p++) {
        const [x, z] = [(p + (Math.abs(q) % 2) * 0.5) * 2.85, q * 2.47];
        if (Math.hypot(x, z) > r - 1.3) continue;
        glow(new THREE.CircleGeometry(0.98, steps(28)).rotateX(Math.PI / 2).translate(x, high + 0.36, z), [0.85, 0.6, 0.32]);
        frame.add(swept([[1.0, high + 0.4], [1.0, high + 0.1], [1.22, high + 0.02], [1.24, high + 0.4]].reverse() as [number, number][], 0, TURN, steps(26)).translate(x, 0, z), CREAM, PLASTER);
      }
    for (let i = 0; i < 7; i++) lamp(i ? Math.cos((i / 6) * TURN) * 6 : 0, high - 0.8, i ? Math.sin((i / 6) * TURN) * 6 : 0, WARM, 26);
    lamp(0, 7.5, 0, WARM, 16);

    // Both flights of stairs
    const { r0, r1 } = STAIR;
    const count = 22;
    for (const base of [0, FLOOR]) {
      for (let i = 0; i < count; i++) {
        const [a0, a1] = [STAIR.from + ((STAIR.to - STAIR.from) * (i + 1)) / count, STAIR.from + ((STAIR.to - STAIR.from) * i) / count];
        const y = base + ((i + 1) / count) * FLOOR;
        frame.add(sector(r0, r1, a0, a1, 0.12, 4).translate(0, y - 0.12, 0), INK, MARBLE);
        frame.add(sector(r0, r1, a1 - 0.006, a1 + 0.004, FLOOR / count + 0.02, 2).translate(0, y - FLOOR / count - 0.02, 0), ORANGE, PLASTER);
        frame.add(sector(r0 + 0.1, r1 - 0.1, a1 - 0.012, a1, 0.03, 2).translate(0, y, 0), GOLD);
        if (i % 2 || !small) for (const d of [r0 - 0.02, r1 + 0.02]) frame.rod(0.022, 1.2, Math.cos(a1) * d, y + 0.5, Math.sin(a1) * d, "y", GOLD);
      }
      const n = steps(48);
      const line = (d: number, up: number) => Array.from({ length: n + 1 }, (_, i) => {
        const a = STAIR.from + ((STAIR.to - STAIR.from) * i) / n;
        return new V(Math.cos(a) * d, base + stairHeight(a) + up, Math.sin(a) * d);
      });
      frame.add(sheet([line(r0 - 0.05, -0.62), line(r1 + 0.05, -0.62)], true), CREAM, PLASTER);
      frame.add(sheet([line(r0 - 0.05, -0.62), line(r0 - 0.05, 0.34)]), 0xc27a3a, PLASTER);
      frame.add(sheet([line(r1 + 0.05, -0.62), line(r1 + 0.05, 0.34)], true), 0xc27a3a, PLASTER);
      frame.add(sheet([line(r0 - 0.05, -0.62), line(r0 - 0.05, 0.34)], true), RUST, PLASTER);
      frame.add(sheet([line(r1 + 0.05, -0.62), line(r1 + 0.05, 0.34)]), RUST, PLASTER);
      for (const d of [r0 - 0.03, r1 + 0.03]) {
        frame.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line(d, 1.22)), n, 0.055, 6), GOLD);
        glow(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line(d + (d < 8 ? -0.05 : 0.05), -0.6)), n, 0.03, 5), LIT.ember);
      }
      // The landings
      const y = base + FLOOR;
      frame.add(sector(r0, edge + 0.32, STAIR.to - STAIR.landing, STAIR.to, 0.42, 8).translate(0, y - 0.42, 0), INK, MARBLE);
      if (base) frame.add(sector(r0, edge + 0.32, STAIR.from, STAIR.from + STAIR.landing, 0.42, 8).translate(0, base - 0.42, 0), INK, MARBLE);
      for (const [y, a] of base ? [[base, STAIR.from + STAIR.landing], [base + FLOOR, STAIR.to - STAIR.landing]] : [[base + FLOOR, STAIR.to - STAIR.landing]]) {
        // A rail at the far end of the landing, and along its inner edge
        const [p, q] = [new V(Math.cos(a) * r0, y, Math.sin(a) * r0), new V(Math.cos(a) * (edge + 0.1), y, Math.sin(a) * (edge + 0.1))];
        const b = a > 5 ? STAIR.from : STAIR.to;
        const inner = Array.from({ length: 5 }, (_, i) => new V(Math.cos(a + ((b - a) * i) / 4) * r0, y, Math.sin(a + ((b - a) * i) / 4) * r0));
        for (const h of [1.22, 0.75, 0.35]) {
          frame.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([q, p].map((v) => v.clone().setY(y + h))), 2, h > 1 ? 0.055 : 0.02, 6), GOLD);
          frame.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(inner.map((v) => v.clone().setY(y + h))), 6, h > 1 ? 0.055 : 0.02, 6), GOLD);
        }
        for (const v of [p, q]) frame.rod(0.04, 1.25, v.x, y + 0.62, v.z, "y", GOLD);
      }
    }
    // Discs of light hang down the middle, each as wide as it likes
    const wides = [0.9, 1.7, 1.2, 2.2, 1.5, 2.6, 1.3, 1.9];
    frame.rod(0.05, high - 5.2, 0, 5.2 + (high - 5.2) / 2, 0, "y", GOLD);
    wides.forEach((d, i) => {
      const y = 5.6 + i * 1.62;
      frame.add(swept([[0, y + 0.3], [d * 0.7, y + 0.24], [d, y + 0.02], [d, y - 0.05]], 0, TURN, steps(48)), i % 3 === 1 ? TEAL : i % 3 ? ORANGE : MUSTARD, PLASTER);
      frame.add(new THREE.CylinderGeometry(d * 0.98, d * 0.7, 0.3, steps(40), 1, true).translate(0, y + 0.14, 0), i % 3 === 1 ? TEAL : i % 3 ? ORANGE : MUSTARD, PLASTER);
      frame.add(new THREE.TorusGeometry(d, 0.045, 6, steps(48)).rotateX(Math.PI / 2).translate(0, y - 0.03, 0), GOLD);
      glow(new THREE.CircleGeometry(d * 0.96, steps(40)).rotateX(Math.PI / 2).translate(0, y - 0.04, 0), LIT.soft);
      if (i % 2 === 1) lamp(0, y - 0.6, 0, WARM, 9);
    });
    // Below them a round bed of green with a bench about it
    frame.add(swept([[1.25, 0.72], [1.9, 0.72], [1.94, 0.6], [1.8, 0.5], [1.7, 0]], 0, TURN, steps(48)), NUT, WALNUT);
    frame.add(new THREE.CircleGeometry(1.3, 32).rotateX(-Math.PI / 2).translate(0, 0.66, 0), 0x241710, PLASTER);
    frame.add(new THREE.TorusGeometry(1.86, 0.035, 6, steps(50)).rotateX(Math.PI / 2).translate(0, 0.52, 0), GOLD);
    for (let i = 0; i < (small ? 16 : 34); i++) {
      const [a, d] = [i * 2.4, Math.sqrt(i / 34) * 1.05];
      const tall = 1.5 + ((i * 5) % 7) * 0.17 - d * 0.5;
      frame.add(new THREE.SphereGeometry(0.5, 6, 6).scale(0.24, tall, 0.035).translate(0, tall * 0.42, 0).rotateX(0.12 + d * 0.62).rotateY(a).translate(Math.sin(a) * d * 0.5, 0.6, Math.cos(a) * d * 0.5), i % 3 ? 0x2f5230 : 0x4d7038, PLASTER);
    }
    k.block(0, 0, 2);
    // The lift, on every floor
    for (const level of [0, 1, 2]) {
      const y = level * FLOOR;
      const put = (g: THREE.BufferGeometry) => facing(g, LIFT, r - 0.55).translate(0, y, 0);
      frame.add(put(new THREE.BoxGeometry(3.3, 4.6, 0.5).translate(0, 2.3, 0)), INK, MARBLE);
      for (const s of [-1, 1]) {
        frame.add(put(new THREE.BoxGeometry(1.12, 3.5, 0.08).translate(s * 0.58, 1.8, 0.27)), BRONZE);
        // Rays from the middle of the doors to their edges
        for (let i = -4; i <= 4; i++) frame.add(put(new THREE.BoxGeometry(1.5, 0.035, 0.05).translate(0.75, 0, 0).rotateZ(i * 0.27).scale(s * 0.7, 1, 1).translate(s * 0.06, 1.8, 0.31)), GOLD);
        frame.add(put(new THREE.BoxGeometry(0.1, 3.7, 0.14).translate(s * 1.22, 1.85, 0.27)), GOLD);
      }
      frame.add(put(new THREE.BoxGeometry(2.6, 0.12, 0.16).translate(0, 3.66, 0.27)), GOLD);
      glow(put(new THREE.RingGeometry(0.36, 0.44, 24, 1, 0, Math.PI).translate(0, 3.86, 0.29)), LIT.warm);
      frame.add(put(new THREE.BoxGeometry(0.04, 0.38, 0.03).translate(0, 0.19, 0).rotateZ(0.9 - level * 0.9).translate(0, 3.86, 0.3)), GOLD);
      const sign = plate(`Lift, floor ${level + 1}`, 0.3);
      sign.position.copy(around(LIFT, r - 0.88, y + 4.42)).setZ(Math.sin(LIFT) * (r - 0.88));
      sign.rotation.y = Math.atan2(-Math.cos(LIFT), -Math.sin(LIFT));
      k.group.add(sign);
      doors.push({ id: "lift", at: around(LIFT, r - 0.6, y + 2), level });
      lamp(Math.cos(LIFT) * (r - 1.7), y + 4.2, Math.sin(LIFT) * (r - 1.7), HONEY, 3.5);
      // Posters and plants where the walls are bare
      const bare = level === 0 ? [45, 225, 315] : level === 1 ? [45, 90, 270] : [45, 90];
      bare.forEach((a, i) => k.poster(level * 2 + i, Math.cos(a * deg) * (r - 0.12), y + 2.6, Math.sin(a * deg) * (r - 0.12), Math.atan2(-Math.cos(a * deg), -Math.sin(a * deg)), 1.15));
    }
    for (const a of [62, 118]) k.plant(Math.cos(a * deg) * 11.8, Math.sin(a * deg) * 11.8, 1.2);
    k.sofa(0, 0, 11.9, 28 * deg, 40 * deg, TEAL);

    // To the reception, and to the control room
    const hall = (z0: number, z1: number, y: number) => {
      frame.add(sheet([arch(DOORWAY.half, DOORWAY.spring, DOORWAY.rise, z0), arch(DOORWAY.half, DOORWAY.spring, DOORWAY.rise, z1)]).translate(0, y, 0), SAND, TRAVERTINE);
      for (const s of [-1, 1]) {
        frame.add(new THREE.BoxGeometry(0.1, 1, z0 - z1).translate(s * (DOORWAY.half - 0.04), y + 0.5, (z0 + z1) / 2), NUT, WALNUT);
        glow(new THREE.BoxGeometry(0.05, 0.05, z0 - z1 - 0.3).translate(s * (DOORWAY.half - 0.12), y + 1.05, (z0 + z1) / 2), LIT.ember);
      }
      frame.add(new THREE.PlaneGeometry(DOORWAY.half * 2, z0 - z1).rotateX(-Math.PI / 2).translate(0, y + 0.004, (z0 + z1) / 2), RUST, CARPET);
    };
    hall(RECEPTION.z - RECEPTION.r + 0.25 - ATRIUM.z, r - 0.5, 0);
    hall(-r + 0.5, -LONG - ATRIUM.z, TOP * FLOOR);
    lamp(0, TOP * FLOOR + 3.6, -14.8, AMBER, 5);

    // People on their rounds, on every floor
    const at: [number, number] = [0, 0];
    k.person({ kind: "clerk", at, face: 0, act: "walk", walk: { round: 5.6 } });
    k.person({ kind: "guard", at, face: 0, act: "walk", walk: { round: 11.2 } });
    k.person({ kind: "engineer", at, face: 0, act: "walk", walk: { round: 11.5 }, up: FLOOR });
    k.person({ kind: "guard", at, face: 0, act: "walk", walk: { round: 11.5 }, up: FLOOR * 2 });
    k.person({ kind: "operator", at: polar(33, 8.2), face: 2.6, act: "talk" });
    k.person({ kind: "engineer", at: polar(26, 7.6), face: -0.6, act: "talk" });
    k.person({ kind: "clerk", at: polar(60, 10.9), face: Math.atan2(-Math.cos(60 * deg), -Math.sin(60 * deg)), act: "watch", up: FLOOR });
    k.person({ kind: "guard", at: polar(284, 11.6), face: Math.atan2(-Math.cos(284 * deg), -Math.sin(284 * deg)), act: "guard", up: FLOOR * 2 });
    k.person({ kind: "guard", at: polar(256, 11.6), face: Math.atan2(-Math.cos(256 * deg), -Math.sin(256 * deg)), act: "guard", up: FLOOR * 2 });
    if (!small) {
      k.person({ kind: "clerk", at, face: 0, act: "walk", walk: { round: 11.9 }, up: FLOOR * 2 });
      k.person({ kind: "operator", at, face: 0, act: "walk", walk: { round: 11.1 }, up: FLOOR });
      k.person({ kind: "clerk", at: polar(300, 10.9), face: Math.atan2(-Math.cos(300 * deg), -Math.sin(300 * deg)), act: "watch", up: FLOOR });
      k.person({ kind: "engineer", at: polar(120, 10.9), face: Math.atan2(-Math.cos(120 * deg), -Math.sin(120 * deg)), act: "watch", up: FLOOR * 2 });
      k.person({ kind: "engineer", at: polar(222, 11.7), face: 1.2, act: "read" });
    }
    k.close();
  }
  const polar = (a: number, r: number): [number, number] => [Math.cos(a * deg) * r, Math.sin(a * deg) * r];

  /** Walls, floor and ceiling of a room beside the atrium, and the way in. */
  function shell(k: Kit, look: { wall: number; finish: Finish; floor: number; tread: Finish; roof: number; window?: boolean }) {
    const { frame, flat, glow } = k;
    const { half, deep, high } = SIDE;
    for (const s of [-1, 1]) flat(0.3, high, deep, s * (half + 0.15), high / 2, -deep / 2, look.wall, look.finish);
    if (!look.window) flat(half * 2 + 0.6, high, 0.3, 0, high / 2, -deep - 0.15, look.wall, look.finish);
    frame.add(new THREE.PlaneGeometry(half * 2, deep).rotateX(-Math.PI / 2).translate(0, 0.003, -deep / 2), look.floor, look.tread);
    flat(half * 2 + 0.6, 0.3, deep + 0.6, 0, high + 0.15, -deep / 2, look.roof, PLASTER);
    gate(k, half, high, 0.3, look.wall, look.finish, (g) => g.rotateY(Math.PI).translate(0, 0, -0.3));
    // From the atrium into the room
    frame.add(sheet([arch(DOORWAY.half, DOORWAY.spring, DOORWAY.rise, 2.6), arch(DOORWAY.half, DOORWAY.spring, DOORWAY.rise, -0.3)]), NUT, WALNUT);
    frame.add(new THREE.PlaneGeometry(DOORWAY.half * 2, 3.1).rotateX(-Math.PI / 2).translate(0, 0.004, 1.2), INK, MARBLE);
    for (const s of [-1, 1]) glow(new THREE.BoxGeometry(0.04, 0.04, 2.4).translate(s * (DOORWAY.half - 0.06), 0.12, 1.1), LIT.ember);
  }

  const builders: Record<string, (k: Kit, papers: Papers | null) => void> = {
    /** About: a lounge in wood, round an orange rug. */
    lounge(k, papers) {
      const { frame, flat, glow, lamp } = k;
      const { half, deep, high } = SIDE;
      shell(k, { wall: PANEL, finish: WALNUT, floor: 0x7d4a24, tread: PARQUET, roof: CREAM });
      // Square panels with brass between them
      for (const s of [-1, 1])
        for (let i = 0; i < 7; i++)
          for (let j = 0; j < 2; j++) {
            const z = -1.35 - i * 2.22;
            frame.box(0.12, 2.1, 2.05, s * (half - 0.05), 1.55 + j * 2.25, z, NUT, WALNUT, 0.05);
            if (!j) flat(0.1, high, 0.05, s * (half - 0.05), high / 2, z - 1.11, GOLD);
          }
      for (const x of [-1, 1]) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) frame.box(2.4, 2.1, 0.12, x * (4.7 + i * 2.6), 1.55 + j * 2.25, -deep + 0.05, NUT, WALNUT, 0.05);
      // The rug
      for (const [r, tint, y] of [[4.9, ORANGE, 0.02], [3.7, MUSTARD, 0.026], [3.2, RUST, 0.032], [1.7, ORANGE, 0.038], [1.2, CREAM, 0.044]]) frame.add(new THREE.CircleGeometry(r, steps(72)).rotateX(-Math.PI / 2).translate(0, y, -7.6), tint, r > 4 ? CARPET : PLASTER);
      k.sofa(0, -7.6, 4.5, -52 * deg, 52 * deg, ORANGE);
      k.sofa(0, -7.6, 4.5, 128 * deg, 232 * deg, CREAM);
      // Over the rug, discs within discs
      for (const [r, y] of [[3.6, 0.12], [2.7, 0.3], [1.7, 0.5]]) {
        frame.add(new THREE.CylinderGeometry(r, r, 0.18, steps(64)).translate(0, high - y, -7.6), r > 3 ? NUT : r > 2 ? ORANGE : CREAM, r > 3 ? WALNUT : PLASTER);
        glow(new THREE.TorusGeometry(r + 0.05, 0.04, 6, steps(80)).rotateX(Math.PI / 2).translate(0, high - y, -7.6), LIT.warm);
      }
      glow(new THREE.CircleGeometry(1.5, steps(48)).rotateX(Math.PI / 2).translate(0, high - 0.6, -7.6), LIT.soft);
      lamp(0, high - 1, -7.6, WARM, 24);
      for (const s of [-1, 1]) {
        for (const z of [-2, -13.6]) lamp(s * 7.6, 4.6, z, AMBER, 8);
        // Stars of brass on the walls
        for (const [y, z, n] of [[3.5, -5.2, 13], [2.6, -8.6, 9], [3.9, -10.4, 11]]) {
          const x = s * (half - 0.22);
          frame.add(new THREE.SphereGeometry(0.13, 14, 10).translate(x, y, z), GOLD);
          for (let i = 0; i < n; i++) {
            const a = (i / n) * TURN;
            const long = 0.45 + (i % 3) * 0.2;
            frame.add(new THREE.CylinderGeometry(0.01, 0.014, long, 5).translate(0, long / 2, 0).rotateX(a).translate(x, y, z), GOLD);
            glow(new THREE.SphereGeometry(0.045, 8, 6).translate(x, y + Math.cos(a) * long, z + Math.sin(a) * long), LIT.warm);
          }
        }
      }
      // Tall lamps of brass tubes
      for (const [x, z] of [[-7.7, -3], [7.7, -12.6]]) {
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * TURN;
          const tall = 2.1 + (i % 3) * 0.5;
          frame.rod(0.07, tall, x + Math.cos(a) * 0.24, tall / 2, z + Math.sin(a) * 0.24, "y", GOLD);
          glow(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 10).translate(x + Math.cos(a) * 0.24, tall + 0.05, z + Math.sin(a) * 0.24), LIT.warm);
        }
        lamp(x, 3.2, z, AMBER, 5);
        k.block(x, z, 0.5);
      }
      k.plant(-7.9, -14.6, 1.2);
      k.plant(7.7, -1.6, 1.1);
      // A table with papers still on it
      const table = new THREE.Group();
      table.position.set(-6.6, 0.98, -13);
      table.rotation.y = 0.7;
      const top = bronze.joiner();
      top.box(3.3, 0.09, 1.25, 0.15, -0.045, 0, NUT, WALNUT);
      for (const x of [-1.3, 1.6]) for (const z of [-0.45, 0.45]) top.rod(0.03, 0.9, x, -0.5, z, "y", GOLD);
      table.add(top.mesh());
      if (papers) table.add(deskLoad(bronze, papers, true));
      k.group.add(table);
      k.block(-7.2, -12.4, 0.9);
      k.block(-5.9, -13.6, 0.9);
      k.person({ kind: "clerk", at: [4.38, -7.4], face: -Math.PI / 2, act: "sit" });
      k.person({ kind: "engineer", at: [-3.95, -9.45], face: 1.13, act: "sit" });
      k.person({ kind: "operator", at: [7.4, -9.4], face: Math.PI / 2, act: "watch" });
      if (!small) k.person({ kind: "clerk", at: [-5.1, -12.3], face: 3.7, act: "read" });
    },

    /** Only a place to be: coffee, small doors with food behind them, and a view. */
    cafe(k) {
      const { frame, flat, glow, lamp } = k;
      const { half, deep, high } = SIDE;
      shell(k, { wall: TEAL, finish: TILE, floor: CREAM, tread: CHECK, roof: 0x3a2413, window: true });
      // Round lamps, close together
      for (let i = 0; i < 7; i++)
        for (let j = 0; j < 6; j++) {
          const [x, z] = [(i - 3) * 2.45, -1.9 - j * 2.45];
          glow(new THREE.CircleGeometry(0.86, steps(30)).rotateX(Math.PI / 2).translate(x, high - 0.12, z), LIT.honey);
          frame.add(new THREE.TorusGeometry(0.93, 0.07, 6, steps(32)).rotateX(Math.PI / 2).translate(x, high - 0.1, z), GOLD);
          if ((i + j) % 2 === 0) lamp(x, high - 0.7, z, HONEY, 3.6);
        }
      // The window, and the city behind it
      const [sill, top, wide] = [1.0, 4.7, 7.6];
      flat(half * 2 + 0.6, sill, 0.4, 0, sill / 2, -deep, TEAL, TILE);
      flat(half * 2 + 0.6, high - top, 0.4, 0, (high + top) / 2, -deep, NUT, WALNUT);
      for (const s of [-1, 1]) flat(half - wide + 0.3, high, 0.4, s * (half + wide + 0.3) * 0.5, high / 2, -deep, TEAL, TILE);
      flat(wide * 2, 0.1, 0.9, 0, sill + 0.04, -deep + 0.35, NUT, WALNUT);
      for (let i = 0; i <= 6; i++) flat(0.1, top - sill, 0.16, -wide + (i / 6) * wide * 2, (top + sill) / 2, -deep, GOLD);
      for (const y of [sill, top, 3.75]) flat(wide * 2, 0.08, 0.16, 0, y, -deep, GOLD);
      const city = createCity(time, small);
      city.position.set(0, 2.4, -deep - 1);
      k.group.add(city);
      lamp(0, 2.8, -deep + 0.6, HONEY, 9);
      // Two columns that open like a trumpet, each with a clock
      for (const s of [-1, 1]) {
        const [x, z] = [s * 4.9, -7.9];
        const bell: [number, number][] = [[0.52, 0], [0.42, 0.7], [0.4, 2.2], [0.48, 3.4], [0.8, 4.4], [1.35, 5.1], [2, high - 0.05]];
        frame.add(sheet([...bell].reverse().map(([r, y]) => Array.from({ length: steps(40) + 1 }, (_, i) => new V(Math.cos((i / steps(40)) * TURN) * r, y, Math.sin((i / steps(40)) * TURN) * r))), false).translate(x, 0, z), CREAM, PLASTER);
        for (const y of [0.12, 2.35, 3.25]) frame.add(new THREE.TorusGeometry(0.47, 0.05, 6, 28).rotateX(Math.PI / 2).translate(x, y, z), GOLD);
        for (const turn of [0, Math.PI]) {
          const face = (g: THREE.BufferGeometry) => g.translate(0, 2.8, 0.52).rotateY(turn).translate(x, 0, z);
          frame.add(face(new THREE.CylinderGeometry(0.46, 0.46, 0.1, 32).rotateX(Math.PI / 2)), ORANGE, PLASTER);
          glow(face(new THREE.CircleGeometry(0.38, 28).translate(0, 0, 0.06)), LIT.soft);
          for (const [a, long] of [[0.6, 0.3], [-1.1, 0.2]]) frame.add(face(new THREE.BoxGeometry(0.03, long, 0.02).translate(0, long / 2, 0.08).rotateZ(a)), INK, PLASTER);
        }
        k.block(x, z, 0.6);
      }
      // A wall of small doors: behind each a lit shelf with something on a plate
      for (let i = 0; i < 9; i++)
        for (let j = 0; j < 4; j++) {
          const [z, y] = [-2.6 - i * 1.32, 1.15 + j * 0.92];
          const x = -half + 0.3;
          glow(new THREE.PlaneGeometry(1.1, 0.72).rotateY(Math.PI / 2).translate(x + 0.02, y, z), LIT.dim);
          flat(0.4, 0.09, 1.34, x + 0.1, y - 0.42, z, GOLD);
          flat(0.4, 0.92, 0.1, x + 0.1, y, z - 0.61, GOLD);
          const dish = (i * 5 + j * 3) % 4;
          if ((i * 3 + j * 5) % 7 === 0) continue;
          frame.add(new THREE.CylinderGeometry(0.3, 0.2, 0.05, 16).translate(x + 0.26, y - 0.33, z), CREAM, PLASTER);
          frame.add((dish === 0 ? new THREE.CylinderGeometry(0.2, 0.22, 0.16, 14) : dish === 1 ? new THREE.SphereGeometry(0.17, 12, 8) : dish === 2 ? new THREE.ConeGeometry(0.2, 0.3, 14) : new THREE.CylinderGeometry(0.09, 0.07, 0.3, 12)).translate(x + 0.26, y - 0.2, z), [0xa8521e, 0x8c2f1a, 0xd9b36a, 0x3b6b3a][dish], PLASTER);
        }
      flat(0.5, 0.66, 12.2, -half + 0.35, 0.34, -7.9, ORANGE, PLASTER);
      lamp(-half + 1.4, 2.6, -5, HONEY, 4);
      lamp(-half + 1.4, 2.6, -11, HONEY, 4);
      // The counter on the other side
      frame.box(1.1, 1.3, 8.4, half - 1.9, 0.66, -8, ORANGE, PLASTER, 0.12);
      frame.box(1.4, 0.1, 8.7, half - 1.95, 1.36, -8, INK, MARBLE, 0.04);
      for (const y of [0.3, 0.7, 1.1]) flat(0.04, 0.05, 8.4, half - 2.47, y, -8, GOLD);
      for (let z = -4.6; z > -12; z -= 1.65) {
        stool(k, half - 3.2, z, z < -6 && z > -9 ? MUSTARD : ORANGE);
        k.block(half - 3.2, z, 0.25);
      }
      for (let i = 0; i < 9; i++) k.block(half - 1.6, -4 - i, 0.8);
      // Two urns, cups and a glass bell on it
      for (const z of [-5.4, -10.2]) {
        frame.add(new THREE.CylinderGeometry(0.26, 0.3, 0.85, 24).translate(half - 1.75, 1.85, z), GOLD);
        frame.add(new THREE.SphereGeometry(0.26, 20, 10).scale(1, 0.6, 1).translate(half - 1.75, 2.28, z), GOLD);
        for (let c = 0; c < 4; c++) frame.add(new THREE.CylinderGeometry(0.08, 0.06, 0.13, 12).translate(half - 2.2 + (c % 2) * 0.2, 1.48, z - 0.7 + c * 0.13), CREAM, PLASTER);
      }
      for (const y of [2.6, 3.5]) flat(0.45, 0.07, 8, half - 0.25, y, -8, NUT, WALNUT);
      for (let i = 0; i < 22; i++) frame.add(new THREE.CylinderGeometry(0.09 + (i % 3) * 0.02, 0.1, 0.3 + (i % 4) * 0.08, 10).translate(half - 0.28, (i % 2 ? 2.64 : 3.54) + 0.15 + (i % 4) * 0.04, -4.4 - i * 0.33), [ORANGE, MUSTARD, CREAM, TEAL, RUST][i % 5], i % 2 ? PLASTER : TILE);
      const name = plate("Coffee for testers", 0.55);
      name.position.set(half - 0.02, 4.55, -8);
      name.rotation.y = -Math.PI / 2;
      k.group.add(name);
      // Tables
      for (const [x, z, n] of [[-3.2, -4.4, 3], [2.4, -5, 2], [-2.9, -11.6, 3], [2.2, -12.4, 3]]) {
        frame.add(new THREE.CylinderGeometry(0.98, 0.98, 0.07, steps(36)).translate(x, 1.12, z), CREAM, PLASTER);
        frame.add(new THREE.TorusGeometry(0.98, 0.045, 6, steps(36)).rotateX(Math.PI / 2).translate(x, 1.12, z), GOLD);
        frame.rod(0.06, 1.1, x, 0.55, z, "y", GOLD);
        frame.add(new THREE.CylinderGeometry(0.2, 0.5, 0.07, 24).translate(x, 0.04, z), GOLD);
        glow(new THREE.SphereGeometry(0.09, 12, 8).translate(x, 1.36, z), LIT.warm);
        frame.add(new THREE.CylinderGeometry(0.06, 0.09, 0.12, 12).translate(x, 1.21, z), GOLD);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TURN + x;
          frame.add(new THREE.CylinderGeometry(0.24, 0.17, 0.03, 18).translate(x + Math.cos(a) * 0.62, 1.17, z + Math.sin(a) * 0.62), 0xe0cfa8, PLASTER);
          frame.add(new THREE.SphereGeometry(0.11, 10, 6).scale(1, 0.6, 1).translate(x + Math.cos(a) * 0.62, 1.2, z + Math.sin(a) * 0.62), i % 2 ? 0x9c4a1c : 0xc79a4a, PLASTER);
          const [sx, sz] = [x + Math.cos(a) * 1.6, z + Math.sin(a) * 1.6];
          if (i === 2 || (small && i)) stool(k, sx, sz, ORANGE);
          else k.person({ kind: (["clerk", "engineer", "operator", "guard"] as const)[(i + Math.abs(Math.round(z))) % 4], at: [sx, sz], face: Math.atan2(-Math.cos(a), -Math.sin(a)), act: "eat" });
        }
        k.block(x, z, 1.1);
      }
      k.person({ kind: "clerk", at: [-half + 1.7, -8.6], face: -Math.PI / 2, act: "file" });
      k.person({ kind: "engineer", at: [0.4, -deep + 1.5], face: Math.PI, act: "watch" });
      if (!small) k.person({ kind: "operator", at: [half - 0.95, -7.2], face: -Math.PI / 2, act: "plug", reach: 1.25 });
    },

    /** Experience: an office of round cells under a coffered ceiling. */
    office(k) {
      const { frame, flat, glow, lamp } = k;
      const { half, deep, high } = SIDE;
      shell(k, { wall: 0x74220f, finish: PLASTER, floor: 0x8a2c14, tread: CARPET, roof: 0x2a160b });
      // Beams across each other, with light in every other field
      for (let i = 0; i <= 8; i++) flat(0.22, 0.5, deep, -half + (i / 8) * half * 2, high - 0.25, -deep / 2, NUT, WALNUT);
      for (let i = 0; i <= 7; i++) flat(half * 2, 0.5, 0.22, 0, high - 0.25, (-i / 7) * deep, NUT, WALNUT);
      for (let i = 0; i < 8; i++)
        for (let j = 0; j < 7; j++) {
          if ((i + j) % 2) continue;
          const [x, z] = [-half + ((i + 0.5) / 8) * half * 2, (-(j + 0.5) / 7) * deep];
          glow(new THREE.PlaneGeometry(1.7, 1.7).rotateX(Math.PI / 2).translate(x, high - 0.06, z), LIT.soft);
          lamp(x, high - 0.9, z, AMBER, 3.1);
        }
      // The lower part of the walls in walnut, with a brass line
      for (const s of [-1, 1]) {
        flat(0.1, 1.5, deep, s * (half - 0.04), 0.75, -deep / 2, NUT, WALNUT);
        flat(0.16, 0.06, deep, s * (half - 0.05), 1.53, -deep / 2, GOLD);
      }
      // The cells: a curved screen round a curved desk
      for (const s of [-1, 1])
        for (let n = 0; n < 3; n++) {
          const [x, z] = [s * 5.3, -3.1 - n * 4.4];
          const mid = s > 0 ? 0 : Math.PI;
          const [a0, a1] = [mid - 118 * deg, mid + 118 * deg];
          const tint = [ORANGE, MUSTARD, TEAL][(n + (s > 0 ? 0 : 1)) % 3];
          const put = (g: THREE.BufferGeometry) => g.translate(x, 0, z);
          frame.add(put(sector(1.86, 2.0, a0, a1, 1.75, steps(36))), tint, PLASTER);
          frame.add(put(sector(1.82, 2.04, a0, a1, 0.07, steps(36)).translate(0, 1.75, 0)), GOLD);
          frame.add(put(sector(1.05, 1.86, a0 + 0.35, a1 - 0.35, 0.08, steps(30)).translate(0, 1.02, 0)), NUT, WALNUT);
          // The tube sits where the one who works there looks.
          const out = (g: THREE.BufferGeometry, a: number, r: number) => put(facing(g, a, r));
          frame.add(out(new THREE.BoxGeometry(0.95, 0.75, 0.6).translate(0, 1.5, -0.12), mid, 1.5), CREAM, PLASTER);
          frame.add(out(new THREE.BoxGeometry(0.7, 0.06, 0.34).rotateX(0.12).translate(0, 1.13, 0.0), mid, 1.12), 0x3a2a1c, PLASTER);
          const screen = panel(0.7, 0.52, true);
          screen.position.set(x + Math.cos(mid) * 1.31, 1.52, z);
          screen.rotation.y = mid ? Math.PI / 2 : -Math.PI / 2;
          k.group.add(screen);
          // Papers in trays, and a lamp like a mushroom
          for (let i = 0; i < 4; i++) frame.add(out(new THREE.BoxGeometry(0.42, 0.03, 0.55).translate(0, 1.13 + i * 0.035, 0), mid + 0.95, 1.45), i % 2 ? 0xd8c39a : 0xb98a4e, PLASTER);
          frame.add(out(new THREE.CylinderGeometry(0.03, 0.12, 0.34, 12).translate(0, 1.26, 0), mid - 0.95, 1.45), GOLD);
          glow(out(new THREE.SphereGeometry(0.22, 18, 8, 0, TURN, 0, Math.PI / 2).translate(0, 1.42, 0), mid - 0.95, 1.45), LIT.warm);
          lamp(x + Math.cos(mid - 0.95) * 1.2, 1.7, z + Math.sin(mid - 0.95) * 1.2, AMBER, 1.1);
          for (let i = -3; i <= 3; i++) k.block(x + Math.cos(mid + i * 0.6) * 1.75, z + Math.sin(mid + i * 0.6) * 1.75, 0.5);
          k.person({ kind: n % 2 ? "operator" : "clerk", at: [x + Math.cos(mid) * 0.42, z], face: s * (Math.PI / 2), act: "type" });
        }
      // Round screens on both sides of the display
      for (const s of [-1, 1]) {
        const wall = tubes(4.6, 3.45, 4, 3);
        wall.position.set(s * 5.95, 3.35, -deep + 0.1);
        k.group.add(wall);
        flat(4.9, 0.12, 0.3, s * 5.95, 1.58, -deep + 0.12, GOLD);
        flat(4.9, 0.12, 0.3, s * 5.95, 5.12, -deep + 0.12, GOLD);
        for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) frame.add(new THREE.TorusGeometry(0.52, 0.06, 8, steps(32)).translate(s * 5.95 + (i - 1.5) * 1.15, 3.35 + (j - 1) * 1.15, -deep + 0.14), GOLD);
        lamp(s * 5.9, 3.2, -deep + 1.4, EMBER, 2.4);
      }
      k.person({ kind: "guard", at: [6.4, -deep + 2], face: Math.PI + 0.1, act: "watch" });
      k.person({ kind: "engineer", at: [-1.9, -5.6], face: 1.2, act: "read" });
      if (!small) {
        k.person({ kind: "clerk", at: [-6.6, -deep + 1.9], face: Math.PI - 0.2, act: "watch" });
        k.person({ kind: "operator", at: [2.4, -10], face: -2.6, act: "read" });
      }
    },

    /** Education: the archive, rows of cabinets under strips of light. */
    archive(k) {
      const { frame, flat, glow, lamp } = k;
      const { half, deep } = SIDE;
      shell(k, { wall: 0x9b8562, finish: CONCRETE, floor: 0x33584f, tread: CHECK, roof: 0x8f7a5a });
      // The ceiling bends down to the walls.
      const bend = Array.from({ length: 21 }, (_, i) => (i / 20) * Math.PI).map((a) => [Math.cos(a) * half, 3.9 + Math.sin(a) * 1.65] as const);
      frame.add(sheet([0, -deep].map((z) => bend.map(([x, y]) => new V(x, y, z)))), 0xa8916c, CONCRETE);
      for (let i = 0; i < 6; i++) {
        const z = -1.4 - i * 2.65;
        frame.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bend.map(([x, y]) => new V(x * 0.985, y - 0.06, z - 1.3))), steps(30), 0.09, 6), 0x7d6646, CONCRETE);
        for (const s of [-1, 1]) {
          // Strips of light, slanted like the ribs of a leaf
          const strip = (g: THREE.BufferGeometry) => g.rotateZ(-s * 0.2).rotateY(s * 0.32).translate(s * 2.4, 5.12, z);
          glow(strip(new THREE.BoxGeometry(3.4, 0.07, 0.17)), LIT.warm);
          frame.add(strip(new THREE.BoxGeometry(3.55, 0.1, 0.32).translate(0, 0.07, 0)), CREAM, PLASTER);
          lamp(s * 2.4, 4.6, z, WARM, 5);
        }
      }
      // Pipes
      for (const s of [-1, 1]) for (const [i, y] of [3.75, 4.15, 4.5].entries()) frame.rod(0.12 - i * 0.02, deep, s * (half - 0.35 - i * 0.12), y, -deep / 2, "z", i === 1 ? GOLD : BRONZE, i === 1 ? METAL : WORN);
      const cabinet = (x: number, z: number, face: 1 | -1, n: number) => {
        const tint = n % 7 === 3 ? ORANGE : n % 5 === 1 ? 0x2b6a62 : TEAL;
        flat(0.95, 2.9, 1.0, x, 1.45, z, tint, PLASTER);
        const front = x + face * 0.49;
        for (let d = 0; d < 5; d++) {
          const y = 0.36 + d * 0.55;
          const out = (n * 7 + d * 3) % 41 === 0 ? 0.5 : 0;
          flat(0.04 + out, 0.48, 0.9, front + (face * out) / 2, y, z, tint, PLASTER);
          flat(0.02, 0.13, 0.32, front + face * (0.03 + out), y + 0.09, z, CREAM, PLASTER);
          if (!small) flat(0.05, 0.04, 0.24, front + face * (0.05 + out), y - 0.08, z, GOLD);
        }
      };
      let n = 0;
      for (const s of [-1, 1]) {
        for (let i = 0; i < 9; i++) {
          cabinet(s * 4.35, -2.6 - i * 1.04, -s as 1 | -1, n++);
          cabinet(s * 5.3, -2.6 - i * 1.04, s as 1 | -1, n++);
        }
        for (let i = 0; i < 13; i++) cabinet(s * (half - 0.5), -1.6 - i * 1.04, -s as 1 | -1, n++);
        // Boxes of files on top
        for (let i = 0; i < 12; i++) frame.add(new THREE.BoxGeometry(0.75, 0.42 + (i % 3) * 0.1, 0.55).rotateY(((i * 5) % 7) * 0.05 - 0.15).translate(s * (4.35 + (i % 2) * 0.95), 3.13 + (i % 3) * 0.05, -2.7 - i * 0.74), [0xb98a4e, 0x9a6c3a, 0xc7a570][i % 3], PLASTER);
        for (let i = 0; i < 10; i++) k.block(s * 4.85, -2.4 - i, 0.95);
        for (let i = 0; i < 14; i++) k.block(s * (half - 0.35), -1.4 - i, 0.7);
      }
      // A ladder on a rail
      for (const z of [-7.1, -7.7]) frame.add(new THREE.CylinderGeometry(0.035, 0.035, 3.7, 8).rotateZ(0.2).translate(3.4, 1.75, z), GOLD);
      for (let i = 0; i < 8; i++) frame.rod(0.025, 0.6, 3.75 - i * 0.087, 0.3 + i * 0.42, -7.4, "z", NUT, WALNUT);
      flat(0.06, 0.06, 9.4, 3.8, 2.96, -6.8, GOLD);
      // A trolley that waits to be put away
      frame.box(0.8, 0.08, 1.5, -2.6, 0.42, -11.6, GOLD);
      frame.box(0.8, 0.08, 1.5, -2.6, 1.15, -11.6, GOLD);
      for (const x of [-0.36, 0.36]) for (const z of [-0.7, 0.7]) frame.rod(0.025, 1.2, -2.6 + x, 0.66, -11.6 + z, "y", GOLD);
      for (let i = 0; i < 9; i++) flat(0.5, 0.38, 0.09, -2.6, 1.4, -12.15 + i * 0.13, [ORANGE, 0xb98a4e, TEAL][i % 3], PLASTER);
      k.block(-2.6, -11.6, 0.8);
      k.person({ kind: "clerk", at: [-3.1, -5], face: -Math.PI / 2, act: "file" });
      k.person({ kind: "operator", at: [3.15, -10.4], face: Math.PI / 2, act: "file" });
      k.person({ kind: "engineer", at: [2.4, -3.2], face: -2.2, act: "read" });
      if (!small) {
        k.person({ kind: "clerk", at: [6.6, -8], face: Math.PI / 2, act: "file" });
        k.person({ kind: "clerk", at: [-6.6, -6], face: Math.PI, act: "read" });
      }
    },

    /** Skills: the engine room, teal, with light that turns in a well and in the ceiling. */
    engine(k) {
      const { frame, flat, glow, lamp } = k;
      const { half, deep, high } = SIDE;
      shell(k, { wall: TEAL, finish: PLASTER, floor: 0x3a4a45, tread: TILE, roof: 0x0f2a28 });
      for (const s of [-1, 1]) {
        for (let i = 0; i < 9; i++) flat(0.16, 0.16, deep, s * (half - 0.06), 2.35 + i * 0.37, -deep / 2, i % 4 === 3 ? GOLD : 0x276a62, i % 4 === 3 ? METAL : PLASTER);
        for (let z = -1.6; z > -deep; z -= 3.2) {
          frame.rod(0.26, high, s * (half - 0.28), high / 2, z, "y", BRONZE, WORN);
          for (const y of [2.1, 4.6]) frame.add(new THREE.TorusGeometry(0.3, 0.06, 6, 18).rotateX(Math.PI / 2).translate(s * (half - 0.28), y, z), GOLD);
        }
        // Consoles, one long slope of keys and lamps
        const slope = new THREE.Shape([[0, 0], [1.05, 0], [1.2, 0.85], [1.12, 1.0], [0.42, 1.45], [0, 1.45]].map(([x, y]) => new THREE.Vector2(x, y)));
        frame.add(new THREE.ExtrudeGeometry(slope, { depth: 10.6, bevelEnabled: false }).translate(0, 0, -5.3).rotateY(s > 0 ? Math.PI : 0).translate(s * (half - 0.6), 0, -7.6), ORANGE, PLASTER);
        const keys = panel(10.4, 0.76, false);
        keys.position.set(s * (half - 1.4), 1.25, -7.6);
        keys.rotation.set(0, -s * (Math.PI / 2), 0);
        keys.rotateX(-1.0);
        k.group.add(keys);
        const wall = tubes(8.4, 1.55, 6, 1);
        wall.position.set(s * (half - 0.16), 3.1, -7.6);
        wall.rotation.y = -s * (Math.PI / 2);
        k.group.add(wall);
        for (let i = 0; i < 6; i++) frame.add(new THREE.TorusGeometry(0.63, 0.07, 8, steps(32)).rotateY(Math.PI / 2).translate(s * (half - 0.2), 3.1, -7.6 + (i - 2.5) * 1.4), GOLD);
        for (let i = 0; i < 12; i++) k.block(s * (half - 1), -2.2 - i, 0.95);
        k.person({ kind: "operator", at: [s * (half - 2.65), -5.4], face: s * (Math.PI / 2), act: "type" });
        k.person({ kind: s > 0 ? "engineer" : "clerk", at: [s * (half - 2.65), -9.6], face: s * (Math.PI / 2), act: "type" });
        lamp(s * (half - 2), 3, -5, SEA, 4);
        lamp(s * (half - 2), 3, -10.4, SEA, 4);
        // Tanks beside the display, with a window each
        for (const [x, r] of [[4.4, 0.9], [6.7, 1.05]]) {
          frame.add(new THREE.CylinderGeometry(r, r, 4.4, steps(36)).translate(s * x, 2.2, -deep + 1.15), x < 5 ? BRONZE : 0x276a62, x < 5 ? WORN : PLASTER);
          frame.add(new THREE.SphereGeometry(r, steps(32), 10, 0, TURN, 0, Math.PI / 2).scale(1, 0.5, 1).translate(s * x, 4.4, -deep + 1.15), GOLD);
          for (const y of [0.4, 1.6, 3.1, 4.1]) frame.add(new THREE.TorusGeometry(r + 0.02, 0.06, 6, steps(36)).rotateX(Math.PI / 2).translate(s * x, y, -deep + 1.15), GOLD);
          frame.add(new THREE.TorusGeometry(0.36, 0.08, 8, 26).translate(s * x, 2.35, -deep + 1.15 + r), GOLD);
          glow(new THREE.CircleGeometry(0.33, 22).translate(s * x, 2.35, -deep + 1.17 + r), LIT.sea);
          k.block(s * x, -deep + 1.15, r);
        }
      }
      // The well, and the same light over it
      const z = -7.6;
      frame.add(swept([[2.05, 0.85], [2.35, 0.85], [2.5, 0.7], [2.62, 0]], 0, TURN, steps(56)).translate(0, 0, z), BRONZE, WORN);
      frame.add(swept([[2.05, 0.2], [2.05, 0.85]], 0, TURN, steps(56)).translate(0, 0, z), 0x276a62, TILE);
      const pool = swirl(2.05, 0.62);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(0, 0.45, z);
      const sky = swirl(4.6, 0.5);
      sky.rotation.x = Math.PI / 2;
      sky.position.set(0, high - 0.05, z);
      k.group.add(pool, sky);
      for (const [r, y] of [[4.65, high - 0.08], [4.95, high - 0.02]]) frame.add(new THREE.TorusGeometry(r, 0.1, 8, steps(90)).rotateX(Math.PI / 2).translate(0, y, z), GOLD);
      for (const [y, t] of [[1.3, 0.05], [1.02, 0.025]]) frame.add(new THREE.TorusGeometry(2.55, t, 6, steps(64)).rotateX(Math.PI / 2).translate(0, y, z), GOLD);
      for (let i = 0; i < 12; i++) frame.rod(0.03, 1.3, Math.cos((i / 12) * TURN) * 2.55, 0.65, z + Math.sin((i / 12) * TURN) * 2.55, "y", GOLD);
      lamp(0, 1.2, z, HONEY, 9);
      lamp(0, high - 0.8, z, WARM, 15);
      for (let i = 0; i < 6; i++) lamp(Math.cos((i / 6) * TURN) * 4, high - 0.8, z + Math.sin((i / 6) * TURN) * 4, i % 2 ? SEA : AMBER, 5);
      for (const x of [-7, 7]) for (const q of [-1.6, -14]) lamp(x, 4.6, q, AMBER, 4);
      k.block(0, z, 2.55);
      k.person({ kind: "engineer", at: [2.55, z + 2.35], face: -2.35, act: "watch" });
      k.person({ kind: "guard", at: [0, z], face: 0, act: "walk", walk: { round: 4.35 } });
      if (!small) k.person({ kind: "clerk", at: [-3.2, z - 1.3], face: 1.2, act: "read" });
    },

    /** Certificates: a gallery in black marble and gold. */
    gallery(k) {
      const { frame, flat, glow, lamp } = k;
      const { half, deep, high } = SIDE;
      shell(k, { wall: INK, finish: MARBLE, floor: 0x1b1613, tread: MARBLE, roof: 0x1c130c });
      // Tall doors with a fan of gold on each
      for (const s of [-1, 1]) {
        for (const z of [-3.4, -8, -12.6]) {
          const put = (g: THREE.BufferGeometry) => g.rotateY(-s * (Math.PI / 2)).translate(s * (half - 0.08), 0, z);
          for (const t of [-1, 1]) {
            frame.add(put(new THREE.BoxGeometry(1.3, 4.1, 0.1).translate(t * 0.67, 2.06, 0)), 0x6a4420, WORN);
            for (let i = 0; i <= 7; i++) {
              const a = (i / 7) * (Math.PI / 2);
              const long = Math.min(1.25 / Math.max(0.05, Math.cos(a)), 2.9 / Math.max(0.05, Math.sin(a)));
              frame.add(put(new THREE.BoxGeometry(long, 0.035, 0.05).translate(long / 2, 0, 0).rotateZ(a).scale(t, 1, 1).translate(t * 0.04, 1.1, 0.07)), GOLD);
            }
            for (let i = 1; i < 4; i++) frame.add(put(new THREE.BoxGeometry(1.2, 0.035, 0.05).translate(t * 0.66, 1.1 - i * 0.27, 0.07)), GOLD);
            frame.add(put(new THREE.BoxGeometry(0.1, 4.35, 0.2).translate(t * 1.42, 2.17, 0.02)), GOLD);
          }
          frame.add(put(new THREE.BoxGeometry(3.05, 0.14, 0.24).translate(0, 4.3, 0.02)), GOLD);
          glow(put(new THREE.BoxGeometry(2.6, 0.05, 0.06).translate(0, 4.42, 0.05)), LIT.warm);
          lamp(s * (half - 0.9), 4.7, z, HONEY, 5.5);
        }
        for (const z of [-1, -5.7, -10.3, -15]) {
          flat(0.24, high, 0.5, s * (half - 0.1), high / 2, z, 0x2a211b, MARBLE);
          for (const d of [-0.28, 0.28]) flat(0.28, high, 0.04, s * (half - 0.1), high / 2, z + d, GOLD);
        }
        // Lines of brass in the floor
        for (const x of [2.1, 2.3, 6.4]) flat(0.05, 0.012, deep, s * x, 0.004, -deep / 2, GOLD);
        // Benches in orange velvet
        for (const z of [-5.7, -10.3]) {
          frame.add(cushion(1.05, 0.34, 2.6).translate(s * 5.2, 0.62, z), ORANGE, PLASTER);
          frame.box(1, 0.1, 2.5, s * 5.2, 0.42, z, GOLD);
          for (const q of [-1, 1]) frame.box(0.8, 0.36, 0.08, s * 5.2, 0.2, z + q, GOLD);
          for (const q of [-0.8, 0, 0.8]) k.block(s * 5.2, z + q, 0.55);
        }
      }
      for (let z = -2; z > -deep; z -= 2) flat(half * 2, 0.012, 0.04, 0, 0.004, z, GOLD);
      // The chandelier: tubes of gold in three rings, the longest in the middle
      for (const [r, many, long, up] of [[3.1, 34, 0.9, 0], [2.1, 24, 1.35, 0], [1.1, 14, 1.8, 0]]) {
        frame.add(new THREE.TorusGeometry(r, 0.06, 6, steps(64)).rotateX(Math.PI / 2).translate(0, high - 0.12 - up, -7.6), GOLD);
        for (let i = 0; i < (small ? many / 2 : many); i++) {
          const a = (i / (small ? many / 2 : many)) * TURN;
          const down = long * (0.8 + ((i * 5) % 7) * 0.05);
          const [x, z] = [Math.cos(a) * r, -7.6 + Math.sin(a) * r];
          frame.add(new THREE.CylinderGeometry(0.07, 0.07, down, small ? 7 : 12).translate(x, high - 0.1 - down / 2, z), GOLD);
          glow(new THREE.CylinderGeometry(0.055, 0.055, 0.12, 8).translate(x, high - 0.14 - down, z), LIT.warm);
        }
      }
      lamp(0, high - 1.9, -7.6, WARM, 20);
      for (let i = 0; i < 4; i++) lamp(Math.cos(i * 1.57) * 3, high - 1.4, -7.6 + Math.sin(i * 1.57) * 3, HONEY, 6);
      for (const x of [-5.5, 5.5]) for (const z of [-2, -14]) lamp(x, 4.6, z, WARM, 7);
      for (const x of [-4.6, 4.6]) {
        const tall = new THREE.CylinderGeometry(0.4, 0.5, 1.2, steps(28));
        frame.add(tall.translate(x, 0.6, -deep + 1.3), 0x2a211b, MARBLE);
        frame.add(new THREE.TorusGeometry(0.42, 0.04, 6, 26).rotateX(Math.PI / 2).translate(x, 1.18, -deep + 1.3), GOLD);
        glow(new THREE.SphereGeometry(0.42, 24, 16).translate(x, 1.66, -deep + 1.3), LIT.soft);
        lamp(x, 2.2, -deep + 1.9, WARM, 4);
        k.block(x, -deep + 1.3, 0.5);
      }
      k.person({ kind: "guard", at: [3.2, -1.3], face: Math.PI, act: "guard" });
      k.person({ kind: "guard", at: [-3.2, -1.3], face: Math.PI, act: "guard" });
      k.person({ kind: "clerk", at: [-6.6, -8.4], face: -Math.PI / 2, act: "watch" });
      k.person({ kind: "engineer", at: [4.9, -9.8], face: -Math.PI / 2, act: "sit" });
      if (!small) k.person({ kind: "operator", at: [3.6, -12.4], face: 2.6, act: "read" });
    },
  };
  function stool(k: Kit, x: number, z: number, tint: number) {
    k.frame.add(new THREE.CylinderGeometry(0.31, 0.29, 0.1, 20).translate(x, 0.84, z), tint, PLASTER);
    k.frame.add(new THREE.TorusGeometry(0.31, 0.025, 5, 20).rotateX(Math.PI / 2).translate(x, 0.8, z), GOLD);
    k.frame.rod(0.035, 0.8, x, 0.4, z, "y", GOLD);
    k.frame.add(new THREE.CylinderGeometry(0.12, 0.27, 0.05, 18).translate(x, 0.03, z), GOLD);
  }

  return {
    doors,
    crew,
    blocks,
    build(pages: string[], counts: Record<string, number>, papers: Papers | null) {
      for (const list of [lamps, blocks, crew, doors]) list.length = 0;
      rooms = [];
      reception();
      atrium();
      const shown: Display[] = [];
      for (const side of SIDES) {
        const k = kit(side.id, side.level, (x, y, z) => fromRoom(side, x, y, z), -side.side * (Math.PI / 2));
        builders[side.id](k, papers);
        // Awards hang in the gallery too, on the left, as soon as there is one.
        const here = pages.filter((p) => p === side.page || (p === "awards" && side.id === "gallery"));
        for (const id of here) {
          const { place, marks } = displays.display(id, counts[id] ?? 0);
          if (id === "awards") {
            place.position.set(-SIDE.half + 0.3, 0, -8);
            place.rotation.y = Math.PI / 2;
          } else place.position.set(0, 0, -SIDE.deep + 0.02);
          k.group.add(place);
          k.lamp(0, 4.9, -SIDE.deep + 3.2, WARM, 9);
          shown.push({ id, place, marks, room: side });
        }
        k.close();
      }
      bronze.shine(lamps, {
        reception: [0.1, 0.055, 0.028],
        atrium: [0.11, 0.072, 0.042],
        lounge: [0.1, 0.062, 0.034],
        cafe: [0.12, 0.09, 0.045],
        office: [0.09, 0.045, 0.024],
        archive: [0.1, 0.085, 0.06],
        engine: [0.045, 0.085, 0.08],
        gallery: [0.07, 0.05, 0.03],
        control: [0, 0, 0],
      });
      return { rooms, shown };
    },
    dispose: () => lampPaint.dispose(),
  };
}
