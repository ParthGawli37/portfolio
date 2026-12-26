import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import portraitUrl from "../assets/portrait.webp";
import { MARBLE, METAL, PLASTER, TRAVERTINE, WALNUT, WOOD, WORN, createBronze, sheet } from "./bronze";
import { disposeAll } from "./dispose";
import { createMonitors, type Reading } from "./monitors";
import { NOISE, NOISE_UNIFORMS } from "./noise";
import { createPeople, type Person } from "./people";
import { posterOf } from "./posters";
import { deskLoad, type Papers } from "./props";
import { createStations, type Station } from "./stations";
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
  /** Where the one lamp that throws shadows hangs while someone stands here, and what it shines on. */
  lamp: { at: THREE.Vector3; to: THREE.Vector3; power: number; wide: number };
}

/** One bay of the corridor, with one lamp in it. */
const BAY = 10;
const HALF = 4;
/** The first room, straight behind the door. */
const LOBBY = { long: 16, half: 6.4, high: 6.6 };
/** The walls of the corridor stand straight up to here, then bend over into a flat ceiling. */
const SPRING = 4.6;
const RISE = 1.15;
const LAMP = 6;
const START = -1.35;
const ROOM = { deep: 22, half: 14, high: 12 };
const WINDOW = { r: 5.9, y: 6 };
/** The stops that are inside the control room. */
export const CONTROL = ["control", "linkedin", "contact"];
/** The gallery along both sides of the control room. */
const GALLERY = { up: 4.5, deep: 2.5 };

const BRONZE = 0xa06a34;
const GOLD = 0xc8944c;
const DARK = 0x3a2616;
const BLACK = 0x15100c;
const STONE = 0xb79a74;
const NUT = 0x7a4322;
const PANEL = 0x5a3119;
const ORANGE = 0xb8461a;
const CREAM = 0xc9b48f;
const TEAL = 0x1d5450;

/** Half of an arch, from the floor on the right over the top to the floor on the left. */
const arch = (half: number, spring: number, rise: number, z: number, steps = 40) => {
  const row = [new V(half, 0, z), new V(half, spring * 0.5, z), new V(half, spring, z)];
  for (let i = 1; i < steps; i++) {
    const a = (i / steps) * Math.PI;
    row.push(new V(Math.cos(a) * half, spring + Math.sin(a) * rise, z));
  }
  row.push(new V(-half, spring, z), new V(-half, spring * 0.5, z), new V(-half, 0, z));
  return row;
};

/** Half the outline of the corridor: straight walls that bend over into a flat ceiling. */
const cove = (half: number, high: number, z: number) => {
  const row = [new V(half, 0, z), new V(half, SPRING * 0.5, z), new V(half, high - RISE, z)];
  for (let i = 1; i <= 10; i++) {
    const a = (i / 10) * (Math.PI / 2);
    row.push(new V(half - RISE + Math.cos(a) * RISE, high - RISE + Math.sin(a) * RISE, z));
  }
  return [...row, ...row.map((p) => new V(-p.x, p.y, z)).reverse()];
};

/**
 * The way in: a vault door, a lobby of walnut and black marble, a travertine
 * corridor with a display for each page of the resume, and a control room whose round window looks out on the tree.
 * It is built along -z, from the door at 0.
 */
export function createHall(renderer: THREE.WebGLRenderer, small: boolean) {
  const group = new THREE.Group();
  const bronze = createBronze(renderer, { bay: BAY, high: LAMP, half: HALF, lobby: LOBBY, small });
  const { joiner } = bronze;
  const time = { value: 0 };
  const room = bronze.shared.room;
  const home = bronze.shared.home;
  let stops: Stop[] = [];
  let vault: ReturnType<typeof createVault> | null = null;
  let mirror: Reflector | null = null;
  let monitors: ReturnType<typeof createMonitors> | null = null;
  let readings: Reading[] = [];
  let papers: Papers | null = null;
  let crates: THREE.Mesh[] = [];
  let spinning: THREE.Object3D[] = [];
  let checked: THREE.Material[] = [];
  /** The displays along the corridor. */
  let places: THREE.Object3D[] = [];
  const spot = new THREE.Vector3();
  let open = 0;
  let plain = false;
  const people = createPeople(bronze, small);
  let stations: Station[] = [];
  /** What stands in the way of someone who walks about the control room. */
  let blocks: { x: number; z: number; r: number }[] = [];
  let colors: string[] = [];

  // One lamp throws real shadows. It follows the visitor from display to display.
  const lamp = new THREE.SpotLight(0xffb469, 0, 34, 0.6, 0.85, 1.7);
  lamp.castShadow = true;
  lamp.shadow.mapSize.setScalar(small ? 1024 : 2048);
  lamp.shadow.bias = -0.0006;
  lamp.shadow.normalBias = 0.03;
  lamp.shadow.radius = 4;
  lamp.shadow.camera.near = 0.5;
  lamp.shadow.autoUpdate = false;
  let lit: Stop | null = null;

  const bright = (r: number, g: number, b: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });
  const portrait = () => {
    const map = new THREE.TextureLoader().load(portraitUrl);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  };
  /** A name in raised letters on a dark plate. */
  const plate = (text: string, high: number) => {
    const c = document.createElement("canvas");
    c.height = 128;
    const pen = c.getContext("2d")!;
    const font = "600 78px Saira, sans-serif";
    pen.font = font;
    pen.letterSpacing = "6px";
    c.width = Math.ceil(pen.measureText(text).width) + 90;
    pen.font = font;
    pen.letterSpacing = "6px";
    pen.fillStyle = "#0d0805";
    pen.fillRect(0, 0, c.width, c.height);
    pen.strokeStyle = "#7c5228";
    pen.lineWidth = 5;
    pen.strokeRect(9, 9, c.width - 18, c.height - 18);
    pen.fillStyle = "#f0b469";
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillText(text, c.width / 2 + 3, c.height / 2 + 6);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return new THREE.Mesh(new THREE.PlaneGeometry((high * c.width) / c.height, high), new THREE.MeshBasicMaterial({ map }));
  };

  /** Dials and screens of an old control room, all in amber. */
  const panel = (w: number, h: number, screen: boolean) =>
    new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.ShaderMaterial({
        uniforms: { time, size: { value: new THREE.Vector2(w, h) }, screen: { value: screen ? 1 : 0 }, seed: { value: Math.random() * 40 } },
        vertexShader: `varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying vec2 at; uniform vec2 size; uniform float time; uniform float screen; uniform float seed;
          float h(vec2 p) { return fract(sin(dot(p + seed, vec2(12.99, 78.23))) * 43758.5); }
          void main() {
            vec2 p = at * size;
            vec3 c = vec3(0.02, 0.011, 0.005);
            if (screen > 0.5) {
              // A tube: dark corners, lines across, one bright trace.
              vec2 q = at * 2.0 - 1.0;
              float x = at.x * 6.0 + time * 0.35 + seed;
              float y = 0.5 + 0.22 * sin(x * 2.0) * sin(x * 0.7) + 0.08 * sin(x * 9.0);
              float trace = smoothstep(0.03, 0.0, abs(at.y - y)) + 0.35 * smoothstep(0.14, 0.0, abs(at.y - y));
              c = vec3(0.09, 0.042, 0.012) + vec3(1.0, 0.56, 0.18) * trace * 1.1;
              c += vec3(0.1, 0.05, 0.015) * (step(0.95, fract(at.x * 8.0)) + step(0.94, fract(at.y * 5.0)));
              c *= (0.8 + 0.2 * sin(p.y * 150.0)) * smoothstep(1.5, 0.5, dot(q, q));
            } else {
              vec2 cell = floor(p * 4.0);
              vec2 f = fract(p * 4.0) - 0.5;
              float r = h(cell);
              float d = length(f);
              float on = step(0.5, fract(r * 7.0 + time * (0.04 + r * 0.16)));
              float button = smoothstep(0.24, 0.17, d) * step(0.3, h(cell + 7.0));
              c += mix(vec3(0.05, 0.03, 0.018), vec3(1.0, 0.5, 0.14) * (r > 0.85 ? 1.6 : 0.75), on * step(0.45, r)) * button;
              c += vec3(0.16, 0.1, 0.05) * smoothstep(0.05, 0.0, abs(d - 0.27)) * step(0.3, h(cell + 7.0));
            }
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );

  /** The display of a page, facing +z, with the places of its lights. */
  function display(id: string, count: number) {
    const place = new THREE.Group();
    const parts = joiner();
    const marks: THREE.Vector3[] = [];
    // A niche under a round arch. Its back is fluted like the wall around the door, but in burnt orange.
    const [half, spring, rise] = [2.35, 2.6, 1.5];
    const rows: THREE.Vector3[][] = [];
    const rays = small ? 160 : 260;
    for (let r = 0; r <= 10; r++) {
      const row: THREE.Vector3[] = [];
      for (let i = 0; i <= rays; i++) {
        const a = (i / rays) * Math.PI;
        const groove = Math.abs(Math.sin(a * 26)) ** 0.6 * 0.09 * Math.min(1, r / 3);
        const k = r / 10;
        row.push(new V(Math.cos(a) * half * k, spring * 0.42 + Math.sin(a) * (spring * 0.58 + rise) * k, 0.03 + groove));
      }
      rows.push(row);
    }
    parts.add(sheet(rows, true), ORANGE, PLASTER);
    parts.box(half * 2, spring * 0.42, 0.1, 0, spring * 0.21, 0.05, NUT, WALNUT);
    const ring = (r0: number, z0: number, r1: number, z1: number, tint: number) => parts.add(sheet([arch(half + r0, spring, rise + r0, z0), arch(half + r1, spring, rise + r1, z1)], true), tint, tint === NUT ? WALNUT : METAL);
    ring(0, 0.1, 0, 0.42, NUT);
    ring(0, 0.42, 0.09, 0.5, GOLD);
    ring(0.09, 0.5, 0.3, 0.5, NUT);
    ring(0.3, 0.5, 0.36, 0.44, GOLD);
    ring(0.36, 0.44, 0.36, 0, DARK);
    parts.box(half * 2 + 0.95, 0.34, 0.95, 0, 0.17, 0.42, 0x1a1512, MARBLE, 0.06);
    parts.box(half * 2 + 0.8, 0.07, 0.8, 0, 0.38, 0.42, GOLD);
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI;
      parts.add(new THREE.SphereGeometry(0.035, 10, 8).translate(Math.cos(a) * (half + 0.2), spring + Math.sin(a) * (rise + 0.2), 0.5), GOLD);
    }
    // Hidden light along the inside of the arch
    const strip = new THREE.CatmullRomCurve3(arch(half - 0.09, spring, rise - 0.09, 0.16, 24).filter((p) => p.y > 0.8));
    place.add(new THREE.Mesh(new THREE.TubeGeometry(strip, 60, 0.018, 6), bright(2.1, 1.05, 0.36)));
    const name = plate(id[0].toUpperCase() + id.slice(1), 0.26);
    name.position.set(0, 0.18, 0.905);
    place.add(name);

    if (id === "about") {
      // A portrait in a brass frame, under a picture lamp. To change it, replace src/assets/portrait.webp.
      const [w, h, y] = [2.2, 2.75, 2.42];
      const photo = new THREE.Mesh(new THREE.PlaneGeometry(w, h), bronze.material({ map: portrait(), color: 0xe8d8c4, metalness: 0, roughness: 0.42 }, false, false));
      photo.position.set(0, y, 0.5);
      photo.receiveShadow = true;
      place.add(photo);
      parts.box(w + 0.62, h + 0.62, 0.16, 0, y, 0.36, NUT, WALNUT, 0.05);
      parts.box(w + 0.3, h + 0.3, 0.1, 0, y, 0.43, 0x1a120c, PLASTER, 0.02);
      for (const [r, t] of [[0.31, 0.055], [0.07, 0.03]]) {
        for (const side of [-1, 1]) {
          parts.box(t * 2, h + r * 2, 0.12, side * (w / 2 + r), y, 0.48, GOLD, METAL, 0.02);
          parts.box(w + r * 2 + t * 2, t * 2, 0.12, 0, y + side * (h / 2 + r), 0.48, GOLD, METAL, 0.02);
        }
      }
      parts.rod(0.055, 1.1, 0, y + h / 2 + 0.5, 0.95, "x", GOLD);
      parts.rod(0.018, 0.55, 0, y + h / 2 + 0.46, 0.7, "z", GOLD);
    } else if (id === "experience") {
      // Test cases on a belt: they go in unchecked and come out with a pass.
      parts.box(4.5, 0.2, 1, 0, 1.5, 0.75, BLACK, WORN, 0.09);
      for (let x = -2.1; x <= 2.1; x += 0.3) parts.rod(0.09, 0.98, x, 1.34, 0.75, "z", BRONZE);
      for (const x of [-1.9, 1.9]) for (const z of [0.45, 1.05]) parts.rod(0.06, 1, x, 0.85, z, "y", DARK);
      parts.add(new THREE.TorusGeometry(0.98, 0.15, 18, 60).rotateY(Math.PI / 2).translate(0, 2.2, 0.75), BRONZE);
      for (const x of [-0.17, 0.17]) parts.add(new THREE.TorusGeometry(0.98, 0.04, 10, 60).rotateY(Math.PI / 2).translate(x, 2.2, 0.75), GOLD);
      parts.box(0.6, 0.9, 1, 0, 0.85, 0.75, DARK, WORN, 0.08);
      const eye = new THREE.Mesh(new THREE.TorusGeometry(0.79, 0.018, 8, 50).rotateY(Math.PI / 2), bright(2.6, 1.3, 0.4));
      eye.position.set(0, 2.2, 0.75);
      place.add(eye);
      checked = [bronze.material({ color: 0x6a4a30, metalness: 0.3, roughness: 0.6 }, false), bronze.material({ color: 0xd9a050, metalness: 1, roughness: 0.25, emissive: 0x5a2c08 }, false)];
      crates = Array.from({ length: 6 }, () => {
        const crate = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.4, 28), checked[0]);
        place.add(crate);
        return crate;
      });
      for (const [x, y, r] of [[-1.25, 3.55, 0.5], [-0.42, 3.95, 0.32], [1.2, 3.6, 0.46]]) {
        const wheel = joiner();
        wheel.add(new THREE.TorusGeometry(r * 0.86, r * 0.12, 8, 40), BRONZE);
        for (let t = 0; t < 14; t++) wheel.add(new THREE.BoxGeometry(r * 0.22, r * 0.2, 0.1).translate(r, 0, 0).rotateZ((t / 14) * Math.PI * 2), BRONZE);
        for (let t = 0; t < 5; t++) wheel.add(new THREE.CylinderGeometry(r * 0.055, r * 0.09, r * 0.8, 10).translate(0, r * 0.42, 0).rotateZ((t / 5) * Math.PI * 2), GOLD);
        wheel.add(new THREE.SphereGeometry(r * 0.2, 16, 12), GOLD);
        const mesh = wheel.mesh();
        mesh.position.set(x, y, 0.28);
        mesh.userData.spin = (x < -1 ? 1 : -1) * (0.3 / r);
        spinning.push(mesh);
        place.add(mesh);
      }
    } else if (id === "education") {
      // Stacks of old books, each taller than the one before.
      const inks = [0x4a1d14, 0x2a2a30, 0x5c4120, 0x26332a, 0x3c2320];
      for (let i = 0; i < count; i++) {
        const x = (i - (count - 1) / 2) * (3.9 / Math.max(3, count));
        const books = 3 + (count - i) * 3;
        let y = 0.62;
        parts.box(1.14, 0.2, 0.95, x, 0.51, 0.75, DARK, WORN);
        for (let b = 0; b < books; b++) {
          const [w, h, d] = [0.92 - ((b * 7) % 3) * 0.07, 0.13 + ((b * 5) % 3) * 0.025, 0.66];
          const book = bookOf(w, h, d);
          for (const [g, tint] of [[book.cover, inks[(b + i) % inks.length]], [book.leaves, 0xb59a70], [book.band, GOLD]] as const) parts.add(g.rotateY((((b * 5) % 7) - 3) * 0.055).translate(x, y + h / 2, 0.75), tint, tint === GOLD ? METAL : tint === 0xb59a70 ? PLASTER : WOOD);
          y += h;
        }
        const flame = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), bright(5, 2.6, 0.9));
        flame.position.set(x, y + 0.24, 0.75);
        flame.scale.y = 1.35;
        parts.add(new THREE.CylinderGeometry(0.05, 0.16, 0.13, 20).translate(x, y + 0.065, 0.75), GOLD);
        place.add(flame);
        marks.push(new V(x, Math.min(y + 0.85, 4.2), 0.75));
      }
    } else {
      // Glowing valves for the skills, or framed sheets for the certificates.
      const rows = Math.ceil(count / 2);
      const step = Math.min(0.8, 3 / rows);
      const valve = [bright(3.4, 1.55, 0.45), bright(2.6, 1.0, 0.24)];
      const glass = new THREE.MeshStandardMaterial({ color: 0xffb060, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0, emissive: 0x7a3408, emissiveIntensity: 0.9, depthWrite: false });
      for (let i = 0; i < count; i++) {
        const x = i % 2 ? 1.05 : -1.05;
        const y = 3.42 - Math.floor(i / 2) * step;
        if (id === "skills") {
          const wire = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 1.15, 4, 10).rotateZ(Math.PI / 2), valve[i % 2]);
          const tube = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 1.12, 10, 24).rotateZ(Math.PI / 2), glass);
          for (const part of [wire, tube]) {
            part.position.set(x, y, 0.42);
            place.add(part);
          }
          for (const end of [-0.74, 0.74]) {
            parts.rod(0.18, 0.2, x + end, y, 0.42, "x", BRONZE);
            parts.rod(0.2, 0.05, x + end * 0.89, y, 0.42, "x", GOLD);
            parts.rod(0.05, 0.36, x + end, y, 0.2, "z", DARK);
          }
        } else {
          parts.box(1.42, 0.68, 0.1, x, y, 0.2, id === "awards" ? GOLD : BRONZE, METAL, 0.05);
          parts.box(1.24, 0.5, 0.05, x, y, 0.245, 0xb89668, PLASTER, 0.01);
          for (let l = 0; l < 3; l++) parts.box(0.6 - l * 0.12, 0.022, 0.01, x - 0.2 - l * 0.06, y + 0.12 - l * 0.11, 0.273, 0x3a2616, PLASTER, 0.004);
          parts.add(new THREE.CylinderGeometry(0.095, 0.095, 0.04, 28).rotateX(Math.PI / 2).translate(x + 0.4, y - 0.04, 0.28), GOLD);
        }
        marks.push(new V(x, y - (id === "skills" ? 0.16 : 0.32), 0.42));
      }
    }
    place.add(parts.mesh());
    return { place, marks };
  }
  /** One book lying down: its cover, its pages and the bands on its back. */
  function bookOf(w: number, h: number, d: number) {
    const cover = mergeGeometries([
      new THREE.BoxGeometry(w, h * 0.13, d).translate(0, h * 0.435, 0),
      new THREE.BoxGeometry(w, h * 0.13, d).translate(0, -h * 0.435, 0),
      new THREE.CylinderGeometry(h * 0.5, h * 0.5, w, 12, 1, false, 0, Math.PI).scale(1, 1, 0.55).rotateZ(Math.PI / 2).translate(0, 0, d / 2 - 0.01),
    ]);
    const band = mergeGeometries([-0.3, 0.3].map((x) => new THREE.CylinderGeometry(h * 0.52, h * 0.52, 0.03, 12).scale(1, 1, 0.55).rotateZ(Math.PI / 2).translate(x * w, 0, d / 2 - 0.01)));
    return { cover, band, leaves: new THREE.BoxGeometry(w * 0.95, h * 0.76, d * 0.95) };
  }

  function clear() {
    vault?.dispose();
    monitors?.dispose();
    mirror?.dispose();
    disposeAll(group);
  }

  function build(origin: THREE.Vector3, pages: string[], counts: Counts, target: THREE.Vector3, tall: boolean) {
    clear();
    monitors = null;
    group.clear();
    crates = [];
    places = [];
    spinning = [];
    home.value.copy(origin);
    group.position.copy(origin);
    const long = LOBBY.long + 6 + pages.length * BAY;
    room.value = -long;
    const end = -long - ROOM.deep;
    const frame = joiner();
    vault = createVault(bronze, time, small);
    group.add(vault.group);

    const glowing: THREE.BufferGeometry[] = [];
    const bulbs: THREE.BufferGeometry[] = [];
    /** A flat wall with a way through it. */
    const gate = (half: number, high: number, hole: THREE.Vector3[], z: number, thick: number, tint: number, finish: readonly [number, number]) => {
      const shape = new THREE.Shape([new THREE.Vector2(-half, 0), new THREE.Vector2(half, 0), new THREE.Vector2(half, high), new THREE.Vector2(-half, high)]);
      shape.holes.push(new THREE.Path(hole.map((p) => new THREE.Vector2(p.x, p.y))));
      frame.add(new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }).translate(0, 0, z), tint, finish);
    };

    // The lobby: walnut slats, black marble, a star of brass rods for a lamp
    {
      const [from, to, w, h] = [START, -LOBBY.long, LOBBY.half, LOBBY.high];
      const middle = (from + to) / 2;
      gate(w, h, arch(HALF, 5.3, 1.1, 0), from, 0.2, NUT, WALNUT);
      gate(w, h, cove(HALF - 0.4, SPRING + RISE - 0.4, 0), to, 0.5, 0x14100e, MARBLE);
      for (const [grow, thick] of [[0, 0.07], [0.42, 0.03]]) {
        const line = new THREE.CatmullRomCurve3(cove(HALF - 0.4 + grow, SPRING + RISE - 0.4 + grow, to + 0.52), false, "catmullrom", 0.02);
        frame.add(new THREE.TubeGeometry(line, 120, thick, 6), GOLD);
      }
      frame.box(w * 2, 0.3, from - to, 0, h + 0.15, middle, 0x2b1a10, WALNUT);
      for (const side of [-1, 1]) {
        frame.box(0.2, h, from - to, side * (w + 0.1), h / 2, middle, PANEL, WALNUT);
        for (let z = from - 0.25; z > to + 0.1; z -= 0.34) frame.add(new THREE.BoxGeometry(0.16, h - 0.5, 0.17).translate(side * (w - 0.06), h / 2 + 0.2, z), NUT, WALNUT);
        frame.box(0.24, 0.4, from - to, side * (w - 0.06), 0.2, middle, 0x14100e, MARBLE);
        for (const y of [0.44, h - 0.62]) frame.box(0.27, 0.05, from - to, side * (w - 0.06), y, middle, GOLD);
        // A long low seat
        frame.box(1.05, 0.26, 4.4, side * (w - 1.2), 0.72, middle, ORANGE, PLASTER, 0.1);
        frame.box(1.15, 0.12, 4.6, side * (w - 1.2), 0.53, middle, NUT, WALNUT);
        for (const z of [-1.9, 1.9]) for (const x of [-0.42, 0.42]) frame.rod(0.03, 0.48, side * (w - 1.2) + x, 0.24, middle + z, "y", GOLD);
        glowing.push(new THREE.CapsuleGeometry(0.03, from - to - 0.6, 4, 8).rotateX(Math.PI / 2).translate(side * (w - 0.35), h - 0.16, middle));
      }
      // A low table by the seat on the left, still in use
      const table = new THREE.Group();
      table.position.set(1.1 - w, 0.92, to + 1.7);
      table.rotation.y = 0.5;
      const top = joiner();
      top.box(3.3, 0.09, 1.25, 0.15, -0.045, 0, NUT, WALNUT);
      for (const x of [-1.3, 1.6]) for (const z of [-0.45, 0.45]) top.rod(0.03, 0.85, x, -0.48, z, "y", GOLD);
      table.add(top.mesh());
      if (papers) table.add(deskLoad(bronze, papers, true));
      group.add(table);
      // Round steps in the ceiling, and the lamp below them
      for (const [r, y] of [[2.9, 0], [2.35, 0.1], [1.8, 0.2]]) frame.add(new THREE.TorusGeometry(r, 0.13, 10, 72).rotateX(Math.PI / 2).translate(0, h - y, middle), GOLD);
      const hub = new V(0, h - 1.35, middle);
      frame.add(new THREE.SphereGeometry(0.27, 24, 16).translate(hub.x, hub.y, hub.z), GOLD);
      frame.rod(0.035, 1.2, 0, h - 0.65, middle, "y", GOLD);
      for (let i = 0; i < 28; i++) {
        const y = 1 - (2 * (i + 0.5)) / 28;
        const a = i * 2.39996;
        const way = new V(Math.cos(a) * Math.sqrt(1 - y * y), y * 0.62, Math.sin(a) * Math.sqrt(1 - y * y));
        const reach = 1.05 + (i % 3) * 0.32;
        const rod = new THREE.CylinderGeometry(0.012, 0.018, reach, 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), way.clone().normalize()));
        frame.add(rod.translate(hub.x + (way.x * reach) / 2, hub.y + (way.y * reach) / 2, hub.z + (way.z * reach) / 2), GOLD);
        bulbs.push(new THREE.SphereGeometry(0.075 + (i % 3) * 0.018, 12, 8).translate(hub.x + way.x * reach, hub.y + way.y * reach, hub.z + way.z * reach));
      }
    }

    // The corridor: travertine that bends over into the ceiling, walnut below it, and a line of hidden light on either side
    const [begin, stretch] = [-LOBBY.long, long - LOBBY.long];
    const halfway = begin - stretch / 2;
    frame.add(sheet([cove(HALF, SPRING + RISE, begin), cove(HALF, SPRING + RISE, -long)]), STONE, TRAVERTINE);
    for (const side of [-1, 1]) {
      frame.box(0.14, 1.05, stretch, side * (HALF - 0.05), 0.525, halfway, NUT, WALNUT);
      frame.box(0.2, 0.06, stretch, side * (HALF - 0.08), 1.08, halfway, GOLD);
      frame.box(0.24, 0.16, stretch, side * (HALF - 0.09), 0.08, halfway, 0x14100e, MARBLE);
      frame.box(0.34, 0.1, stretch, side * (HALF - 0.16), SPRING - 0.08, halfway, NUT, WALNUT);
      bulbs.push(new THREE.CapsuleGeometry(0.03, stretch - 0.4, 4, 8).rotateX(Math.PI / 2).translate(side * (HALF - 0.2), SPRING + 0.02, halfway));
    }
    // Lamps in the ceiling point the way, like arrows.
    for (let z = LOBBY.long + 1.6; z < long - 0.6; z += 2.5)
      for (const side of [-1, 1]) {
        const bar = (g: THREE.BufferGeometry) => g.rotateZ(Math.PI / 2).rotateY(side * 0.5).translate(side * 1.12, SPRING + RISE - 0.03, -z + 0.25);
        glowing.push(bar(new THREE.CapsuleGeometry(0.06, 1.9, 4, 10)));
        frame.add(bar(new THREE.CapsuleGeometry(0.1, 1.95, 4, 10)).translate(0, 0.05, 0), GOLD);
      }
    // Brass seams between the displays, and across from each display a poster
    for (let z = LOBBY.long + 3; z < long; z += BAY) for (const side of [-1, 1]) frame.box(0.1, SPRING - 1.1, 0.09, side * (HALF - 0.02), 1.1 + (SPRING - 1.1) / 2, -z, GOLD);
    pages.forEach((_, i) => {
      const side = i % 2 ? 1 : -1;
      const z = -(LOBBY.long + 8 + i * BAY);
      const sheetOf = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.1), bronze.material({ map: posterOf(i), metalness: 0, roughness: 0.55 }, false, false));
      sheetOf.position.set(side * (HALF - 0.1), 2.65, z);
      sheetOf.rotation.y = -side * (Math.PI / 2);
      group.add(sheetOf);
      frame.box(0.08, 2.28, 1.68, side * (HALF - 0.05), 2.65, z, GOLD, METAL, 0.03);
      frame.box(0.2, 0.05, 0.9, side * (HALF - 0.12), 3.95, z, GOLD);
    });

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
      group.add(desk);
    }
    // The desk of whoever is on duty, right in front of the visitor
    if (!tall) {
      const mine = new THREE.Group();
      mine.position.set(3.4, 1.12, -long - 4.6);
      mine.rotation.y = -0.3;
      blocks.push({ x: 2.4, z: -long - 4.4, r: 1.1 }, { x: 4.4, z: -long - 4.9, r: 1.1 });
      const top = joiner();
      top.box(4.1, 0.1, 1.5, 0.1, -0.05, 0, NUT, WALNUT);
      top.box(4.1, 0.05, 0.05, 0.1, -0.03, 0.76, GOLD);
      top.box(3.7, 0.95, 0.1, 0.1, -0.57, -0.5, ORANGE, PLASTER);
      for (const x of [-1.75, 1.95]) top.box(0.12, 1.05, 1.2, x, -0.6, 0, NUT, WALNUT);
      mine.add(top.mesh());
      if (papers) mine.add(deskLoad(bronze, papers, true));
      group.add(mine);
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
      group.add(wing);
    }
    gallery(frame, glowing, long);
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
    for (const s of stations) group.add(s.group);
    group.add(frame.mesh());
    people.place(staff(crew, long, pages.length));
    group.add(people.group);
    blocks.push(...people.fixed());

    // A polished floor: stone slabs, and over them what they reflect
    const slabs = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.half * 2, long + ROOM.deep).rotateX(-Math.PI / 2), floor());
    slabs.position.set(0, 0, -(long + ROOM.deep) / 2);
    slabs.receiveShadow = true;
    group.add(slabs);
    mirror = new Reflector(new THREE.PlaneGeometry(ROOM.half * 2, long + ROOM.deep + START), {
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
    const wet = mirror.material as THREE.ShaderMaterial;
    Object.assign(wet, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    mirror.rotation.x = -Math.PI / 2;
    mirror.position.set(0, 0.006, START - (long + ROOM.deep + START) / 2);
    group.add(mirror);
    group.add(new THREE.Mesh(mergeGeometries(glowing.map((l) => l.toNonIndexed())), bright(3.4, 2.35, 1.25)));
    group.add(new THREE.Mesh(mergeGeometries(bulbs), bright(2.1, 1.45, 0.8)));
    [...glowing, ...bulbs].forEach((l) => l.dispose());

    // Dust in the light
    const count = small ? 160 : 420;
    const spots = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) spots.set([(Math.random() - 0.5) * 6.5, Math.random() * 5.5, -Math.random() * (long + ROOM.deep)], i * 3);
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
          vertexShader: `uniform float time; varying float a; void main() { vec3 p = position; float s = fract(p.x * 7.31); p.x += sin(time * 0.13 + s * 40.0) * 0.4; p.y = mod(p.y + time * (s - 0.4) * 0.06, 5.5); vec4 v = modelViewMatrix * vec4(p, 1.0); a = (0.15 + s * 0.4) * smoothstep(0.6, 2.5, -v.z); gl_Position = projectionMatrix * v; gl_PointSize = clamp(16.0 * (0.4 + s) / max(0.5, -v.z), 1.0, 7.0); }`,
          fragmentShader: `varying float a; void main() { gl_FragColor = vec4(vec3(1.0, 0.6, 0.28) * a * smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)), 1.0); }`,
        }),
      ),
    );

    lamp.target.position.set(0, 0, 0);
    group.add(lamp, lamp.target);
    lit = null;

    const at = (x: number, y: number, z: number) => new V(x, y, z).add(origin);
    stops = [
      {
        id: "home",
        eye: tall ? at(0, 2.5, 17) : at(0, 2.3, 12.6),
        look: tall ? at(0, 0.4, 0) : at(0, 3.55, 0),
        marks: [],
        lamp: { at: new V(-3.4, 8.3, 7.4), to: new V(0.1, DOOR.y - 0.1, 0), power: 150, wide: 0.42 },
      },
    ];
    stops.push({
      id: "lobby",
      eye: tall ? at(0, 2.3, -0.8) : at(2.1, 2.3, -1.7),
      look: tall ? at(0, 2.9, -12) : at(-0.9, 2.75, -12),
      marks: [],
      lamp: { at: new V(1.2, 6.1, -5.5), to: new V(-0.9, 1.3, -15), power: 170, wide: 0.8 },
    });
    pages.forEach((id, i) => {
      const side = i % 2 ? -1 : 1;
      const z = -(LOBBY.long + 8 + i * BAY);
      const { place, marks } = display(id, counts[id] ?? 0);
      place.position.set(side * (HALF - 0.02), 0, z);
      place.rotation.y = -side * (Math.PI / 2);
      group.add(place);
      places.push(place);
      group.updateMatrixWorld(true);
      stops.push({
        id,
        eye: at(-side * (tall ? 3 : 2.9), 2.3, z + (tall ? 1.1 : 1.9)),
        look: at(side * HALF, 2.75, z),
        // On a narrow screen the list below has the names of the certificates.
        marks: tall && (id === "certificates" || id === "awards") ? [] : marks.map((m) => place.localToWorld(m)),
        lamp: { at: new V(-side * 0.9, 5.2, z + 1.7), to: new V(side * (HALF - 0.4), 1.9, z), power: 40, wide: 0.66 },
      });
    });
    stops.push({
      id: "control",
      eye: at(tall ? 0 : -0.6, 2.5, -long - 1),
      look: target.clone(),
      marks: [],
      lamp: { at: new V(0, WINDOW.y + 2.2, end - 7), to: new V(0, 0.4, end + 7), power: 90, wide: 0.8 },
    });
    group.updateMatrixWorld(true);
    for (const [id, desk] of [["linkedin", linkedin], ["contact", contact]] as const) {
      const to = (v: THREE.Vector3) => desk.group.localToWorld(v);
      const inside = (v: THREE.Vector3) => group.worldToLocal(to(v));
      stops.push({
        id,
        eye: to(tall ? new V(0.4, 2.45, 5.6) : new V(0.9, 2.4, 4.6)),
        look: to(new V(0, 2.35, 0)),
        marks: [],
        lamp: { at: inside(new V(0.6, 6.5, 3.4)), to: inside(new V(0, 1.6, -0.2)), power: 70, wide: 0.6 },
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

  /** Who works here: guards at the doors, people on their way along the corridor, a shift in the control room. */
  function staff(crew: Person[], long: number, displays: number): Person[] {
    const lobby = -LOBBY.long;
    const between = (i: number) => lobby - 3 - i * BAY;
    const list: Person[] = [
      { kind: "guard", at: [4.35, lobby + 1.15], face: -0.22, act: "guard" },
      { kind: "guard", at: [-4.35, lobby + 1.15], face: 0.22, act: "guard" },
      { kind: "guard", at: [3.2, -long + 0.9], face: -0.12, act: "guard" },
      { kind: "guard", at: [-3.2, -long + 0.9], face: 0.12, act: "guard" },
      // On their way
      { kind: "clerk", at: [0.95, lobby - 1], face: 0, act: "walk", walk: { to: -long + 2 } },
      { kind: "guard", at: [-0.95, -long + 3], face: 0, act: "walk", walk: { to: lobby - 2 } },
      ...crew,
      // At the chart
      { kind: "engineer", at: [1.55, -long - 9.6 - 1.75], face: -0.72, act: "lean" },
      { kind: "clerk", at: [-2.45, -long - 9.6 - 0.6], face: 1.33, act: "read" },
      { kind: "guard", at: [ROOM.half - 1.2, -long - 2], face: 0, act: "walk", walk: { to: -long - ROOM.deep + 8 }, up: GALLERY.up },
    ];
    // Two talk in the corridor, one checks a list. They stand between the displays, out of the way.
    if (displays > 1) list.push({ kind: "operator", at: [-3.05, between(1) + 0.55], face: 2.9, act: "talk" }, { kind: "engineer", at: [-2.95, between(1) - 0.75], face: 0.1, act: "talk" });
    if (displays > 3) list.push({ kind: "clerk", at: [3.1, between(3)], face: -1.9, act: "read" });
    if (!small) {
      list.push(
        { kind: "engineer", at: [0.4, -long + 5], face: 0, act: "walk", walk: { to: lobby - 4 } },
        { kind: "operator", at: [-ROOM.half + 1.3, -long - 7], face: Math.PI / 2 + 0.3, act: "read", up: GALLERY.up },
        { kind: "engineer", at: [ROOM.half - 1.75, -long - 6.4], face: Math.PI / 2, act: "read" },
        { kind: "engineer", at: [-LOBBY.half + 2.2, lobby + 3.4], face: Math.PI + 0.35, act: "read" },
      );
    }
    return list;
  }

  /** Terrazzo: dark stone full of chips, in slabs with brass between them. From a star in the lobby two stripes lead the way. */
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
        vec2 q = abs(g - vec2(0.0, ${((START - LOBBY.long) / 2).toFixed(2)}));
        float after = step(at.z, ${((START - LOBBY.long) / 2).toFixed(2)}) * step(room + 1.0, at.z);
        vec3 paint = diffuseColor.rgb;
        float mark = 0.0;
        if (after > 0.5 && q.x < 0.62) {
          paint = g.x < 0.0 ? vec3(0.025, 0.17, 0.17) : vec3(0.5, 0.41, 0.27);
          mark = smoothstep(0.62, 0.6, q.x) * smoothstep(0.03, 0.05, q.x);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, paint * (0.8 + 0.3 * grain), mark);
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
    /** How long the way from the door to the window is. */
    longOf: (pages: number) => LOBBY.long + 6 + pages * BAY + ROOM.deep,
    get: (id: string) => stops.find((s) => s.id === id) ?? null,
    all: () => stops,
    /** The desks one can walk up to, each with the place its name hangs at. */
    desks: () => stations.filter((s) => s.id !== "chart").map((s) => ({ id: s.id, at: s.group.localToWorld(s.sign.clone()) })),
    /** The window that the tree is seen through. */
    window: () => group.localToWorld(new V(0, WINDOW.y + WINDOW.r - 3.2, room.value - ROOM.deep + 0.5)),
    /** Keeps someone who walks about inside the control room, and out of the furniture. */
    keep(p: THREE.Vector3) {
      const x = p.x - group.position.x;
      const z = p.z - group.position.z;
      const to = new THREE.Vector2(clamp(x, 1.1 - ROOM.half + GALLERY.deep, ROOM.half - GALLERY.deep - 1.1), clamp(z, room.value - ROOM.deep + 1.6, room.value - 0.7));
      for (let n = 0; n < 3; n++)
        for (const b of blocks) {
          const [dx, dz] = [to.x - b.x, to.y - b.z];
          const far = Math.hypot(dx, dz) || 0.001;
          if (far < b.r + 0.35) to.set(b.x + (dx / far) * (b.r + 0.35), b.z + (dz / far) * (b.r + 0.35));
        }
      p.x = to.x + group.position.x;
      p.z = to.y + group.position.z;
      return p;
    },
    order: (id: string) => stops.findIndex((s) => s.id === id),
    opened: () => open,
    /** Leaves the reflections out, for computers that cannot keep up. Says whether that changed anything. */
    simplify: () => !plain && (plain = true),
    update(now: number, dt: number, want: number, calm: boolean, stop: Stop | null, outdoors: boolean, camera: THREE.Vector3) {
      time.value = now;
      const was = open;
      open = calm ? want : clamp(open + (Math.sign(want - open) * dt) / 3.4, Math.min(open, want), Math.max(open, want));
      vault?.set(open);
      if (mirror) mirror.visible = !small && !plain && open > 0;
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
      crates.forEach((b, i) => {
        const u = (now * 0.07 + i / crates.length) % 1;
        const x = -2.1 + u * 4.2;
        b.position.set(x, 1.8, 0.75);
        b.scale.setScalar(Math.min(1, u * 12, (1 - u) * 12) + 0.001);
        b.material = checked[x > 0 ? 1 : 0];
      });
      // The monitors wake one after another as someone walks in.
      monitors?.update(dt, calm, !!stop && CONTROL.includes(stop.id));
      people.group.visible = open > 0;
      // Behind the closed door, and far down the corridor in the haze, nothing has to be drawn.
      const inCorridor = camera.z - group.position.z > room.value;
      for (const o of [...places, ...stations.map((s) => s.group)]) o.visible = open > 0 && !(small && inCorridor && camera.distanceTo(o.getWorldPosition(spot)) > 34);
      if (people.group.visible) people.update(now, dt, calm, camera);
      for (const s of stations) s.update?.(now, calm);
      for (const o of spinning) o.rotation.z = now * o.userData.spin;
    },
    dispose() {
      clear();
      people.dispose();
      lamp.dispose();
      bronze.dispose();
    },
  };
}
