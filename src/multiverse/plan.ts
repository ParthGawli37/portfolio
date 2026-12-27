import * as THREE from "three";

/**
 * The floor plan of the facility. It is built along -z from the bronze door at 0:
 * a round reception, then an atrium of three floors with rooms on either side, and the
 * control room behind its top floor. Angles run from +x (0) over +z (a quarter) to -x (a half).
 */
const V = THREE.Vector3;
const { clamp } = THREE.MathUtils;
const deg = Math.PI / 180;

/** From one floor to the next. */
export const FLOOR = 6.4;
/** The eyes of a visitor above the floor. */
export const EYE = 2.3;
export const RECEPTION = { z: -10.2, r: 8.6, high: 5.5 };
export const ATRIUM = { z: -36, r: 13, edge: 9.9, high: FLOOR * 3 };
/** The rooms beside the atrium: where they begin, how deep they are, half their width, and their height. */
export const SIDE = { from: 15, deep: 16, half: 9, high: 5.6 };
/** Where the control room begins, on the top floor. */
export const LONG = 53;
export const TOP = 2;
/** Both flights rise along the back of the atrium, from right to left. */
export const STAIR = { from: 325 * deg, to: 205 * deg, r0: 7.1, r1: 8.95, landing: 14 * deg };
export const LIFT = 135 * deg;

export type RoomId = "reception" | "atrium" | "lounge" | "cafe" | "office" | "archive" | "engine" | "gallery" | "control";
export interface SideRoom {
  id: RoomId;
  /** The page that has its display here. */
  page: string;
  name: string;
  level: number;
  side: 1 | -1;
}
export const SIDES: SideRoom[] = [
  { id: "lounge", page: "about", name: "About", level: 0, side: 1 },
  { id: "cafe", page: "cafe", name: "Cafe", level: 0, side: -1 },
  { id: "office", page: "experience", name: "Experience", level: 1, side: -1 },
  { id: "archive", page: "education", name: "Education", level: 1, side: 1 },
  { id: "engine", page: "skills", name: "Skills", level: 2, side: -1 },
  { id: "gallery", page: "certificates", name: "Certificates", level: 2, side: 1 },
];
/** The page one is on when standing in a room. */
export const PAGE_OF = Object.fromEntries([["reception", "lobby"], ["atrium", "atrium"], ["control", "control"], ...SIDES.map((s) => [s.id, s.page])]) as Record<RoomId, string>;

/** A place on the ring round the atrium. */
export const around = (angle: number, r: number, y = 0) => new V(Math.cos(angle) * r, y, ATRIUM.z + Math.sin(angle) * r);
/** From a place in a side room (the door at 0, the back wall at -deep) to the plan. */
export const fromRoom = (room: SideRoom, x: number, y: number, z: number) => new V(room.side * (SIDE.from - z), room.level * FLOOR + y, ATRIUM.z + room.side * x);
export const stairHeight = (angle: number) => clamp((STAIR.from - angle) / (STAIR.from - STAIR.to), 0, 1) * FLOOR;

interface Zone {
  room: RoomId;
  level: number;
  /** The closest place in it. */
  near: (x: number, z: number) => [number, number];
  high: (x: number, z: number) => number;
}
const box = (room: RoomId, level: number, x0: number, x1: number, z0: number, z1: number): Zone => ({ room, level, near: (x, z) => [clamp(x, x0, x1), clamp(z, z0, z1)], high: () => level * FLOOR });
const angleOf = (x: number, z: number) => (Math.atan2(z - ATRIUM.z, x) + Math.PI * 2) % (Math.PI * 2);
const middle = (a: number, b: number) => (a + b) / 2;
/** The angle inside [a0, a1] closest to a. */
const within = (a: number, a0: number, a1: number) => {
  const m = middle(a0, a1);
  const off = Math.atan2(Math.sin(a - m), Math.cos(a - m));
  return m + clamp(off, a0 - m, a1 - m);
};
const sector = (room: RoomId, level: number, r0: number, r1: number, a0: number, a1: number, high: (a: number) => number): Zone => ({
  room,
  level,
  near(x, z) {
    const a = within(angleOf(x, z), a0, a1);
    const r = clamp(Math.hypot(x, z - ATRIUM.z), r0, r1);
    return [Math.cos(a) * r, ATRIUM.z + Math.sin(a) * r];
  },
  high: (x, z) => high(angleOf(x, z)),
});
const disc = (room: RoomId, cz: number, r: number): Zone => ({
  room,
  level: 0,
  near(x, z) {
    const far = Math.hypot(x, z - cz);
    return far <= r ? [x, z] : [(x / far) * r, cz + ((z - cz) / far) * r];
  },
  high: () => 0,
});
const { from: START, to: END, landing } = STAIR;
const [S0, S1] = [STAIR.r0 + 0.4, STAIR.r1 - 0.4];
const ground: Zone = {
  room: "atrium",
  level: 0,
  near(x, z) {
    const a = angleOf(x, z);
    let r = clamp(Math.hypot(x, z - ATRIUM.z), 2.6, 12.1);
    // Under the low end of the stairs there is no room to stand.
    const up = stairHeight(a);
    if (a <= START && a >= END - landing && up > 0.45 && up < 3.6 && r > STAIR.r0 - 0.6 && r < STAIR.r1 + 0.6) r = r < 8 ? STAIR.r0 - 0.6 : STAIR.r1 + 0.6;
    return [Math.cos(a) * r, ATRIUM.z + Math.sin(a) * r];
  },
  high: () => 0,
};
const ZONES: Zone[] = [
  disc("reception", RECEPTION.z, 7.7),
  box("reception", 0, -1.7, 1.7, -24.4, -17),
  ground,
  ...[0, 1].flatMap((level) => [
    sector("atrium", level, S0, S1, END, START, (a) => level * FLOOR + stairHeight(a)),
    sector("atrium", level + 1, S0, 11, END - landing, END + 0.02, () => (level + 1) * FLOOR),
  ]),
  sector("atrium", 1, S0, 11, START - 0.02, START + landing, () => FLOOR),
  ...[1, 2].map((level) => sector("atrium", level, 10.7, 12.1, -0.01, Math.PI * 2 + 0.01, () => level * FLOOR)),
  ...SIDES.flatMap((s) => {
    const [a, b] = [s.side * (SIDE.from + 0.7), s.side * (SIDE.from + SIDE.deep - 0.8)];
    const [c, d] = [s.side * 11.4, s.side * (SIDE.from + 1)];
    return [box(s.id, s.level, Math.min(a, b), Math.max(a, b), ATRIUM.z - SIDE.half + 0.8, ATRIUM.z + SIDE.half - 0.8), box("atrium", s.level, Math.min(c, d), Math.max(c, d), ATRIUM.z - 1.4, ATRIUM.z + 1.4)];
  }),
  box("atrium", TOP, -1.4, 1.4, -LONG - 1, -47.4),
];

export interface Block {
  x: number;
  z: number;
  r: number;
  level: number;
}
export interface Spot {
  at: THREE.Vector3;
  room: RoomId;
  level: number;
}

/** Everything about walking: what is solid, which room a place is in, and the way from one place to another. */
export function createWays() {
  let blocks: Block[] = [];
  const zones = [...ZONES];

  /** The closest place where someone can stand, on the floor they are on. */
  function stand(p: THREE.Vector3): Spot {
    let [x, z] = [p.x, p.z];
    const feet = p.y - EYE;
    let best = zones[0];
    const settle = () => {
      let least = Infinity;
      let to: [number, number] = [x, z];
      for (const zone of zones) {
        const q = zone.near(x, z);
        const off = Math.abs(zone.high(q[0], q[1]) - feet);
        if (off > 1.1) continue;
        const far = Math.hypot(q[0] - x, q[1] - z) + off * 0.02;
        if (far < least) [least, best, to] = [far, zone, q];
      }
      [x, z] = to;
    };
    settle();
    for (let n = 0; n < 3; n++) {
      let hit = false;
      for (const b of blocks) {
        if (Math.abs(b.level * FLOOR - feet) > 1.2) continue;
        const [dx, dz] = [x - b.x, z - b.z];
        const far = Math.hypot(dx, dz) || 0.001;
        if (far >= b.r + 0.35) continue;
        [x, z] = [b.x + (dx / far) * (b.r + 0.35), b.z + (dz / far) * (b.r + 0.35)];
        hit = true;
      }
      if (!hit) break;
      settle();
    }
    return { at: new V(x, best.high(x, z) + EYE, z), room: best.room, level: Math.round(best.high(x, z) / FLOOR) };
  }

  /** From a place to the ring round the atrium: the points on the way, and where on the ring one comes out. */
  function out(p: THREE.Vector3, spot: Spot): { points: THREE.Vector3[]; angle: number; level: number } {
    const side = SIDES.find((s) => s.id === spot.room);
    if (side) {
      const via = side.id === "engine" && Math.abs(p.x) > SIDE.from + 9 ? [fromRoom(side, p.z > ATRIUM.z === side.side > 0 ? 4.6 : -4.6, EYE, -8)] : [];
      return { points: [p.clone(), ...via, fromRoom(side, 0, EYE, -1.6), fromRoom(side, 0, EYE, 1.5)], angle: side.side > 0 ? 0 : Math.PI, level: side.level };
    }
    if (spot.room === "reception") {
      const via = p.z > RECEPTION.z + 1 ? [new V(p.x < 0 ? -4.6 : 4.6, EYE, RECEPTION.z)] : [];
      return { points: [...(p.z > -1.6 ? [p.clone(), new V(0, EYE, 0.6), new V(0.6, EYE, -3.2)] : [p.clone()]), ...via, new V(0, EYE, -17.6), new V(0, EYE, -24)], angle: 90 * deg, level: 0 };
    }
    if (spot.room === "control") return { points: [p.clone(), new V(0, TOP * FLOOR + EYE, -LONG - 1), new V(0, TOP * FLOOR + EYE, -47.6)], angle: 270 * deg, level: TOP };
    // Whoever is on the stairs goes on from the end that is nearer.
    return { points: [p.clone()], angle: angleOf(p.x, p.z), level: spot.level };
  }
  const RING = [5.3, 11.3, 11.3];

  /** The way on foot from one place to another, over the stairs if need be. */
  function straight(from: THREE.Vector3, to: THREE.Vector3) {
    const [a, b] = [stand(from), stand(to)];
    const outside = from.z > -1.6;
    if (a.room === b.room && a.level === b.level && !outside && (a.room !== "atrium" || a.at.distanceTo(b.at) < 4)) return [from.clone(), to.clone()];
    if (outside && b.room === "reception") return [from.clone(), new V(0, EYE, 0.6), to.clone()];
    const [leave, enter] = [out(from, outside ? { ...a, room: "reception", level: 0 } : a), out(to, b)];
    const points = [...leave.points];
    let { angle, level } = leave;
    const ring = (goal: number) => {
      const off = Math.atan2(Math.sin(goal - angle), Math.cos(goal - angle));
      const steps = Math.ceil(Math.abs(off) / 0.42);
      for (let i = steps > 1 ? 0 : 1; i <= steps; i++) points.push(around(angle + (off * i) / Math.max(1, steps), RING[level], level * FLOOR + EYE));
      angle = goal;
    };
    const mid = (STAIR.r0 + STAIR.r1) / 2;
    while (level !== enter.level) {
      const up = enter.level > level;
      const [first, last] = up ? [START, END] : [END, START];
      const base = up ? level : level - 1;
      ring(first + (up ? 0.12 : -0.12));
      for (let i = 0; i <= 8; i++) {
        const at = first + ((last - first) * i) / 8;
        points.push(around(at, mid, base * FLOOR + stairHeight(at) + EYE));
      }
      level += up ? 1 : -1;
      angle = last + (up ? -0.12 : 0.12);
      points.push(around(angle, level ? 10.4 : 7, level * FLOOR + EYE));
    }
    ring(enter.angle);
    points.push(...enter.points.reverse());
    // Points on top of each other would make the way jump.
    return points.filter((p, i) => i === 0 || i === points.length - 1 || p.distanceTo(points[i - 1]) > 0.5);
  }

  /** The way from one place to another, round whatever stands in it. */
  function route(from: THREE.Vector3, to: THREE.Vector3) {
    const way = straight(from, to);
    const free = [way[0]];
    for (let i = 1; i < way.length; i++) {
      const [a, b] = [way[i - 1], way[i]];
      const steps = Math.ceil(a.distanceTo(b) / 0.6);
      let pushed = false;
      for (let k = 1; k < steps; k++) {
        const p = a.clone().lerp(b, k / steps);
        const { at } = stand(p);
        const off = Math.hypot(at.x - p.x, at.z - p.z);
        // The last point beside it is kept too, so that the way does not cut the corner.
        if (off > 0.12 && Math.abs(at.y - p.y) < 0.5) free.push(at.clone());
        else if (pushed) free.push(p);
        pushed = off > 0.12;
      }
      free.push(b);
    }
    return free;
  }

  return {
    stand,
    route,
    /** What stands in the way. */
    setBlocks: (list: Block[]) => void (blocks = list),
    addRoom: (x: number, z0: number, z1: number) => void zones.push(box("control", TOP, -x, x, z0, z1)),
    /** The place on a floor that a line of sight meets first. */
    tap(from: THREE.Vector3, way: THREE.Vector3) {
      const p = new V();
      for (let far = 1; far < 34; far += 0.25) {
        p.copy(from).addScaledVector(way, far);
        for (const zone of zones) {
          const [x, z] = zone.near(p.x, p.z);
          const y = zone.high(x, z);
          if (p.y <= y && p.y > y - 0.6 && way.y < 0 && Math.hypot(x - p.x, z - p.z) < 0.9) return new V(x, y + EYE, z);
        }
      }
      return null;
    },
  };
}
export type Ways = ReturnType<typeof createWays>;
