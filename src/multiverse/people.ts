import * as THREE from "three";
import { METAL, PLASTER, WALNUT, WORN, type createBronze } from "./bronze";
import { clamp01, melt, rod, surface, type P } from "./shape";

const V = THREE.Vector3;
type Finish = readonly [number, number];
type Shape = (x: number, y: number, z: number) => number;

/** People are modelled in metres. The rooms are built for a visitor whose eyes are at 2.3. */
export const PERSON = 1.4;

export type Kind = "guard" | "clerk" | "operator" | "engineer";
export interface Person {
  kind: Kind;
  /** Where they stand, or where they start. */
  at: [number, number];
  /** Which way they face, turned from +z. */
  face: number;
  act: "guard" | "read" | "talk" | "type" | "plug" | "lean" | "sit" | "eat" | "file" | "watch" | "walk";
  /** For those who walk: up and down between these ends along z, or round a circle. */
  walk?: { to: number } | { round: number };
  /** The height of the floor under them. */
  up?: number;
  /** Someone at a board reaches this high. */
  reach?: number;
}

const CREAM = 0xc4b08c;
const BRASS = 0xc8944c;
const TURN = Math.PI * 2;
const SKINS = [0x9a6242, 0xc08a66, 0x6d4028, 0xa8714e];

const ball = (x: number, y: number, z: number, c: P, r: P) => {
  const [a, b, d] = [(x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]];
  const k = Math.hypot(a, b, d);
  return (k * (k - 1)) / Math.max(1e-6, Math.hypot(a / r[0], b / r[1], d / r[2]));
};

/** The bones: where each turns, and where it ends. Every limb hangs a little away from the body, so that nothing grows together. */
const BONES: { name: string; from: P; to: P }[] = [
  { name: "hips", from: [0, 0.96, 0], to: [0, 1.06, 0] },
  { name: "chest", from: [0, 1.1, 0], to: [0, 1.4, 0] },
  { name: "head", from: [0, 1.52, 0], to: [0, 1.72, 0.01] },
  ...[1, -1].flatMap((s) => [
    { name: `upper${s}`, from: [s * 0.185, 1.42, 0] as P, to: [s * 0.36, 1.2, 0] as P },
    { name: `fore${s}`, from: [s * 0.36, 1.2, 0] as P, to: [s * 0.53, 0.99, 0] as P },
    { name: `hand${s}`, from: [s * 0.53, 0.99, 0] as P, to: [s * 0.61, 0.89, 0] as P },
    { name: `thigh${s}`, from: [s * 0.09, 0.93, 0] as P, to: [s * 0.1, 0.5, 0.012] as P },
    { name: `shin${s}`, from: [s * 0.1, 0.5, 0.012] as P, to: [s * 0.1, 0.09, -0.01] as P },
    { name: `foot${s}`, from: [s * 0.1, 0.09, -0.01] as P, to: [s * 0.12, 0.03, 0.14] as P },
  ]),
];
const [HIPS, CHEST, HEAD] = [0, 1, 2];
/** The six bones on one side: 1 for the left, -1 for the right. */
const side = (s: number) => {
  const o = s > 0 ? 3 : 9;
  return { upper: o, fore: o + 1, hand: o + 2, thigh: o + 3, shin: o + 4, foot: o + 5 };
};
const REST = BONES.map((b) => ({ from: new V(...b.from), way: new V(...b.to).sub(new V(...b.from)).normalize(), long: new V(...b.to).distanceTo(new V(...b.from)) }));

/** Builds one body out of smooth parts, each held by the bones closest to it. */
function body(kind: Kind, fine: number, skin: number) {
  const spots: number[] = [];
  const normals: number[] = [];
  const tints: number[] = [];
  const finishes: number[] = [];
  const bones: number[] = [];
  const weights: number[] = [];
  const index: number[] = [];
  type Hold = number[] | ((x: number, y: number, z: number) => [number, number][]);
  const add = (g: THREE.BufferGeometry, tint: number | ((x: number, y: number, z: number) => number), finish: Finish, hold: Hold, shape?: Shape) => {
    const first = spots.length / 3;
    const [p, n] = [g.attributes.position, g.attributes.normal];
    const color = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const [a, b, c] = [n.getX(i), n.getY(i), n.getZ(i)];
      spots.push(x, y, z);
      normals.push(a, b, c);
      color.set(typeof tint === "number" ? tint : tint(x, y, z));
      // Darker in the folds and under the arms, where little light gets in.
      const open = shape ? 0.45 + 0.55 * clamp01(shape(x + a * 0.05, y + b * 0.05, z + c * 0.05) / 0.05) : 1;
      tints.push(color.r * open, color.g * open, color.b * open);
      finishes.push(...finish);
      let held: [number, number][];
      if (typeof hold === "function") held = hold(x, y, z);
      else held = hold.map((bone) => [bone, 1 / (Math.max(0.004, rod(x, y, z, BONES[bone].from, BONES[bone].to, 0, 0)) ** 4)]);
      held = held.sort((q, r) => r[1] - q[1]).slice(0, 4);
      const all = held.reduce((sum, [, w]) => sum + w, 0) || 1;
      for (let k = 0; k < 4; k++) {
        bones.push(held[k]?.[0] ?? 0);
        weights.push((held[k]?.[1] ?? 0) / all);
      }
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) index.push(g.index.getX(i) + first);
    else for (let i = 0; i < p.count; i++) index.push(first + i);
    g.dispose();
  };
  const grown = (shape: Shape, low: P, high: P, step: number, tint: Parameters<typeof add>[1], finish: Finish, hold: Hold) => add(surface(shape, low, high, step), tint, finish, hold, shape);

  const look = {
    guard: { coat: 0x1d2836, sleeve: 0x1d2836, legs: 0x15191f, hem: 0.4 },
    clerk: { coat: 0xb9a582, sleeve: 0xb9a582, legs: 0x33241a, hem: 0.56 },
    operator: { coat: CREAM, sleeve: CREAM, legs: 0x2a2f38, hem: 0.86 },
    engineer: { coat: 0x8a3c1a, sleeve: 0x8a3c1a, legs: 0x3a2617, hem: 0.64 },
  }[kind];
  const heavy = kind === "guard" ? 0.012 : 0;

  // The body and what is worn on it, down to the hem
  const skirt = (x: number, y: number, z: number) => {
    const down = clamp01((1.0 - y) / 0.55);
    const a = Math.atan2(z, x);
    const wide = 0.165 + heavy + down * 0.075;
    const deep = 0.125 + heavy + down * 0.075;
    const folds = Math.sin(a * 7 + 0.6) * 0.009 * down + Math.sin(a * 3 + 2) * 0.006 * down;
    const r = Math.hypot(x / wide, z / deep);
    return Math.max((r - 1) * Math.min(wide, deep) * 0.9 - folds, y - 1.02, look.hem - y);
  };
  const trunk: Shape = (x, y, z) => {
    let d = ball(x, y, z, [0, 1.29, 0.008], [0.168 + heavy, 0.2, 0.118 + heavy]);
    d = melt(d, rod(x, y, z, [-0.145, 1.425, -0.008], [0.145, 1.425, -0.008], 0.066 + heavy, 0.066 + heavy), 0.09);
    d = melt(d, ball(x, y, z, [0, 1.06, 0], [0.148 + heavy, 0.17, 0.108 + heavy]), 0.1);
    d = melt(d, skirt(x, y, z), 0.05);
    d = melt(d, rod(x, y, z, [0, 1.44, -0.012], [0, 1.52, -0.004], 0.064, 0.056), 0.05);
    // Cloth gathers at the waist and pulls towards the arms.
    const waist = clamp01(1 - Math.abs(y - 1.08) / 0.13);
    const pull = clamp01(1 - Math.abs(y - 1.3) / 0.13) * clamp01((Math.abs(x) - 0.05) / 0.1);
    return d + Math.sin(y * 105 + Math.sin(Math.atan2(z, x) * 3) * 2.4) * 0.0035 * waist + Math.sin(y * 62 + Math.abs(x) * 48) * 0.003 * pull;
  };
  const trunkHold = (x: number, y: number): [number, number][] => {
    // Below the hips a coat goes with the legs; higher up it goes with the chest.
    const legs = clamp01((0.94 - y) / 0.16);
    const chest = clamp01((y - 1.0) / 0.2);
    const left = clamp01(0.5 + x / 0.22);
    const arm = clamp01((Math.abs(x) - 0.15) / 0.08) * clamp01((y - 1.28) / 0.1) * 0.5;
    const rest = 1 - legs;
    return [
      [side(1).thigh, legs * left],
      [side(-1).thigh, legs * (1 - left)],
      [HIPS, rest * (1 - chest)],
      [CHEST, rest * chest * (1 - arm)],
      [side(x > 0 ? 1 : -1).upper, rest * chest * arm],
    ];
  };
  grown(trunk, [-0.3, look.hem - 0.04, -0.27], [0.3, 1.6, 0.27], fine, look.coat, PLASTER, trunkHold);

  for (const s of [1, -1]) {
    const b = side(s);
    // Sleeves, with a few creases round the elbow
    const sleeve: Shape = (x, y, z) => {
      const e = Math.hypot(x - s * 0.36, y - 1.2, z);
      const crease = Math.sin((x * s - y) * 95) * 0.0035 * clamp01(1 - e / 0.13);
      let d = rod(x, y, z, [s * 0.17, 1.425, -0.006], [s * 0.36, 1.2, 0], 0.07 + heavy, 0.055 + heavy * 0.7);
      d = melt(d, rod(x, y, z, [s * 0.36, 1.2, 0], [s * 0.52, 1.0, 0], 0.054 + heavy * 0.7, 0.043 + heavy * 0.7), 0.03);
      return d + crease;
    };
    const [x0, x1] = s > 0 ? [0.07, 0.62] : [-0.62, -0.07];
    grown(sleeve, [x0, 0.92, -0.1], [x1, 1.53, 0.1], fine, look.sleeve, PLASTER, (x, y, z) => {
      const near = [b.upper, b.fore].map((bone): [number, number] => [bone, 1 / Math.max(0.004, rod(x, y, z, BONES[bone].from, BONES[bone].to, 0, 0)) ** 4]);
      const all = near[0][1] + near[1][1];
      const chest = clamp01(1 - (Math.abs(x) - 0.12) / 0.09) * 0.5;
      return [[CHEST, chest * all], ...near.map(([bone, w]): [number, number] => [bone, w * (1 - chest)])];
    });
    // The hand: a palm, four fingers held together and half bent, and a thumb
    const [ax, ay] = [s * 0.633, -0.774]; // along the arm
    const hand: Shape = (x, y, z) => {
      const [px, py] = [x - s * 0.53, y - 0.99];
      const along = px * ax + py * ay;
      const over = px * ay * s - py * ax * s;
      const p: P = [along, over, z];
      let d = rod(...p, [-0.03, 0, 0], [0.03, 0, 0], 0.028, 0.03);
      for (let i = 0; i < 4; i++) {
        const f = (i - 1.5) * 0.017;
        const long = [0.036, 0.042, 0.039, 0.03][i];
        let q = rod(...p, [0.025, 0, f], [0.082, -0.003, f * 1.1], 0.013, 0.0105);
        q = melt(q, rod(...p, [0.082, -0.003, f * 1.1], [0.082 + long * 0.8, -0.02, f * 1.1], 0.0105, 0.0085), 0.006);
        d = melt(d, q, 0.012);
      }
      return melt(d, rod(...p, [0.015, -0.005, 0.026], [0.07, -0.022, 0.052], 0.0135, 0.0095), 0.016);
    };
    const glove = kind === "guard";
    const palm = Math.min(0.011, fine * 0.5);
    const [h0, h1] = s > 0 ? [0.48, 0.68] : [-0.68, -0.48];
    grown(hand, [h0, 0.83, -0.08], [h1, 1.05, 0.09], palm, glove ? 0x2a1a10 : skin, PLASTER, [b.hand]);
    // Cuffs
    const cuff = new THREE.CylinderGeometry(0.05 + heavy * 0.7, 0.047 + heavy * 0.7, glove ? 0.08 : 0.035, 20, 1, true);
    cuff.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, -1, 0), REST[b.fore].way)).translate(s * 0.505, 1.018, 0);
    add(cuff, glove ? 0x6f4a26 : CREAM, glove ? METAL : PLASTER, [b.fore]);

    // Legs and shoes
    const leg: Shape = (x, y, z) => {
      const crease = Math.sin(y * 80 + z * 20) * 0.003 * clamp01(1 - Math.abs(y - 0.5) / 0.1);
      const d = rod(x, y, z, [s * 0.08, 0.9, -0.005], [s * 0.1, 0.5, 0.008], 0.07, 0.06);
      return melt(d, rod(x, y, z, [s * 0.1, 0.5, 0.008], [s * 0.1, 0.1, -0.012], 0.064, 0.05), 0.04) + crease;
    };
    const [l0, l1] = s > 0 ? [-0.02, 0.22] : [-0.22, 0.02];
    grown(leg, [l0, 0.03, -0.13], [l1, 1.02, 0.13], fine, look.legs, PLASTER, [b.thigh, b.shin]);
    const shoe: Shape = (x, y, z) => {
      let d = ball(x, y, z, [s * 0.112, 0.042, 0.075], [0.047, 0.045, 0.125]);
      d = melt(d, rod(x, y, z, [s * 0.1, 0.05, -0.03], [s * 0.1, kind === "guard" ? 0.3 : 0.11, -0.012], 0.05, kind === "guard" ? 0.066 : 0.045), 0.05);
      return Math.max(d, 0.004 - y);
    };
    grown(shoe, [l0 - 0.02, -0.03, -0.12], [l1 + 0.02, kind === "guard" ? 0.38 : 0.18, 0.23], Math.min(fine, 0.02), 0x17100b, [0, 0.36], (_, y) => {
      const up = clamp01((y - 0.07) / 0.05);
      return [[b.shin, up], [b.foot, 1 - up]];
    });
  }

  // The head
  const step = Math.min(0.0125, fine * 0.62);
  const skull: Shape = (x, y, z) => {
    let d = ball(x, y, z, [0, 1.675, -0.008], [0.076, 0.098, 0.096]);
    d = melt(d, ball(x, y, z, [0, 1.605, 0.03], [0.053, 0.063, 0.062]), 0.05);
    // Brow, sockets, nose, lips and chin
    d = melt(d, rod(x, y, z, [-0.036, 1.686, 0.077], [0.036, 1.686, 0.077], 0.012, 0.012), 0.02);
    for (const s of [-1, 1]) {
      d = -melt(-d, ball(x, y, z, [s * 0.032, 1.663, 0.1], [0.021, 0.014, 0.018]), 0.018);
      d = Math.min(d, Math.max(ball(x, y, z, [s * 0.078, 1.652, -0.002], [0.012, 0.031, 0.02]), -0.02));
    }
    d = melt(d, rod(x, y, z, [0, 1.674, 0.084], [0, 1.634, 0.104], 0.0095, 0.0145), 0.016);
    d = melt(d, rod(x, y, z, [-0.018, 1.6, 0.085], [0.018, 1.6, 0.085], 0.008, 0.008), 0.012);
    return melt(d, rod(x, y, z, [0, 1.46, -0.014], [0, 1.6, -0.012], 0.052, 0.047), 0.035);
  };
  const headHold = (_: number, y: number): [number, number][] => {
    const up = clamp01((y - 1.49) / 0.08);
    return [[HEAD, up], [CHEST, 1 - up]];
  };
  grown(skull, [-0.12, 1.45, -0.14], [0.12, 1.8, 0.14], step, skin, [0, 0.62], headHold);

  const loop = (r: number, thick: number, y: number, sx: number, sz: number) => new THREE.TorusGeometry(r, thick, 8, 40).rotateX(Math.PI / 2).scale(sx, 1, sz).translate(0, y, 0);
  /** Hair, cut off along the forehead and above the collar. */
  const hair = (tint: number, more?: Shape) =>
    grown(
      (x, y, z) => {
        const cap = ball(x, y, z, [0, 1.683, -0.014], [0.086, 0.104, 0.105]) + Math.sin(x * 210 + Math.sin(y * 60) * 1.5) * 0.0012;
        const line = 1.7 - clamp01((0.03 - z) / 0.03) * 0.09 - y;
        const d = Math.max(cap, line, z - 0.075);
        return more ? melt(d, more(x, y, z), 0.012) : d;
      },
      [-0.13, 1.54, -0.2],
      [0.13, 1.86, 0.14],
      step,
      tint,
      [0, 0.5],
      [HEAD],
    );

  if (kind === "guard") {
    // A round helmet of brass with one dark window, a comb over the top, and plates on the shoulders
    const shell: Shape = (x, y, z) => {
      let d = ball(x, y, z, [0, 1.685, 0], [0.128, 0.142, 0.143]);
      d = melt(d, rod(x, y, z, [0, 1.58, 0.0], [0, 1.6, 0.0], 0.115, 0.118), 0.05);
      return Math.max(d, 1.535 - y);
    };
    grown(shell, [-0.17, 1.5, -0.18], [0.17, 1.86, 0.18], step, 0x9c6a34, [1, 0.42], [HEAD]);
    const window: Shape = (x, y, z) => Math.max(shell(x, y, z) - 0.006, Math.abs(y - 1.672 - x * x * 0.9) - 0.027, 0.03 - z);
    grown(window, [-0.17, 1.6, 0.0], [0.17, 1.76, 0.19], step * 0.75, 0x07080a, [0, 0.1], [HEAD]);
    const comb: Shape = (x, y, z) => Math.max(ball(x, y, z, [0, 1.7, -0.015], [0.4, 0.165, 0.17]), Math.abs(x) - 0.011, 0.1 - Math.hypot(y - 1.69, z), 1.66 - y);
    grown(comb, [-0.03, 1.62, -0.21], [0.03, 1.9, 0.19], step * 0.8, BRASS, METAL, [HEAD]);
    add(loop(0.122, 0.011, 1.545, 1, 1.05), BRASS, METAL, [HEAD]);
    for (const s of [1, -1]) {
      const plate: Shape = (x, y, z) => Math.max(ball(x, y, z, [s * 0.2, 1.425, -0.006], [0.105, 0.088, 0.105]), 1.405 + (s * x - 0.2) * -0.65 - y);
      grown(plate, s > 0 ? [0.06, 1.3, -0.14] : [-0.34, 1.3, -0.14], s > 0 ? [0.34, 1.54, 0.14] : [-0.06, 1.54, 0.14], step, 0x8a5c2c, [1, 0.46], [side(s).upper, side(s).upper, CHEST]);
      add(new THREE.SphereGeometry(0.014, 12, 8).translate(s * 0.13, 1.47, 0.085), BRASS, METAL, [CHEST]);
    }
    for (let i = 0; i < 4; i++) for (const s of [1, -1]) add(new THREE.SphereGeometry(0.0125, 12, 8).translate(s * (0.055 + i * 0.004), 1.36 - i * 0.075, 0.139 - Math.abs(i - 1) * 0.004), BRASS, METAL, [CHEST]);
    add(loop(0.17, 0.013, 1.03, 1.03, 0.82), 0x4a2f1a, WALNUT, [HIPS]);
    add(new THREE.BoxGeometry(0.07, 0.05, 0.016).translate(0, 1.03, 0.143), BRASS, METAL, [HIPS]);
  } else {
    // Collar and tie
    add(new THREE.CylinderGeometry(0.06, 0.071, 0.045, 24, 1, true).translate(0, 1.5, -0.006), CREAM, PLASTER, [CHEST]);
    add(new THREE.CylinderGeometry(0.015, 0.03, 0.21, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.35).rotateX(-0.07).translate(0, 1.375, 0.122), kind === "engineer" ? 0x1d5450 : 0x6d2512, PLASTER, [CHEST]);
    // Flaps over the pockets
    if (kind !== "operator") for (const s of [1, -1]) add(new THREE.BoxGeometry(0.105, 0.035, 0.012).rotateY(s * 0.62).translate(s * 0.118, 0.93, 0.128), kind === "clerk" ? 0x9d8a68 : 0x6d2c12, PLASTER, trunkHold);
    if (kind === "clerk") {
      hair(0x1c120c);
      // A half belt at the back, held by two buttons, and buttons down the front
      add(new THREE.TorusGeometry(0.153, 0.012, 6, 24, 1.7).rotateZ(-Math.PI / 2 - 0.85).rotateX(Math.PI / 2).scale(1.04, 1.7, 0.83).translate(0, 1.07, 0), 0x9d8a68, PLASTER, [CHEST, HIPS]);
      for (const y of [1.24, 1.14, 1.04]) add(new THREE.SphereGeometry(0.0095, 10, 8).translate(0, y, 0.121 + Math.max(0, y - 1.04) * 0.02), 0x3a2414, WALNUT, [CHEST]);
      // A flat cap, and a row of pens in the pocket
      const cap: Shape = (x, y, z) => {
        const top = Math.max(ball(x, y, z, [0, 1.748, -0.012], [0.112, 0.05, 0.128]), 1.728 - y - z * 0.1);
        return melt(top, Math.max(ball(x, y, z, [0, 1.722, 0.095], [0.078, 0.018, 0.062]), 0.06 - z), 0.012);
      };
      grown(cap, [-0.15, 1.68, -0.17], [0.15, 1.84, 0.19], step, 0x5a4126, PLASTER, [HEAD]);
      add(new THREE.BoxGeometry(0.066, 0.075, 0.012).translate(0.086, 1.3, 0.121), 0xa8936f, PLASTER, [CHEST]);
      for (const x of [0.07, 0.088, 0.104]) add(new THREE.CylinderGeometry(0.0045, 0.0045, 0.07, 6).translate(x, 1.335, 0.127), x > 0.08 ? BRASS : 0x7a2a12, METAL, [CHEST]);
    } else if (kind === "operator") {
      hair(0x2a1a10);
      // A waistcoat, cut out round the arms
      const vest: Shape = (x, y, z) => Math.max(trunk(x, y, z) - 0.009, 0.115 - Math.hypot(Math.abs(x) - 0.215, (y - 1.4) * 0.8), 0.045 - Math.hypot(x, (y - 1.46) * 0.45, z - 0.13), y - 1.455, 0.93 - y);
      grown(vest, [-0.24, 0.9, -0.2], [0.24, 1.5, 0.2], step, 0x4a2414, PLASTER, trunkHold);
      for (let i = 0; i < 4; i++) add(new THREE.SphereGeometry(0.008, 10, 8).translate(0, 1.27 - i * 0.07, 0.137 - Math.abs(i - 0.5) * 0.004), BRASS, METAL, [CHEST]);
      // A headset
      add(new THREE.TorusGeometry(0.099, 0.0075, 8, 30, Math.PI).translate(0, 1.7, -0.01), 0x1a1512, WORN, [HEAD]);
      for (const s of [1, -1]) add(new THREE.CylinderGeometry(0.036, 0.036, 0.028, 20).rotateZ(Math.PI / 2).translate(s * 0.094, 1.655, -0.002), 0x1a1512, WORN, [HEAD]);
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V(0.1, 1.645, 0.01), new V(0.092, 1.595, 0.07), new V(0.035, 1.585, 0.112)]), 14, 0.0045, 6), BRASS, METAL, [HEAD]);
    } else {
      // Hair in a knot, a belt of tools
      hair(0x140d09, (x, y, z) => ball(x, y, z, [0, 1.745, -0.125], [0.047, 0.045, 0.045]));
      add(loop(0.163, 0.014, 1.02, 1.03, 0.8), 0x3a2414, WALNUT, [HIPS]);
      for (const [x, z, h] of [[0.15, 0.06, 0.13], [-0.15, 0.06, 0.1], [-0.165, -0.02, 0.15]]) add(new THREE.BoxGeometry(0.05, h, 0.05).translate(x, 1.0 - h / 2, z), 0x4a2f1a, WALNUT, [HIPS]);
      add(new THREE.CylinderGeometry(0.009, 0.009, 0.16, 8).translate(0.15, 1.03, 0.06), BRASS, METAL, [HIPS]);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(spots, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute("tint", new THREE.Float32BufferAttribute(tints, 3));
  g.setAttribute("finish", new THREE.Float32BufferAttribute(finishes, 2));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(bones, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weights, 4));
  g.setIndex(index);
  return g;
}

interface Pose {
  /** How far the hips are down, the back bends forward, and the body turns. */
  drop: number;
  lean: number;
  twist: number;
  sway: number;
  nod: number;
  turn: number;
  /** Where the hands and the ankles go: left, then right. */
  hands: [THREE.Vector3, THREE.Vector3];
  /** Where the elbows point. */
  elbows: [THREE.Vector3, THREE.Vector3];
  feet: [THREE.Vector3, THREE.Vector3];
  /** How far each foot is tipped. */
  tips: [number, number];
}

const [t1, t2, t3, t4] = [new V(), new V(), new V(), new V()];
const euler = new THREE.Euler();

/** Puts every bone where the pose wants it. The bones are not chained: each is told its own place. */
function strike(bones: THREE.Bone[], p: Pose) {
  const hips = bones[HIPS];
  hips.position.set(p.sway, REST[HIPS].from.y - p.drop, 0);
  hips.quaternion.setFromEuler(euler.set(p.lean * 0.25, p.twist * -0.4, 0));
  const chest = bones[CHEST];
  chest.quaternion.setFromEuler(euler.set(p.lean, p.twist, 0));
  chest.position.set(p.sway, REST[CHEST].from.y - p.drop, 0);
  const head = bones[HEAD];
  head.position.copy(REST[HEAD].from).sub(REST[CHEST].from).applyQuaternion(chest.quaternion).add(chest.position);
  head.quaternion.setFromEuler(euler.set(p.nod, p.turn, 0, "YXZ"));
  euler.order = "XYZ";

  /** Bends two bones so that the end of the second reaches the target. */
  const bend = (a: number, b: number, from: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3) => {
    const [la, lb] = [REST[a].long, REST[b].long];
    const way = t1.subVectors(target, from);
    const far = Math.min(way.length(), (la + lb) * 0.998);
    way.normalize();
    const cos = (la * la + far * far - lb * lb) / (2 * la * far);
    const out = t2.copy(pole).addScaledVector(way, -pole.dot(way)).normalize();
    const joint = t3.copy(from).addScaledVector(way, la * cos).addScaledVector(out, la * Math.sqrt(Math.max(0, 1 - cos * cos)));
    const end = t4.copy(from).addScaledVector(way, far);
    bones[a].position.copy(from);
    bones[a].quaternion.setFromUnitVectors(REST[a].way, q3way.subVectors(joint, from).normalize());
    bones[b].position.copy(joint);
    bones[b].quaternion.setFromUnitVectors(REST[b].way, q3way.subVectors(end, joint).normalize());
    return end;
  };
  for (const [i, s] of [1, -1].entries()) {
    const b = side(s);
    const shoulder = from.copy(REST[b.upper].from).sub(REST[CHEST].from).applyQuaternion(chest.quaternion).add(chest.position);
    const wrist = bend(b.upper, b.fore, shoulder, p.hands[i], p.elbows[i]);
    bones[b.hand].position.copy(wrist);
    bones[b.hand].quaternion.copy(bones[b.fore].quaternion);
    const hip = from.copy(REST[b.thigh].from).sub(REST[HIPS].from).applyQuaternion(hips.quaternion).add(hips.position);
    const ankle = bend(b.thigh, b.shin, hip, p.feet[i], FORWARD);
    bones[b.foot].position.copy(ankle);
    bones[b.foot].quaternion.setFromEuler(euler.set(p.tips[i], 0, 0));
  }
}
const from = new V();
const q3way = new V();
const FORWARD = new V(0, 0, 1);

/** Everyone who works here. Their faces are turned to their work. */
export function createPeople(bronze: ReturnType<typeof createBronze>, small: boolean) {
  const group = new THREE.Group();
  const cloth = bronze.material({}, true, false);
  const bodies = new Map<string, THREE.BufferGeometry>();
  const bodyOf = (kind: Kind, skin: number) => {
    const key = `${kind}${kind === "guard" ? "" : skin}`;
    let g = bodies.get(key);
    if (!g) bodies.set(key, (g = body(kind, small ? 0.044 : 0.021, SKINS[skin])));
    return g;
  };
  const inverses = REST.map((r) => new THREE.Matrix4().makeTranslation(-r.from.x, -r.from.y, -r.from.z));
  // The dark spot under everyone, that ties them to the floor
  const spotShape = new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2);
  const spotPaint = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    vertexShader: `varying vec2 at; void main() { at = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 at; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 0.62 * smoothstep(1.0, 0.15, length(at))); }`,
  });

  interface One extends Person {
    stand: THREE.Group;
    bones: THREE.Bone[];
    skeleton: THREE.Skeleton;
    pose: Pose;
    /** Their own beat, so that no two move together. */
    beat: number;
    /** For those who walk: how far they have come. */
    gone: number;
    lane: number;
    gaze: number;
  }
  let all: One[] = [];

  function clear() {
    for (const o of all) o.skeleton.dispose();
    all = [];
    group.clear();
  }

  const pair = (y: number, x: number, z: number): [THREE.Vector3, THREE.Vector3] => [new V(x, y, z), new V(-x, y, z)];

  function place(list: Person[]) {
    clear();
    list.forEach((person, n) => {
      const stand = new THREE.Group();
      const bones = BONES.map(() => new THREE.Bone());
      const skeleton = new THREE.Skeleton(bones, inverses);
      const mesh = new THREE.SkinnedMesh(bodyOf(person.kind, n % (small ? 2 : SKINS.length)), cloth);
      mesh.add(...bones);
      mesh.bind(skeleton, new THREE.Matrix4());
      mesh.boundingSphere = new THREE.Sphere(new V(0, 0.95, 0), 1.25);
      mesh.castShadow = !small && person.act !== "walk";
      mesh.receiveShadow = true;
      const spot = new THREE.Mesh(spotShape, spotPaint);
      spot.position.y = 0.012;
      stand.add(mesh, spot);
      stand.scale.setScalar(PERSON);
      stand.position.set(person.at[0], person.up ?? 0, person.at[1]);
      stand.rotation.y = person.face;
      group.add(stand);
      const extra = bronze.joiner();
      let holds = true;
      if (person.act === "guard" && person.kind === "guard") {
        // A staff with a lantern at its top
        extra.rod(0.013, 2.0, -0.4, 1.0, 0.2, "y", 0x6a4726, WORN);
        for (const y of [0.03, 1.42, 1.98]) extra.add(new THREE.CylinderGeometry(0.024, 0.024, 0.05, 16).translate(-0.4, y, 0.2), BRASS);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + 0.4;
          extra.add(new THREE.TorusGeometry(0.075, 0.006, 6, 16, Math.PI).rotateZ(-Math.PI / 2).rotateY(a).translate(-0.4, 2.09, 0.2), BRASS);
        }
        extra.add(new THREE.ConeGeometry(0.03, 0.1, 14).translate(-0.4, 2.21, 0.2), BRASS);
        const flame = new THREE.Mesh(lantern, light);
        flame.position.set(-0.4, 2.09, 0.2);
        stand.add(flame);
      } else if (person.act === "read") {
        // A clipboard
        extra.add(new THREE.BoxGeometry(0.23, 0.012, 0.31).rotateX(0.75).translate(0.04, 1.13, 0.31), 0x5a3a20, WALNUT);
        extra.add(new THREE.BoxGeometry(0.2, 0.004, 0.27).rotateX(0.75).translate(0.04, 1.142, 0.315), 0xd8c9a6, PLASTER);
      } else if (person.act === "sit") {
        // A newspaper, held open
        for (const s of [1, -1]) extra.add(new THREE.BoxGeometry(0.22, 0.31, 0.004).translate(s * 0.11, 0, 0).rotateY(-s * 0.35).rotateX(-0.45).translate(0, 0.98, 0.42), 0xcdbd97, PLASTER);
      } else if (person.act === "file") {
        // A folder in the other hand
        extra.add(new THREE.BoxGeometry(0.24, 0.02, 0.32).rotateX(0.2).translate(-0.2, 1.06, 0.3), 0xb98a4e, PLASTER);
      } else holds = false;
      if (person.act === "type" || person.act === "plug" || person.act === "eat") {
        // A round stool
        extra.add(new THREE.CylinderGeometry(0.19, 0.175, 0.06, 28).translate(0, 0.44, -0.02), 0xb8461a, PLASTER);
        extra.rod(0.024, 0.42, 0, 0.21, -0.02, "y", BRASS);
        extra.add(new THREE.CylinderGeometry(0.17, 0.19, 0.025, 28).translate(0, 0.02, -0.02), BRASS);
        holds = true;
      }
      if (holds) stand.add(extra.mesh());
      const seated = ["type", "plug", "sit", "eat"].includes(person.act);
      all.push({
        ...person,
        stand,
        bones,
        skeleton,
        beat: n * 2.399 + 1,
        gone: ((n * 0.37) % 1) * 30,
        lane: person.at[0],
        gaze: 0,
        pose: {
          drop: seated ? 0.4 : 0,
          lean: 0,
          twist: 0,
          sway: 0,
          nod: 0,
          turn: 0,
          hands: pair(0.86, 0.27, 0.05),
          elbows: [new V(0.5, 0, -1), new V(-0.5, 0, -1)],
          feet: seated ? pair(0.09, 0.13, 0.34) : pair(0.09, 0.11, -0.01),
          tips: [0, 0],
        },
      });
    });
  }
  const lantern = new THREE.SphereGeometry(0.042, 16, 12).scale(1, 1.35, 1);
  const light = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 1.9, 0.7) });

  /** One step of someone walking: k runs from 0 to 1 over two steps. */
  function stride(p: Pose, k: number, amount: number) {
    for (const [i, s] of [1, -1].entries()) {
      const u = (k + (i ? 0.5 : 0)) % 1;
      const long = 0.33 * amount;
      if (u < 0.56) {
        const v = u / 0.56;
        p.feet[i].set(s * 0.085, 0.09 + Math.max(0, v - 0.72) * 0.22 * amount, long * (1 - 2 * v));
        p.tips[i] = amount * (v < 0.15 ? -0.3 * (1 - v / 0.15) : Math.max(0, v - 0.72) * 1.9);
      } else {
        const v = (u - 0.56) / 0.44;
        const e = v * v * (3 - 2 * v);
        p.feet[i].set(s * 0.085, 0.09 + (0.062 * (1 - v) + Math.sin(v * Math.PI) * 0.075) * amount, long * (2 * e - 1));
        p.tips[i] = amount * (0.53 * (1 - v) - 0.3 * v);
      }
      const swing = -Math.cos((k + (i ? 0.5 : 0)) * Math.PI * 2 - 0.35) * amount;
      p.hands[i].set(s * (0.25 - Math.max(0, swing) * 0.05), 0.87 + Math.abs(swing) * 0.05 + Math.max(0, swing) * 0.05, 0.05 + swing * 0.26);
    }
    p.drop = 0.022 * amount + Math.cos(k * Math.PI * 4) * 0.016 * amount;
    p.twist = Math.sin(k * Math.PI * 2 - 0.35) * 0.09 * amount;
    p.sway = Math.cos(k * Math.PI * 2 - 1.8) * 0.012 * amount;
    p.lean = 0.03 * amount;
  }

  const eye = new V();
  const way = new V();
  return {
    group,
    place,
    /** Those who keep to one spot, so that nobody walks through them. */
    fixed: () => all.filter((o) => o.act !== "walk").map((o) => ({ x: o.at[0], z: o.at[1], r: 0.55, up: o.up ?? 0 })),
    update(time: number, dt: number, calm: boolean, camera: THREE.Vector3) {
      eye.copy(camera).sub(group.getWorldPosition(way));
      for (const o of all) {
        const { stand, pose: p, beat } = o;
        const t = time + beat * 10;
        if (o.act === "walk" && o.walk) {
          const speed = 1.36;
          if (!calm) o.gone += dt * speed;
          if ("round" in o.walk) {
            const a = o.gone / o.walk.round + beat;
            stand.position.set(o.at[0] + Math.sin(a) * o.walk.round, o.up ?? 0, o.at[1] + Math.cos(a) * o.walk.round);
            stand.rotation.y = a + Math.PI / 2;
          } else {
            const long = Math.abs(o.walk.to - o.at[1]);
            const u = o.gone % (long * 2);
            const back = u > long;
            const z = o.at[1] + Math.sign(o.walk.to - o.at[1]) * (back ? long * 2 - u : u);
            // Whoever meets the visitor steps aside.
            const near = Math.abs(eye.z - z) < 7 && !o.up;
            const lane = near && eye.z < 2 ? (eye.x > 0 ? -1.5 : 1.5) : o.at[0];
            const was = o.lane;
            o.lane = calm ? lane : was + THREE.MathUtils.clamp(lane - was, -dt * 0.9, dt * 0.9);
            stand.position.set(o.lane, o.up ?? 0, z);
            const ahead = (back ? -1 : 1) * Math.sign(o.walk.to - o.at[1]);
            const want = Math.atan2(dt && !calm ? (o.lane - was) / dt : 0, ahead * speed);
            const off = Math.atan2(Math.sin(want - stand.rotation.y), Math.cos(want - stand.rotation.y));
            stand.rotation.y += calm ? off : off * (1 - Math.exp(-5 * dt));
          }
          stride(p, (o.gone / PERSON / 1.178 + beat) % 1, calm ? 0 : 1);
        }
        const far = way.copy(stand.position).sub(eye).length();
        // Out of sight, or right where the visitor stands
        stand.visible = far < (small ? 30 : 46) && Math.hypot(way.x, way.z) > 0.75;
        if (!stand.visible) continue;
        const breath = calm ? 0 : Math.sin(t * 1.3);
        const slow = calm ? 0 : Math.sin(t * 0.31) + Math.sin(t * 0.173 + 2);
        let nod = 0.04;
        let turn = 0;
        if (o.act === "guard") {
          p.sway = slow * 0.006;
          p.lean = -0.02 + breath * 0.004;
          p.hands[0].set(0.26, 0.87 + breath * 0.002, 0.04);
          p.hands[1].set(-0.385, 1.13, 0.17);
          p.elbows[1].set(-1, -0.6, -0.5);
          turn = slow * 0.12;
        } else if (o.act === "read") {
          p.sway = slow * 0.01;
          p.lean = 0.03 + breath * 0.004;
          p.hands[0].set(0.17, 1.07, 0.27);
          // Writing, line after line
          const line = calm ? 0.5 : (t * 0.45) % 1;
          p.hands[1].set(-0.02 + line * 0.07 + (calm ? 0 : Math.sin(t * 21) * 0.006), 1.2, 0.24);
          p.elbows[1].set(-1, -0.7, -0.3);
          p.elbows[0].set(1, -0.8, -0.4);
          nod = 0.42;
          turn = slow * 0.05;
        } else if (o.act === "talk") {
          const say = calm ? 0 : Math.max(0, Math.sin(t * 0.7));
          p.sway = slow * 0.012;
          p.lean = 0.02 + breath * 0.004;
          p.hands[0].set(0.24 - say * 0.04, 0.9 + say * (0.2 + Math.sin(t * 3.1) * 0.035), 0.08 + say * 0.24);
          p.hands[1].set(-0.23 + say * 0.03, 0.95 + say * 0.12, 0.1 + say * 0.18);
          nod = 0.03 + say * Math.sin(t * 2.3) * 0.05;
          turn = slow * 0.07;
        } else if (o.act === "type") {
          p.lean = 0.12 + breath * 0.006;
          const at = calm ? 0 : t;
          for (const [i, s] of [1, -1].entries()) {
            const go = calm ? 0 : Math.max(0, Math.sin(at * 0.5 + i));
            p.hands[i].set(s * (0.13 + 0.05 * Math.sin(at * 0.9 + i * 2)), 0.77 + Math.abs(Math.sin(at * 7 + i * 1.7)) * 0.018 * go, 0.4 + 0.03 * Math.sin(at * 0.7 + i));
            p.elbows[i].set(s, -0.9, -0.5);
          }
          nod = 0.14 + slow * 0.05;
          turn = slow * 0.16;
        } else if (o.act === "plug") {
          // From hole to hole along the board, one cord after another
          p.lean = 0.1;
          const high = o.reach ?? 1.2;
          for (const [i, s] of [1, -1].entries()) {
            const n = calm ? i : t * 0.34 + i * 0.5;
            const [a, b] = [Math.floor(n), n % 1];
            const move = b < 0.6 ? 0 : (b - 0.6) / 0.4;
            const e = move * move * (3 - 2 * move);
            const spotOf = (q: number) => [s * 0.17 + Math.sin(q * 4.7 + i) * 0.12, high + Math.sin(q * 2.9 + i * 3) * 0.13];
            const [a1, b1] = [spotOf(a), spotOf(a + 1)];
            p.hands[i].set(a1[0] + (b1[0] - a1[0]) * e, a1[1] + (b1[1] - a1[1]) * e, 0.42 - Math.sin(e * Math.PI) * 0.09);
            p.elbows[i].set(s, -1, -0.2);
          }
          nod = -0.05;
          turn = slow * 0.1;
        } else if (o.act === "sit") {
          // Reading, and now and then a look over the paper
          p.lean = -0.14 + breath * 0.006;
          p.hands[0].set(0.21, 0.95, 0.34 + breath * 0.003);
          p.hands[1].set(-0.21, 0.95, 0.34 + breath * 0.003);
          p.elbows[0].set(1, -0.6, -0.3);
          p.elbows[1].set(-1, -0.6, -0.3);
          const over = calm ? 0 : THREE.MathUtils.smoothstep(Math.sin(t * 0.23), 0.8, 0.95);
          nod = 0.3 * (1 - over) - 0.04 * over;
          turn = slow * 0.1 + over * 0.3;
        } else if (o.act === "eat") {
          // From the plate to the mouth, a pause, and again
          const u = calm ? 0 : (t * 0.17) % 1;
          const lift = THREE.MathUtils.smoothstep(u, 0.45, 0.56) * (1 - THREE.MathUtils.smoothstep(u, 0.68, 0.8));
          p.lean = 0.12 + lift * 0.05 + breath * 0.005;
          p.hands[0].set(0.2 - lift * 0.13, 0.86 + lift * 0.3, 0.42 - lift * 0.18);
          p.hands[1].set(-0.22, 0.85, 0.4);
          p.elbows[0].set(1, -0.5, -0.4);
          p.elbows[1].set(-1, -0.6, -0.4);
          nod = 0.2 - lift * 0.12;
          turn = slow * 0.2 * (1 - lift);
        } else if (o.act === "file") {
          // Card after card, along the drawer
          const u = calm ? 0.3 : (t * 0.21) % 1;
          p.lean = 0.12 + breath * 0.004;
          p.hands[0].set(0.1 + Math.sin(u * TURN) * 0.05, 1.1 + (calm ? 0 : Math.abs(Math.sin(t * 5)) * 0.02 * Number(u < 0.7)) + Math.max(0, u - 0.7) * 0.5, 0.4 - Math.max(0, u - 0.7) * 0.4);
          p.hands[1].set(-0.2, 1.05, 0.26);
          p.elbows[0].set(1, -0.7, -0.4);
          p.elbows[1].set(-1, -0.8, -0.4);
          p.sway = slow * 0.012;
          nod = 0.34 + slow * 0.04;
          turn = -0.1 + slow * 0.08;
        } else if (o.act === "watch") {
          // Hands behind the back
          p.sway = slow * 0.012;
          p.lean = -0.03 + breath * 0.004;
          p.hands[0].set(0.05, 0.94, -0.17);
          p.hands[1].set(-0.05, 0.92, -0.17);
          p.elbows[0].set(1, 0, -0.7);
          p.elbows[1].set(-1, 0, -0.7);
          nod = -0.06 + slow * 0.05;
          turn = slow * 0.24;
        } else if (o.act === "lean") {
          // Both hands on the edge of a table
          p.lean = 0.3 + breath * 0.006;
          p.hands[0].set(0.27, 0.93, 0.36);
          p.hands[1].set(-0.27, 0.93, 0.36);
          p.elbows[0].set(1, 0, -0.6);
          p.elbows[1].set(-1, 0, -0.6);
          nod = 0.42 + slow * 0.05;
          turn = slow * 0.2;
        }
        // Those who are not at work look up when the visitor passes.
        const free = ["guard", "walk", "talk", "watch"].includes(o.act);
        const bearing = Math.atan2(-way.x, -way.z) - stand.rotation.y;
        const seen = Math.atan2(Math.sin(bearing), Math.cos(bearing));
        const notice = free && far < 7.5 && Math.abs(seen) < 1.25 ? 1 : 0;
        o.gaze = calm ? notice : o.gaze + (notice - o.gaze) * (1 - Math.exp(-3 * dt));
        p.turn = turn * (1 - o.gaze) + seen * 0.8 * o.gaze;
        p.nod = nod;
        strike(o.bones, p);
      }
    },
    dispose() {
      clear();
      for (const g of bodies.values()) g.dispose();
      for (const thing of [cloth, spotShape, spotPaint, lantern, light]) thing.dispose();
    },
  };
}
