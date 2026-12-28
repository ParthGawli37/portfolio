import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Visitors } from "../lib/visitors";
import { METAL, PLASTER, TRAVERTINE, WALNUT, WORN, createBronze } from "./bronze";
import { BRONZE, CREAM, GOLD, NUT, ORANGE, PANEL, STONE, TEAL, createDisplays } from "./displays";
import { disposeAll } from "./dispose";
import { createFacility, type Built } from "./facility";
import { createMonitors, type Reading } from "./monitors";
import { NOISE, NOISE_UNIFORMS } from "./noise";
import { createPeople, type Person } from "./people";
import { ATRIUM, EYE, FLOOR, LIFT, LONG, PAGE_OF, RECEPTION, SIDES, TOP, around, createWays, fromRoom, type RoomId } from "./plan";
import { deskLoad, type Papers } from "./props";
import { createStations, type Station } from "./stations";
import { createTally } from "./tally";
import { DOOR, createVault } from "./vault";

const { clamp } = THREE.MathUtils;
const V = THREE.Vector3;

/** How many lights each place carries: one for each school, group of skills, certificate and award. */
export type Counts = Record<string, number>;

/** Where a visitor stands, what they look at, and the lights with a name that they see there. */
export interface Stop {
  id: string;
  eye: THREE.Vector3;
  look: THREE.Vector3;
  marks: THREE.Vector3[];
  /** The room it is in. Only the door is in none. */
  room: RoomId | null;
  /** Where the one lamp that throws shadows hangs while someone stands here, and what it shines on. */
  lamp: { at: THREE.Vector3; to: THREE.Vector3; power: number; wide: number };
}

/** The way into the control room: walls that stand straight up to here, then bend over into a flat ceiling. */
const HALF = 4;
const SPRING = 4.6;
const RISE = 1.15;
/** The control room is on the top floor. */
const UP = TOP * FLOOR;
const ROOM = { deep: 22, half: 14, high: 12 };
const WINDOW = { r: 5.9, y: 6 };
/** The stops that are inside the control room. */
export const CONTROL = ["control", "linkedin", "contact"];
/** The gallery along both sides of the control room. */
const GALLERY = { up: 4.5, deep: 2.5 };

/** Half the outline of the way into the control room: straight walls that bend over into a flat ceiling. */
const cove = (half: number, high: number, z: number) => {
  const row = [new V(half, 0, z), new V(half, SPRING * 0.5, z), new V(half, high - RISE, z)];
  for (let i = 1; i <= 10; i++) {
    const a = (i / 10) * (Math.PI / 2);
    row.push(new V(half - RISE + Math.cos(a) * RISE, high - RISE + Math.sin(a) * RISE, z));
  }
  return [...row, ...row.map((p) => new V(-p.x, p.y, z)).reverse()];
};

/**
 * Everything indoors: a vault door, the facility behind it (see plan.ts), and on its top floor
 * the control room, whose round window looks out on the tree. It is built along -z, from the door at 0.
 */
export function createHall(renderer: THREE.WebGLRenderer, small: boolean, lite = false) {
  const group = new THREE.Group();
  const bronze = createBronze(renderer, small, lite);
  const { joiner } = bronze;
  const time = { value: 0 };
  const room = bronze.shared.room;
  const home = bronze.shared.home;
  let stops: Stop[] = [];
  let vault: ReturnType<typeof createVault> | null = null;
  let mirrors: { mesh: Reflector; rooms: RoomId[] }[] = [];
  let monitors: ReturnType<typeof createMonitors> | null = null;
  let readings: Reading[] = [];
  let papers: Papers | null = null;
  let visitors: Visitors | null = null;
  let tally: ReturnType<typeof createTally> | null = null;
  let rooms: Built[] = [];
  const ways = createWays();
  ways.addRoom(ROOM.half - GALLERY.deep - 1.1, -LONG - ROOM.deep + 1.6, -LONG - 0.7);
  const spot = new THREE.Vector3();
  let open = 0;
  let plain = false;
  const people = createPeople(bronze, small);
  let stations: Station[] = [];
  /** What stands in the way in the control room. */
  let blocks: { x: number; z: number; r: number }[] = [];
  let colors: string[] = [];

  const displays = createDisplays(bronze, time, small);
  const { bright, plate, panel } = displays;
  const facility = createFacility(bronze, displays, time, small);

  // One lamp throws real shadows. It follows the visitor from room to room.
  const lamp = new THREE.SpotLight(0xffb469, 0, 34, 0.6, 0.85, 1.7);
  lamp.castShadow = true;
  lamp.shadow.mapSize.setScalar(small ? 1024 : 2048);
  lamp.shadow.bias = -0.0006;
  lamp.shadow.normalBias = 0.03;
  lamp.shadow.radius = 4;
  lamp.shadow.camera.near = 0.5;
  lamp.shadow.autoUpdate = false;
  let lit: Stop | null = null;

  function clear() {
    vault?.dispose();
    monitors?.dispose();
    for (const m of mirrors) m.mesh.dispose();
    displays.clear();
    disposeAll(group);
  }

  function build(origin: THREE.Vector3, pages: string[], counts: Counts, target: THREE.Vector3, tall: boolean) {
    clear();
    monitors = null;
    group.clear();
    home.value.copy(origin);
    group.position.copy(origin);
    const long = LONG;
    // The control room stands on the top floor.
    const top = new THREE.Group();
    top.position.y = UP;
    group.add(top);
    const built = facility.build(pages, counts, papers);
    rooms = built.rooms;
    for (const r of rooms) group.add(r.group);
    room.value = -long;
    const end = -long - ROOM.deep;
    const frame = joiner();
    vault = createVault(bronze, time, small);
    group.add(vault.group);

    const glowing: THREE.BufferGeometry[] = [];
    /** A flat wall with a way through it. */
    const gate = (half: number, high: number, hole: THREE.Vector3[], z: number, thick: number, tint: number, finish: readonly [number, number]) => {
      const shape = new THREE.Shape([new THREE.Vector2(-half, 0), new THREE.Vector2(half, 0), new THREE.Vector2(half, high), new THREE.Vector2(-half, high)]);
      shape.holes.push(new THREE.Path(hole.map((p) => new THREE.Vector2(p.x, p.y))));
      frame.add(new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }).translate(0, 0, z), tint, finish);
    };

    // The control room: walnut and burnt orange, with one round window
    const front = new THREE.Shape([new THREE.Vector2(-ROOM.half, 0), new THREE.Vector2(ROOM.half, 0), new THREE.Vector2(ROOM.half, ROOM.high), new THREE.Vector2(-ROOM.half, ROOM.high)]);
    front.holes.push(new THREE.Path().absarc(0, WINDOW.y, WINDOW.r, 0, Math.PI * 2, true));
    frame.add(new THREE.ExtrudeGeometry(front, { depth: 0.5, bevelEnabled: false, curveSegments: 48 }).translate(0, 0, end), NUT, WALNUT);
    gate(ROOM.half, ROOM.high, cove(HALF, SPRING + RISE, 0), -long - 0.3, 0.3, STONE, TRAVERTINE);
    for (const [r, thick, tint, z] of [[WINDOW.r + 0.05, 0.16, GOLD, 0.55], [WINDOW.r + 0.5, 0.09, BRONZE, 0.52], [WINDOW.r + 0.95, 0.06, GOLD, 0.5]] as const) frame.add(new THREE.TorusGeometry(r, thick, 14, 100).translate(0, WINDOW.y, end + z), tint);
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      frame.add(new THREE.SphereGeometry(i % 3 ? 0.05 : 0.11, 14, 10).translate(Math.cos(a) * (WINDOW.r + 0.28), WINDOW.y + Math.sin(a) * (WINDOW.r + 0.28), end + 0.52), GOLD);
    }
    for (const side of [-1, 1]) {
      frame.box(0.4, ROOM.high, ROOM.deep, side * (ROOM.half + 0.2), ROOM.high / 2, -long - ROOM.deep / 2, TEAL, PLASTER);
      for (let z = 1.5; z < ROOM.deep; z += 4) {
        frame.rod(0.34, ROOM.high, side * (ROOM.half - 0.25), ROOM.high / 2, -long - z, "y", BRONZE, WORN);
        for (const y of [0.4, 1.3, ROOM.high - 1]) frame.add(new THREE.TorusGeometry(0.36, 0.06, 10, 30).rotateX(Math.PI / 2).translate(side * (ROOM.half - 0.25), y, -long - z), GOLD);
      }
    }
    frame.box(ROOM.half * 2, 0.4, ROOM.deep, 0, ROOM.high + 0.2, -long - ROOM.deep / 2, CREAM, PLASTER);
    // Rings in the ceiling with light between them
    for (const [r, y] of [[8.4, 0.1], [7, 0.3]]) frame.add(new THREE.TorusGeometry(r, 0.16, 10, 90).rotateX(Math.PI / 2).translate(0, ROOM.high - y, -long - ROOM.deep / 2), GOLD);
    glowing.push(new THREE.TorusGeometry(7.7, 0.06, 8, 90).rotateX(Math.PI / 2).translate(0, ROOM.high - 0.14, -long - ROOM.deep / 2));
    // Desks in an arc below the window, and someone at each
    const crew: Person[] = [];
    blocks = [];
    for (const i of [-2, -1, 1, 2]) {
      const a = i * 0.26 - Math.sign(i) * 0.03;
      const desk = new THREE.Group();
      desk.position.set(Math.sin(a) * 13, 0, end + 16.4 - Math.cos(a) * 13);
      desk.rotation.y = -a;
      crew.push({ kind: i % 2 ? "operator" : "clerk", at: [desk.position.x - Math.sin(a) * 1.08, desk.position.z + Math.cos(a) * 1.08], face: Math.PI - a, act: "type" });
      for (const k of [-0.8, 0, 0.8]) blocks.push({ x: desk.position.x + Math.cos(a) * k, z: desk.position.z + Math.sin(a) * k, r: 0.95 });
      const body = joiner();
      const side = new THREE.Shape([[-0.5, 0], [0.32, 0], [0.45, 0.72], [0.42, 0.86], [-0.34, 1.18], [-0.5, 1.12]].map(([x, y]) => new THREE.Vector2(x, y)));
      body.add(new THREE.ExtrudeGeometry(side, { depth: 2.6, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }).rotateY(-Math.PI / 2).translate(1.3, 0, 0), NUT, WALNUT);
      body.rod(0.03, 2.7, 0, 0.8, 0.5, "x", GOLD);
      // An old picture tube in a round-shouldered case
      const x = i % 2 ? 0.5 : -0.5;
      body.box(1.15, 0.95, 0.75, x, 1.62, -0.35, i % 2 ? ORANGE : CREAM, PLASTER, 0.2);
      body.add(new THREE.TorusGeometry(0.36, 0.035, 8, 4).rotateZ(Math.PI / 4).scale(1.35, 1.05, 1).translate(x, 1.64, 0.03), GOLD);
      desk.add(body.mesh());
      const keys = panel(2.4, 0.72, false);
      keys.position.set(0, 1.055, 0.09);
      keys.rotation.x = -1.17;
      const screen = panel(0.72, 0.56, true);
      screen.position.set(x, 1.64, 0.035);
      desk.add(keys, screen);
      top.add(desk);
    }
    // The desk of whoever is on duty, right in front of the visitor
    if (!tall) {
      const mine = new THREE.Group();
      mine.position.set(3.4, 1.12, -long - 4.6);
      mine.rotation.y = -0.3;
      blocks.push({ x: 2.6, z: -long - 4.4, r: 0.9 }, { x: 4.4, z: -long - 4.9, r: 1.1 });
      const board = joiner();
      board.box(4.1, 0.1, 1.5, 0.1, -0.05, 0, NUT, WALNUT);
      board.box(4.1, 0.05, 0.05, 0.1, -0.03, 0.76, GOLD);
      board.box(3.7, 0.95, 0.1, 0.1, -0.57, -0.5, ORANGE, PLASTER);
      for (const x of [-1.75, 1.95]) board.box(0.12, 1.05, 1.2, x, -0.6, 0, NUT, WALNUT);
      mine.add(board.mesh());
      if (papers) mine.add(deskLoad(bronze, papers, true));
      top.add(mine);
    }
    // Walls of picture tubes on either side of the window, turned towards whoever walks in
    monitors = createMonitors(readings, time);
    for (const side of [-1, 1]) {
      const wing = new THREE.Group();
      wing.position.set(side * 10.9, 0, end + 3.4);
      wing.rotation.y = -side * 0.72;
      const wall = joiner();
      wall.box(6.6, 7.6, 0.3, 0, 3.8, -0.2, TEAL, PLASTER);
      for (const x of [-3.35, 3.35]) wall.box(0.14, 7.7, 0.45, x, 3.85, -0.15, GOLD);
      monitors.wall(wing, wall, side < 0 ? 0 : 9, CREAM);
      wing.add(wall.mesh());
      top.add(wing);
    }
    gallery(frame, glowing, long);
    // On the green wall above the raised walk, for whoever looks to the right
    tally = createTally(bronze);
    tally.group.position.set(ROOM.half - 0.72, 8.1, -long - 11.1);
    tally.group.rotation.set(0, -Math.PI / 2, 0);
    tally.set(visitors);
    top.add(tally.group);
    // In the middle a round table with the chart of the tree, and on either side of it a desk to get in touch
    stations = createStations(bronze, { time, plate, panel, colors, small });
    const [table, linkedin, contact] = stations;
    table.group.position.set(0, 0, -long - 9.6);
    blocks.push({ x: 0, z: -long - 9.6, r: 2.2 });
    for (const [desk, s] of [[linkedin, -1], [contact, 1]] as const) {
      desk.group.position.set(s * 7.1, 0, -long - 12.6);
      desk.group.rotation.y = -s * 0.62;
      for (const k of [-1.1, 0, 1.1]) blocks.push({ x: s * 7.1 + Math.cos(0.62) * k, z: -long - 12.6 + s * Math.sin(0.62) * k, r: 1.15 });
      for (const p of desk.people) {
        const [x, z] = p.at;
        const turn = desk.group.rotation.y;
        crew.push({ ...p, at: [desk.group.position.x + Math.cos(turn) * x + Math.sin(turn) * z, desk.group.position.z - Math.sin(turn) * x + Math.cos(turn) * z], face: p.face + turn });
      }
    }
    for (const s of stations) top.add(s.group);
    top.add(frame.mesh());
    people.place([...facility.crew, ...staff(crew, long).map((p) => ({ ...p, up: UP + (p.up ?? 0) }))]);
    group.add(people.group);
    rooms.push({ id: "control", group: top });
    ways.setBlocks([...facility.blocks, ...blocks.map((b) => ({ ...b, level: TOP })), ...people.fixed().map((p) => ({ ...p, level: Math.round(p.up / FLOOR) }))]);

    // Polished floors: stone with chips in it, and over it what it reflects
    const paint = floor();
    const slab = (g: THREE.BufferGeometry, y: number, to: THREE.Group) => {
      const mesh = new THREE.Mesh(g.rotateX(-Math.PI / 2).translate(0, y, 0), paint);
      mesh.receiveShadow = true;
      to.add(mesh);
    };
    const round = (r: number, z: number) => new THREE.CircleGeometry(r, small ? 48 : 90).translate(0, -z, 0);
    slab(round(ATRIUM.r, ATRIUM.z), 0, rooms.find((r) => r.id === "atrium")!.group);
    rooms.find((r) => r.id === "atrium")!.group.children.at(-1)!.position.z = -ATRIUM.z;
    slab(new THREE.PlaneGeometry(ROOM.half * 2, ROOM.deep).translate(0, long + ROOM.deep / 2, 0), 0, top);
    const reflect = (g: THREE.BufferGeometry, y: number, seen: RoomId[]) => {
      if (lite) return g.dispose();
      const mirror = new Reflector(g, {
        textureWidth: 640,
        textureHeight: 360,
        clipBias: 0.003,
        multisample: 0,
        shader: {
          name: "wet-floor",
          uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, grains: NOISE_UNIFORMS.grains },
          vertexShader: `uniform mat4 textureMatrix; varying vec4 at; varying vec3 w; void main() { at = textureMatrix * vec4(position, 1.0); w = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
          fragmentShader: `uniform sampler2D tDiffuse; varying vec4 at; varying vec3 w; ${NOISE}
            void main() {
              vec2 uv = at.xy / at.w;
              float grain = noise(w * 1.7) * 0.6 + noise(w * 9.0) * 0.4;
              vec3 c = vec3(0.0);
              float all = 0.0;
              // Smeared up and down, as on a worn, wet floor.
              for (int i = -4; i <= 4; i++) {
                float k = exp(-float(i * i) * 0.09);
                float side = (noise(w * 5.0 + float(i)) - 0.5) * 0.004;
                c += min(texture2D(tDiffuse, uv + vec2(side, float(i) * 0.0065 * (0.6 + grain * 0.5))).rgb, vec3(3.0)) * k;
                all += k;
              }
              float up = normalize(cameraPosition - w).y;
              gl_FragColor = vec4(c / all * (0.06 + 0.6 * pow(1.0 - up, 4.0)) * (0.45 + 0.5 * grain), 1.0);
            }`,
        },
      });
      Object.assign(mirror.material as THREE.ShaderMaterial, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      mirror.rotation.x = -Math.PI / 2;
      mirror.position.y = y + 0.016;
      group.add(mirror);
      mirrors.push({ mesh: mirror, rooms: seen });
    };
    mirrors = [];
    reflect(mergeGeometries([round(3.3, RECEPTION.z), round(ATRIUM.r - 0.4, ATRIUM.z)]), 0, ["reception", "atrium"]);
    reflect(new THREE.PlaneGeometry(ROOM.half * 2, ROOM.deep).translate(0, long + ROOM.deep / 2, 0), UP, ["control"]);
    top.add(new THREE.Mesh(mergeGeometries(glowing.map((l) => l.toNonIndexed())), bright(3.4, 2.35, 1.25)));
    glowing.forEach((l) => l.dispose());

    // Dust in the light
    const count = small ? 260 : 800;
    const spots = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) spots.set([(Math.random() - 0.5) * 24, Math.random() * 16, -Math.random() * (long + 4)], i * 3);
    const motes = new THREE.BufferGeometry();
    motes.setAttribute("position", new THREE.BufferAttribute(spots, 3));
    group.add(
      new THREE.Points(
        motes,
        new THREE.ShaderMaterial({
          uniforms: { time },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexShader: `uniform float time; varying float a; void main() { vec3 p = position; float s = fract(p.x * 7.31); p.x += sin(time * 0.13 + s * 40.0) * 0.4; p.y = mod(p.y + time * (s - 0.4) * 0.06, 16.0); vec4 v = modelViewMatrix * vec4(p, 1.0); a = (0.15 + s * 0.4) * smoothstep(0.6, 2.5, -v.z); gl_Position = projectionMatrix * v; gl_PointSize = clamp(16.0 * (0.4 + s) / max(0.5, -v.z), 1.0, 7.0); }`,
          fragmentShader: `varying float a; void main() { gl_FragColor = vec4(vec3(1.0, 0.6, 0.28) * a * smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)), 1.0); }`,
        }),
      ),
    );

    lamp.target.position.set(0, 0, 0);
    if (!lite) group.add(lamp, lamp.target);
    lit = null;

    const at = (x: number, y: number, z: number) => new V(x, y, z).add(origin);
    stops = [
      {
        id: "home",
        eye: tall ? at(0, 2.5, 17) : at(0, 2.3, 12.6),
        look: tall ? at(0, 0.4, 0) : at(0, 3.55, 0),
        marks: [],
        room: null,
        lamp: { at: new V(-3.4, 8.3, 7.4), to: new V(0.1, DOOR.y - 0.1, 0), power: 150, wide: 0.42 },
      },
    ];
    stops.push(
      {
        id: "lobby",
        eye: tall ? at(0, EYE, -3) : at(1.7, EYE, -3.1),
        look: tall ? at(0, 2.5, -14) : at(-0.7, 2.6, -14),
        marks: [],
        room: "reception",
        lamp: { at: new V(1.6, 5.2, RECEPTION.z + 4.5), to: new V(0, 0.6, RECEPTION.z), power: 60, wide: 0.8 },
      },
      {
        id: "atrium",
        eye: at(tall ? 0 : 1.2, EYE, -24.6),
        look: at(tall ? 0 : -0.4, tall ? 6.4 : 5.4, -40),
        marks: [],
        room: "atrium",
        lamp: { at: new V(3, 17, -29), to: new V(0, 0, -39), power: 420, wide: 0.6 },
      },
    );
    const cafe = SIDES.find((r) => r.id === "cafe")!;
    const inside = (r: (typeof SIDES)[number], x: number, y: number, z: number) => fromRoom(r, x, y, z).add(origin);
    stops.push({
      id: "cafe",
      eye: inside(cafe, 0.6, EYE, -2.2),
      look: inside(cafe, -0.6, 2.4, -14),
      marks: [],
      room: "cafe",
      lamp: { at: fromRoom(cafe, 0, 5, -14.6), to: fromRoom(cafe, 0, 0.4, -8), power: 50, wide: 0.85 },
    });
    group.updateMatrixWorld(true);
    for (const { id, place, marks, room } of built.shown) {
      const [x, z] = [place.position.x, place.position.z];
      const turned = id === "awards";
      stops.push({
        id,
        eye: turned ? inside(room, x + 6.6, EYE, z - 1.7) : inside(room, tall ? 0.9 : 1.7, EYE, z + 6.9),
        look: inside(room, x, 2.75, z),
        // On a narrow screen the list below has the names of the certificates.
        marks: tall && (id === "certificates" || id === "awards") ? [] : marks.map((m) => place.localToWorld(m)),
        room: room.id,
        lamp: { at: fromRoom(room, turned ? x + 4 : 1.7, 5.2, turned ? z : z + 4.6), to: fromRoom(room, x, 1.9, z + 0.4), power: 40, wide: 0.72 },
      });
    }
    stops.push({
      id: "control",
      eye: at(tall ? 0 : -0.6, UP + EYE, -long - 1.2),
      look: target.clone(),
      marks: [],
      room: "control",
      lamp: { at: new V(0, UP + WINDOW.y + 2.2, end - 7), to: new V(0, UP + 0.4, end + 7), power: 90, wide: 0.8 },
    });
    group.updateMatrixWorld(true);
    for (const [id, desk] of [["linkedin", linkedin], ["contact", contact]] as const) {
      const to = (v: THREE.Vector3) => desk.group.localToWorld(v);
      const local = (v: THREE.Vector3) => group.worldToLocal(to(v));
      stops.push({
        id,
        eye: to(tall ? new V(0.4, EYE, 5.6) : new V(0.9, EYE, 4.6)),
        look: to(new V(0, 2.35, 0)),
        marks: [],
        room: "control",
        lamp: { at: local(new V(0.6, 6.5, 3.4)), to: local(new V(0, 1.6, -0.2)), power: 70, wide: 0.6 },
      });
    }
  }

  /** Two raised walks along the sides of the control room, on brass posts, with cabinets full of files below them. */
  function gallery(frame: ReturnType<typeof joiner>, glowing: THREE.BufferGeometry[], long: number) {
    const [from, deep] = [0.4, ROOM.deep - 7.4];
    const middle = -long - from - deep / 2;
    for (const side of [-1, 1]) {
      const edge = side * (ROOM.half - GALLERY.deep);
      frame.box(GALLERY.deep, 0.22, deep, side * (ROOM.half - GALLERY.deep / 2), GALLERY.up - 0.11, middle, NUT, WALNUT);
      frame.box(0.1, 0.3, deep + 0.1, edge, GALLERY.up - 0.12, middle, GOLD);
      glowing.push(new THREE.CapsuleGeometry(0.025, deep - 0.6, 4, 8).rotateX(Math.PI / 2).translate(edge + side * 0.25, GALLERY.up - 0.27, middle));
      for (const [y, r] of [[1.35, 0.045], [0.9, 0.022], [0.45, 0.022]]) frame.rod(r, deep, edge, GALLERY.up + y, middle, "z", GOLD);
      frame.rod(0.045, GALLERY.deep, side * (ROOM.half - GALLERY.deep / 2), GALLERY.up + 1.35, middle - deep / 2, "x", GOLD);
      for (let z = 0; z <= deep + 0.01; z += deep / 10) {
        frame.rod(0.03, 1.35, edge, GALLERY.up + 0.68, middle - deep / 2 + z, "y", BRONZE);
        frame.add(new THREE.SphereGeometry(0.06, 14, 10).translate(edge, GALLERY.up + 1.4, middle - deep / 2 + z), GOLD);
      }
      for (let z = 0; z <= deep + 0.01; z += deep / 3) {
        frame.rod(0.1, GALLERY.up - 0.2, edge, (GALLERY.up - 0.2) / 2, middle - deep / 2 + z, "y", BRONZE, WORN);
        for (const y of [0.1, GALLERY.up - 0.35]) frame.add(new THREE.CylinderGeometry(0.17, 0.17, 0.16, 20).translate(edge, y, middle - deep / 2 + z), GOLD);
      }
      // Cabinets: drawers with a label and a pull each
      const wide = 1.05;
      const many = Math.floor((deep - 1) / wide);
      for (let i = 0; i < many; i++) {
        const z = middle - ((many - 1) * wide) / 2 + i * wide;
        const x = side * (ROOM.half - 0.45);
        frame.box(0.9, 3.3, wide - 0.05, x, 1.65, z, i % 4 === 1 ? ORANGE : i % 4 === 3 ? TEAL : PANEL, i % 2 ? PLASTER : WALNUT, 0.03);
        for (let d = 0; d < 6; d++) {
          const y = 0.35 + d * 0.52;
          const front = x - side * 0.46;
          frame.box(0.03, 0.46, wide - 0.14, front, y, z, i % 4 === 1 ? ORANGE : i % 4 === 3 ? TEAL : NUT, i % 2 ? PLASTER : WALNUT, 0.012);
          if (small) continue;
          frame.box(0.02, 0.1, 0.26, front - side * 0.02, y + 0.08, z, CREAM, PLASTER, 0.004);
          frame.box(0.05, 0.03, 0.2, front - side * 0.03, y - 0.06, z, GOLD, METAL, 0.01);
        }
      }
      // Pipes for messages run under the ceiling
      for (const [i, r] of [0.13, 0.13, 0.1].entries()) frame.rod(r, ROOM.deep, side * (ROOM.half - 0.7 - i * 0.34), ROOM.high - 1.1 - i * 0.12, -long - ROOM.deep / 2, "z", i === 1 ? GOLD : BRONZE, i === 1 ? METAL : WORN);
    }
  }

  /** The shift in the control room. */
  function staff(crew: Person[], long: number): Person[] {
    const list: Person[] = [
      { kind: "guard", at: [5.2, -long - 1], face: 0.12, act: "guard" },
      { kind: "guard", at: [-5.2, -long - 1], face: -0.12, act: "guard" },
      ...crew,
      // At the chart
      { kind: "engineer", at: [1.55, -long - 9.6 - 1.75], face: -0.72, act: "lean" },
      { kind: "clerk", at: [-2.45, -long - 9.6 - 0.6], face: 1.33, act: "read" },
      { kind: "guard", at: [ROOM.half - 1.2, -long - 2], face: 0, act: "walk", walk: { to: -long - ROOM.deep + 8 }, up: GALLERY.up },
    ];
    if (!small)
      list.push(
        { kind: "operator", at: [-ROOM.half + 1.3, -long - 7], face: Math.PI / 2 + 0.3, act: "read", up: GALLERY.up },
        { kind: "engineer", at: [ROOM.half - 1.75, -long - 6.4], face: Math.PI / 2, act: "file" },
      );
    return list;
  }

  /** Terrazzo: dark stone full of chips, in slabs with brass between them, and a star in the middle of the atrium. */
  function floor() {
    const m = bronze.material({ color: 0xffffff, metalness: 0, roughness: 0.3 }, false, false);
    const before = m.onBeforeCompile;
    m.onBeforeCompile = (s, r) => {
      before.call(m, s, r);
      s.fragmentShader = s.fragmentShader.replace(
        "#include <alphamap_fragment>",
        `vec2 g = at.xz;
        float sharp = smoothstep(9.0, 2.0, length(vViewPosition));
        vec2 chip = g * 21.0 + noise(vec3(g * 7.0, 1.0)) * 1.8;
        float kind = hash(vec3(floor(chip), 2.0));
        float shape = smoothstep(0.5, 0.36, length(fract(chip) - 0.5) + kind * 0.12);
        vec3 stone = vec3(0.028, 0.026, 0.027);
        vec3 chips = kind > 0.9 ? vec3(0.45, 0.17, 0.06) : kind > 0.76 ? vec3(0.3, 0.26, 0.21) : vec3(0.075, 0.07, 0.066);
        diffuseColor.rgb = mix(stone * 1.9, mix(stone, chips, shape * step(0.5, kind)), sharp);
        vec2 slab = abs(fract(g / 2.0 + vec2(0.5, 0.0)) - 0.5);
        vec3 brass = vec3(0.5, 0.3, 0.12);
        diffuseColor.rgb = mix(diffuseColor.rgb, brass, smoothstep(0.492, 0.495, max(slab.x, slab.y)) * 0.8);
        // The star of the atrium is as wide as the stairs leave room for.
        vec2 q = abs(g - vec2(0.0, ${ATRIUM.z.toFixed(1)})) * 0.5;
        // The star has four rays, like the ones on the tree.
        float star = sqrt(q.x) + sqrt(q.y);
        float disc = length(q);
        if (disc < 3.0) {
          vec3 c = mix(vec3(0.02, 0.12, 0.125), vec3(0.46, 0.27, 0.1), step(star, 1.62));
          c = mix(c, vec3(0.8, 0.66, 0.44), step(star, 1.2));
          c = mix(c, brass, max(smoothstep(0.05, 0.03, abs(disc - 2.9)), smoothstep(0.04, 0.02, abs(star - 1.62))));
          diffuseColor.rgb = c * (0.8 + 0.3 * grain);
        }
        #include <alphamap_fragment>`,
      );
    };
    m.customProgramCacheKey = () => "terrazzo";
    return m;
  }

  return {
    group,
    build,
    /** What the monitors of the control room show, and what is written on the papers. Set it before building. */
    setReadings(value: Reading[], written: Papers | null, dots: string[]) {
      readings = value;
      colors = dots;
      papers = written;
    },
    /** How many people have been here, and how often. The board stays away until that is known. */
    setVisitors(value: Visitors | null) {
      visitors = value;
      tally?.set(value);
    },
    /** How far it is from the door to the window, and how far up the control room is. */
    size: { long: LONG + ROOM.deep, up: UP },
    get: (id: string) => stops.find((s) => s.id === id) ?? null,
    all: () => stops,
    /** The desks one can walk up to, each with the place its name hangs at. */
    desks: () => stations.filter((s) => s.id !== "chart").map((s) => ({ id: s.id, at: s.group.localToWorld(s.sign.clone()) })),
    /** The window that the tree is seen through. */
    window: () => group.localToWorld(new V(0, UP + WINDOW.y + WINDOW.r - 3.2, room.value - ROOM.deep + 0.5)),
    /** Where someone ends up who wants to stand at a place: on a floor, and out of the furniture. Also says which page that room has. */
    stand(p: THREE.Vector3) {
      const spot = ways.stand(p.sub(group.position));
      p.copy(spot.at).add(group.position);
      return { room: spot.room, level: spot.level, page: PAGE_OF[spot.room] };
    },
    /** The way on foot to a place, over the stairs if need be. */
    route: (from: THREE.Vector3, to: THREE.Vector3) => ways.route(from.clone().sub(group.position), to.clone().sub(group.position)).map((p) => p.add(group.position)),
    /** The place on a floor that a line of sight meets. */
    tap: (from: THREE.Vector3, way: THREE.Vector3) => ways.tap(from.clone().sub(group.position), way)?.add(group.position) ?? null,
    /** The doorways and the lift of the floor someone is on. */
    doors: (level: number) => facility.doors.filter((d) => d.level === level).map((d) => ({ id: d.id, at: d.at.clone().add(group.position) })),
    /** In front of the lift on another floor. */
    lift: (level: number) => around(LIFT, ATRIUM.r - 1.9, level * FLOOR + EYE).add(group.position),
    order: (id: string) => stops.findIndex((s) => s.id === id),
    opened: () => open,
    /** Leaves the reflections out, for computers that cannot keep up. Says whether that changed anything. */
    simplify: () => !plain && (plain = true),
    update(now: number, dt: number, want: number, calm: boolean, stop: Stop | null, outdoors: boolean, camera: THREE.Vector3) {
      time.value = now;
      const was = open;
      open = calm ? want : clamp(open + (Math.sign(want - open) * dt) / 3.4, Math.min(open, want), Math.max(open, want));
      vault?.set(open);
      // Only what can be seen from here is drawn: the room one is in, and those behind its doorways.
      spot.copy(camera).sub(group.position);
      const here = spot.z > -1.6 ? "reception" : ways.stand(spot).room;
      const level = Math.round((spot.y - EYE) / FLOOR);
      for (const r of rooms) {
        const side = SIDES.find((s) => s.id === r.id);
        const near = !side || side.level === level || (!small && here === "atrium");
        r.group.visible = open > 0 && (r.id === here || (here === "atrium" ? near : r.id === "atrium" || (!!side && side.level === level && SIDES.some((s) => s.id === here))));
      }
      for (const m of mirrors) m.mesh.visible = !small && !plain && open > 0 && m.rooms.includes(here) && level === (here === "control" ? TOP : 0);
      // The lamp stays with the door until the visitor has passed it, then moves on.
      const next = outdoors ? stops[0] : stop;
      if (next && next !== lit) {
        if (lit && !calm && lamp.intensity > 1) lamp.intensity = Math.max(0, lamp.intensity - (dt / 0.5) * lit.lamp.power);
        else {
          lit = next;
          lamp.position.copy(next.lamp.at);
          lamp.target.position.copy(next.lamp.to);
          lamp.angle = next.lamp.wide;
          lamp.updateMatrixWorld();
          lamp.target.updateMatrixWorld();
          lamp.shadow.needsUpdate = true;
        }
      } else if (lit) lamp.intensity = calm ? lit.lamp.power : Math.min(lit.lamp.power, lamp.intensity + (dt / 0.9) * lit.lamp.power);
      if (open !== was) lamp.shadow.needsUpdate = true;
      if (calm) now = 0;
      displays.update(now);
      // The monitors wake one after another as someone walks in.
      tally?.update(now, calm, here === "control");
      monitors?.update(dt, calm, !!stop && CONTROL.includes(stop.id));
      people.group.visible = open > 0;
      if (people.group.visible) people.update(now, dt, calm, camera);
      for (const s of stations) s.update?.(now, calm);
    },
    dispose() {
      clear();
      people.dispose();
      facility.dispose();
      lamp.dispose();
      bronze.dispose();
    },
  };
}
