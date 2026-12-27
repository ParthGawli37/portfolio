import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import portraitUrl from "../assets/portrait.webp";
import { MARBLE, METAL, PLASTER, WALNUT, WOOD, WORN, sheet, type createBronze } from "./bronze";

const V = THREE.Vector3;
export const BRONZE = 0xa06a34;
export const GOLD = 0xc8944c;
export const DARK = 0x3a2616;
export const BLACK = 0x15100c;
export const STONE = 0xb79a74;
export const NUT = 0x7a4322;
export const PANEL = 0x5a3119;
export const ORANGE = 0xb8461a;
export const CREAM = 0xc9b48f;
export const TEAL = 0x1d5450;

/** Half of an arch, from the floor on the right over the top to the floor on the left. */
export const arch = (half: number, spring: number, rise: number, z: number, steps = 40) => {
  const row = [new V(half, 0, z), new V(half, spring * 0.5, z), new V(half, spring, z)];
  for (let i = 1; i < steps; i++) {
    const a = (i / steps) * Math.PI;
    row.push(new V(Math.cos(a) * half, spring + Math.sin(a) * rise, z));
  }
  row.push(new V(-half, spring, z), new V(-half, spring * 0.5, z), new V(-half, 0, z));
  return row;
};

/** The display of each page of the resume, with the signs, dials and screens that other rooms use as well. */
export function createDisplays(bronze: ReturnType<typeof createBronze>, time: { value: number }, small: boolean) {
  const { joiner } = bronze;
  let crates: THREE.Mesh[] = [];
  let spinning: THREE.Object3D[] = [];
  let checked: THREE.Material[] = [];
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

  return {
    bright,
    plate,
    panel,
    display,
    clear() {
      crates = [];
      spinning = [];
    },
    update(now: number) {
      crates.forEach((b, i) => {
        const u = (now * 0.07 + i / crates.length) % 1;
        const x = -2.1 + u * 4.2;
        b.position.set(x, 1.8, 0.75);
        b.scale.setScalar(Math.min(1, u * 12, (1 - u) * 12) + 0.001);
        b.material = checked[x > 0 ? 1 : 0];
      });
      for (const o of spinning) o.rotation.z = now * o.userData.spin;
    },
  };
}
