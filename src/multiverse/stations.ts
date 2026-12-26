import * as THREE from "three";
import { METAL, PLASTER, WALNUT, WORN, type createBronze } from "./bronze";
import type { Person } from "./people";

const V = THREE.Vector3;
const BRONZE = 0xa06a34;
const GOLD = 0xc8944c;
const NUT = 0x7a4322;
const ORANGE = 0xb8461a;
const CREAM = 0xc9b48f;
const TEAL = 0x1d5450;
const BLACK = 0x15100c;

/** Something to walk up to in the control room. It faces +z, and whoever works there is placed from its middle. */
export interface Station {
  id: string;
  group: THREE.Group;
  /** Where its name hangs. */
  sign: THREE.Vector3;
  people: Person[];
  update?: (now: number, calm: boolean) => void;
}

interface Tools {
  time: { value: number };
  plate: (text: string, high: number) => THREE.Mesh;
  panel: (w: number, h: number, screen: boolean) => THREE.Mesh;
  /** The colour of each project, in order. */
  colors: string[];
  small: boolean;
}

/** Points spread evenly over a disc, always the same ones. */
const spread = (i: number, n: number, r: number) => {
  const a = i * 2.39996 + 0.5;
  const d = Math.sqrt((i + 0.6) / n) * r;
  return new V(Math.cos(a) * d, Math.sin(a) * d, 0);
};

/** Lines with sparks that run along them. */
function wires(time: { value: number }, lines: { from: THREE.Vector3; to: THREE.Vector3; bow?: THREE.Vector3; color: THREE.Color }[], thick: number, strength: number) {
  const spots: number[] = [];
  const colors: number[] = [];
  const along: number[] = [];
  const index: number[] = [];
  for (const [n, l] of lines.entries()) {
    const curve = l.bow ? new THREE.QuadraticBezierCurve3(l.from, l.bow, l.to) : new THREE.LineCurve3(l.from, l.to);
    const g = new THREE.TubeGeometry(curve, l.bow ? 16 : 1, thick, 5);
    const first = spots.length / 3;
    const [p, uv] = [g.attributes.position, g.attributes.uv];
    for (let i = 0; i < p.count; i++) {
      spots.push(p.getX(i), p.getY(i), p.getZ(i));
      colors.push(l.color.r, l.color.g, l.color.b);
      along.push(uv.getX(i), (n * 0.618) % 1);
    }
    for (let i = 0; i < g.index!.count; i++) index.push(g.index!.getX(i) + first);
    g.dispose();
  }
  const all = new THREE.BufferGeometry();
  all.setAttribute("position", new THREE.Float32BufferAttribute(spots, 3));
  all.setAttribute("tone", new THREE.Float32BufferAttribute(colors, 3));
  all.setAttribute("along", new THREE.Float32BufferAttribute(along, 2));
  all.setIndex(index);
  return new THREE.Mesh(
    all,
    new THREE.ShaderMaterial({
      uniforms: { time, strength: { value: strength } },
      vertexShader: `attribute vec3 tone; attribute vec2 along; varying vec3 c; varying vec2 u; void main() { c = tone; u = along; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 c; varying vec2 u; uniform float time; uniform float strength;
        void main() {
          float gap = fract(u.x - time * (0.16 + u.y * 0.12) - u.y * 7.0);
          gl_FragColor = vec4(c * (0.4 + 3.2 * pow(gap, 14.0)) * strength, 1.0);
        }`,
    }),
  );
}

/** Small lights, all in one mesh. */
function lights(spots: { at: THREE.Vector3; r: number; color: THREE.Color }[]) {
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshBasicMaterial(), Math.max(1, spots.length));
  const m = new THREE.Matrix4();
  spots.forEach((s, i) => {
    mesh.setMatrixAt(i, m.makeScale(s.r, s.r, s.r).setPosition(s.at));
    mesh.setColorAt(i, s.color);
  });
  mesh.count = spots.length;
  return mesh;
}

/** The round table in the middle: the whole tree as a small model, with one light for each project. */
function chart(bronze: ReturnType<typeof createBronze>, { time, colors }: Tools): Station {
  const group = new THREE.Group();
  const parts = bronze.joiner();
  parts.add(new THREE.CylinderGeometry(1.75, 1.66, 0.14, 72).translate(0, 1.02, 0), NUT, WALNUT);
  parts.add(new THREE.TorusGeometry(1.75, 0.05, 10, 90).rotateX(Math.PI / 2).translate(0, 1.05, 0), GOLD);
  parts.add(new THREE.CylinderGeometry(0.55, 0.8, 0.9, 40).translate(0, 0.5, 0), ORANGE, PLASTER);
  parts.add(new THREE.CylinderGeometry(1.0, 1.08, 0.1, 48).translate(0, 0.05, 0), BLACK, WORN);
  parts.add(new THREE.TorusGeometry(0.72, 0.035, 8, 60).rotateX(Math.PI / 2).translate(0, 0.32, 0), GOLD);
  parts.add(new THREE.CylinderGeometry(1.42, 1.42, 0.02, 72).translate(0, 1.1, 0), 0x0a0d10, [0, 0.12]);
  for (const r of [1.42, 1.02, 0.62]) parts.add(new THREE.TorusGeometry(r, 0.011, 6, 90).rotateX(Math.PI / 2).translate(0, 1.112, 0), GOLD);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    parts.add(new THREE.BoxGeometry(i % 6 ? 0.07 : 0.16, 0.012, 0.012).translate(1.56, 1.095, 0).rotateY(a), GOLD);
  }
  group.add(parts.mesh());
  const model = new THREE.Group();
  model.position.y = 1.12;
  const n = Math.max(1, colors.length);
  const tips = colors.map((c, i) => {
    const p = spread(i, n, 1.12);
    return { at: new V(p.x, 0.92 - Math.hypot(p.x, p.y) * 0.34 + ((i * 7) % 5) * 0.045, p.y), color: new THREE.Color(c) };
  });
  const amber = new THREE.Color(0xc8762c);
  model.add(
    wires(
      time,
      [
        ...tips.map((t, i) => ({ from: new V(Math.cos(i * 2.4) * 0.05, 0, Math.sin(i * 2.4) * 0.05), bow: new V(t.at.x * 0.12, t.at.y * 0.95, t.at.z * 0.12), to: t.at, color: t.color.clone().lerp(amber, 0.35) })),
        ...Array.from({ length: 9 }, (_, i) => {
          const a = (i / 9) * Math.PI * 2;
          return { from: new V(0, 0.16, 0), bow: new V(Math.cos(a) * 0.12, 0.0, Math.sin(a) * 0.12), to: new V(Math.cos(a + 0.4) * (0.5 + (i % 3) * 0.16), 0.01, Math.sin(a + 0.4) * (0.5 + (i % 3) * 0.16)), color: new THREE.Color(0x2f9a86) };
        }),
      ],
      0.0085,
      0.55,
    ),
  );
  model.add(lights(tips.map((t) => ({ at: t.at, r: 0.024, color: t.color.clone().lerp(new THREE.Color(0xffffff), 0.35).multiplyScalar(2) }))));
  group.add(model);
  return { id: "chart", group, sign: new V(0, 2.4, 0), people: [], update: (now, calm) => void (model.rotation.y = calm ? 0 : now * 0.07) };
}

/** Where word goes out: a board of lights that all hang together, and a desk that sends to them. */
function linkedin(bronze: ReturnType<typeof createBronze>, { time, plate, panel, small }: Tools): Station {
  const group = new THREE.Group();
  const parts = bronze.joiner();
  const [y, R, back] = [3.05, 1.62, -0.85];
  // The board, round, in a frame of three steps
  parts.add(new THREE.CylinderGeometry(R + 0.34, R + 0.34, 0.22, 80).rotateX(Math.PI / 2).translate(0, y, back - 0.1), NUT, WALNUT);
  parts.add(new THREE.CylinderGeometry(R, R, 0.03, 80).rotateX(Math.PI / 2).translate(0, y, back + 0.02), 0x07181b, [0, 0.3]);
  for (const [r, t, z] of [[R + 0.02, 0.055, 0.04], [R + 0.33, 0.05, 0.02]]) parts.add(new THREE.TorusGeometry(r, t, 12, 90).translate(0, y, back + z), GOLD);
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    parts.add(new THREE.SphereGeometry(i % 4 ? 0.022 : 0.04, 10, 8).translate(Math.cos(a) * (R + 0.18), y + Math.sin(a) * (R + 0.18), back + 0.02), GOLD);
  }
  for (const s of [-1, 1]) {
    parts.box(0.22, 3.4, 0.34, s * 1.72, 1.7, back - 0.12, TEAL, PLASTER);
    parts.box(0.28, 0.1, 0.4, s * 1.72, 3.42, back - 0.12, GOLD);
  }
  parts.box(3.9, 0.14, 1.3, 0, 0.07, back + 0.2, BLACK, WORN);
  // Everyone one knows, and who they know
  const n = 30;
  const nodes = Array.from({ length: n }, (_, i) => spread(i, n, R * 0.9).add(new V(0, y, back + 0.075)));
  const middle = new V(0, y, back + 0.075);
  const lines: { from: THREE.Vector3; to: THREE.Vector3; color: THREE.Color }[] = [];
  const blue = new THREE.Color(0x3f9fd8);
  const warm = new THREE.Color(0xe08a3a);
  nodes.forEach((p, i) => {
    if (i < 8) lines.push({ from: middle, to: p, color: warm });
    const close = nodes.map((q, j) => ({ q, j, d: p.distanceTo(q) })).filter((o) => o.j > i).sort((a, b) => a.d - b.d);
    for (const o of close.slice(0, 2)) lines.push({ from: p, to: o.q, color: blue });
  });
  group.add(wires(time, lines, 0.0075, 0.75));
  group.add(lights([{ at: middle, r: 0.1, color: new THREE.Color(2.6, 1.5, 0.6) }, ...nodes.map((at, i) => ({ at, r: 0.032 + (i % 3) * 0.009, color: i < 8 ? new THREE.Color(2.1, 1.1, 0.4) : new THREE.Color(0.5, 1.25, 1.75) }))]));
  // The desk before it
  const slope = new THREE.Shape([[-0.4, 0], [0.3, 0], [0.42, 0.72], [0.4, 0.88], [-0.26, 1.16], [-0.4, 1.12]].map(([x, h]) => new THREE.Vector2(x, h)));
  parts.add(new THREE.ExtrudeGeometry(slope, { depth: 3.2, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }).rotateY(-Math.PI / 2).translate(1.6, 0, 0.35), NUT, WALNUT);
  parts.rod(0.028, 3.3, 0, 0.82, 0.81, "x", GOLD);
  const keys = panel(2.1, 0.62, false);
  keys.position.set(-0.4, 1.06, 0.43);
  keys.rotation.x = -1.17;
  group.add(keys);
  // A printer that never stops: a drum, and the paper that comes out of it
  parts.box(0.86, 0.34, 0.5, 1.02, 1.28, 0.3, CREAM, PLASTER, 0.1);
  parts.rod(0.085, 0.8, 1.02, 1.47, 0.22, "x", BLACK, WORN);
  for (const x of [0.58, 1.46]) parts.rod(0.1, 0.05, x, 1.47, 0.22, "x", GOLD);
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.62, 1, 8), letter());
  const bent = sheet.geometry.attributes.position;
  for (let i = 0; i < bent.count; i++) bent.setZ(i, -(((bent.getY(i) + 0.31) / 0.62) ** 2) * 0.16);
  sheet.geometry.computeVertexNormals();
  sheet.position.set(1.02, 1.83, 0.22);
  group.add(sheet);
  group.add(parts.mesh());
  const name = plate("LinkedIn", 0.44);
  name.position.set(0, y + R + 0.62, back + 0.06);
  group.add(name);
  return {
    id: "linkedin",
    group,
    sign: new V(0, y + R + 0.62, back + 0.1),
    people: [{ kind: "operator", at: [-0.35, 1.5], face: Math.PI, act: "type" }, ...(small ? [] : [{ kind: "clerk" as const, at: [-1.95, 0.55] as [number, number], face: 2.2, act: "read" as const }])],
  };
}

/** What the printer writes. */
function letter() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 264;
  const pen = c.getContext("2d")!;
  pen.fillStyle = "#d9c8a2";
  pen.fillRect(0, 0, 256, 264);
  pen.fillStyle = "#2c1a0e";
  pen.font = "700 34px Saira, sans-serif";
  ["Posts", "Training", "Certificates"].forEach((w, i) => {
    pen.fillText(w, 24, 58 + i * 76);
    pen.fillRect(24, 72 + i * 76, 190 - i * 28, 4);
    pen.fillRect(24, 84 + i * 76, 150 + i * 20, 4);
  });
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map, color: 0x9a8f80, side: THREE.DoubleSide });
}

/** Where a call comes in: a switchboard with its cords, a telephone, and pipes that carry letters. */
function contact(bronze: ReturnType<typeof createBronze>, { plate, panel, small }: Tools): Station {
  const group = new THREE.Group();
  const parts = bronze.joiner();
  const back = -0.55;
  parts.box(3.7, 3.3, 0.5, 0, 1.75, back - 0.25, NUT, WALNUT, 0.06);
  parts.box(3.9, 0.12, 0.7, 0, 3.46, back - 0.2, GOLD);
  parts.box(3.9, 0.14, 1.7, 0, 0.07, back + 0.4, BLACK, WORN);
  parts.box(3.2, 1.72, 0.06, 0, 2.3, back + 0.02, 0x120d0a, [0, 0.4], 0.02);
  for (const s of [-1, 1]) {
    parts.box(0.12, 1.1, 1.0, s * 1.72, 0.6, back + 0.45, ORANGE, PLASTER);
    parts.box(0.07, 1.84, 0.1, s * 1.63, 2.3, back + 0.05, GOLD, METAL, 0.02);
  }
  for (const h of [1.42, 3.18]) parts.box(3.34, 0.07, 0.1, 0, h, back + 0.05, GOLD, METAL, 0.02);
  // The shelf, with keys on it and room for the knees below
  parts.box(3.6, 0.09, 0.85, 0, 1.12, back + 0.45, NUT, WALNUT);
  parts.box(3.6, 0.05, 0.04, 0, 1.12, back + 0.89, GOLD);
  const keys = panel(3.0, 0.3, false);
  keys.position.set(0, 1.17, back + 0.66);
  keys.rotation.x = -Math.PI / 2;
  group.add(keys);
  // Rows of holes, a lamp over each
  const [cols, rows] = small ? [12, 5] : [18, 6];
  const hole = (c: number, r: number) => new V((c - (cols - 1) / 2) * (2.95 / (cols - 1)), 1.62 + r * (1.4 / (rows - 1)), back + 0.06);
  const lamps: { at: THREE.Vector3; r: number; color: THREE.Color }[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const p = hole(c, r);
      parts.add(new THREE.TorusGeometry(0.027, 0.009, 6, 14).translate(p.x, p.y, p.z), GOLD);
      const on = (c * 7 + r * 13) % 5;
      lamps.push({ at: new V(p.x, p.y + 0.075, p.z), r: 0.014, color: on === 0 ? new THREE.Color(3, 1.5, 0.45) : on === 1 ? new THREE.Color(0.5, 1.5, 1.3) : new THREE.Color(0.1, 0.05, 0.025) });
    }
  group.add(lights(lamps));
  // Cords hang from the shelf up to the holes
  const cords: [number, number, number][] = [[1, 0, 3], [4, 3, 6], [6, 1, 5], [8, 4, 10], [10, 2, 9], [11, 0, 8], [2, 4, 1]];
  cords.forEach(([c, r, from], i) => {
    const end = hole(small ? c : Math.round(c * 1.5), r % rows);
    const start = new V((from - 5.5) * 0.26, 1.17, back + 0.3);
    const low = start.clone().lerp(end, 0.4).add(new V(0, -0.02, 0.3));
    parts.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([start, low, end.clone().add(new V(0, -0.02, 0.16)), end]), 26, 0.014, 6), [ORANGE, TEAL, 0x6d2512, CREAM][i % 4], PLASTER);
    parts.add(new THREE.CylinderGeometry(0.02, 0.016, 0.12, 10).rotateX(Math.PI / 2).translate(end.x, end.y, end.z + 0.06), GOLD);
    parts.add(new THREE.CylinderGeometry(0.024, 0.028, 0.05, 12).translate(start.x, start.y + 0.02, start.z), GOLD);
  });
  // Letters go up these pipes
  for (const [i, x] of [1.12, 1.42].entries()) {
    parts.rod(0.115, 8.6, x, 7.7, back - 0.25, "y", i ? BRONZE : GOLD, i ? WORN : METAL);
    for (const h of [3.7, 5.4, 7.6, 9.8]) parts.add(new THREE.TorusGeometry(0.125, 0.03, 8, 24).rotateX(Math.PI / 2).translate(x, h, back - 0.25), GOLD);
  }
  // A telephone with its earpiece on the hook, on a stand of its own
  const [tx, tz] = [1.95, 0.75];
  parts.add(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 40).translate(tx, 1.18, tz), NUT, WALNUT);
  parts.add(new THREE.TorusGeometry(0.36, 0.02, 8, 48).rotateX(Math.PI / 2).translate(tx, 1.18, tz), GOLD);
  parts.rod(0.05, 1.12, tx, 0.6, tz, "y", GOLD);
  parts.add(new THREE.CylinderGeometry(0.24, 0.3, 0.06, 32).translate(tx, 0.03, tz), GOLD);
  parts.add(new THREE.CylinderGeometry(0.14, 0.17, 0.06, 32).translate(tx, 1.24, tz), BLACK, [0, 0.18]);
  parts.rod(0.03, 0.42, tx, 1.45, tz, "y", GOLD);
  parts.add(new THREE.SphereGeometry(0.055, 18, 12).translate(tx, 1.68, tz), BLACK, [0, 0.18]);
  parts.add(new THREE.CylinderGeometry(0.075, 0.03, 0.11, 24, 1, true).rotateX(Math.PI / 2 - 0.25).translate(tx, 1.7, tz + 0.09), BLACK, [0, 0.18]);
  parts.add(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 12).rotateZ(Math.PI / 2).translate(tx - 0.09, 1.58, tz), GOLD);
  parts.add(new THREE.LatheGeometry([[0.05, 0], [0.034, 0.05], [0.028, 0.14], [0.034, 0.2], [0, 0.21]].map(([r, h]) => new THREE.Vector2(r, h)), 20).translate(tx - 0.18, 1.45, tz), BLACK, [0, 0.18]);
  parts.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V(tx - 0.18, 1.65, tz), new V(tx - 0.26, 1.42, tz + 0.05), new V(tx - 0.2, 1.23, tz + 0.12), new V(tx - 0.08, 1.24, tz + 0.1)]), 20, 0.009, 6), 0x5a2a14, PLASTER);
  group.add(parts.mesh());
  const name = plate("Contact", 0.44);
  name.position.set(-0.35, 3.82, back);
  group.add(name);
  return {
    id: "contact",
    group,
    sign: new V(-0.35, 3.82, back + 0.05),
    people: [{ kind: "operator", at: [-0.55, 0.62], face: Math.PI, act: "plug", reach: 1.38 }],
  };
}

/** What stands in the control room: the chart in the middle, and the desks for LinkedIn and Contact. */
export const createStations = (bronze: ReturnType<typeof createBronze>, tools: Tools): [Station, Station, Station] => [chart(bronze, tools), linkedin(bronze, tools), contact(bronze, tools)];
