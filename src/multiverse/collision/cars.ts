import type * as THREE from "three";
import { clamp01, melt, rod, surface } from "../shape";

const top = (a: number, b: number, k: number) => -melt(-a, -b, k);
const box = (x: number, y: number, z: number, bx: number, by: number, bz: number, r: number) => {
  const [qx, qy, qz] = [Math.abs(x) - bx + r, Math.abs(y) - by + r, Math.abs(z) - bz + r];
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
};

/** A saloon car, 4.5 metres long, that drives towards -z. */
export function carShape(step: number): THREE.BufferGeometry {
  return surface(
    (x0, y, z) => {
      const x = Math.abs(x0);
      // The nose and the tail are lower and narrower than the middle.
      const end = clamp01((Math.abs(z) - 1.5) / 0.75);
      const low = box(x, y - 0.6 + end * end * 0.05, z, 0.89 - end * end * 0.1, 0.29, 2.24, 0.17);
      const tilt = (x + (y - 0.9) * 0.42 - 0.8) * 0.92;
      const front = (-z + (y - 0.9) * 1.35 - 0.95) * 0.6;
      const back = (z + (y - 0.9) * 0.95 - 1.55) * 0.72;
      const cabin = top(top(top(front, back, 0.12), tilt, 0.12), top(y - 1.42, 0.7 - y, 0.05), 0.14);
      let d = melt(low, cabin, 0.09);
      let wheels = 9;
      for (const at of [-1.38, 1.4]) {
        const r = Math.hypot(y - 0.34, z - at);
        d = top(d, -Math.max(r - 0.41, 0.6 - x), 0.03);
        wheels = Math.min(wheels, Math.max(r - 0.34, Math.abs(x - 0.76) - 0.11));
      }
      return Math.min(d, wheels);
    },
    [-1.05, -0.08, -2.4],
    [1.05, 1.56, 2.4],
    step,
  );
}

/** Someone in a coat, seen from behind: 0 stands, 1 holds up a phone, 2 points at the sky. */
export function onlookerShape(pose: number, step: number): THREE.BufferGeometry {
  return surface(
    (x, y, z) => {
      const s = x < 0 ? -1 : 1;
      const step_ = pose === 2 ? 0.1 : 0.03;
      let d = Math.min(rod(x, y, z, [-0.1, 0.92, 0], [-0.13, 0.07, step_], 0.095, 0.055), rod(x, y, z, [0.1, 0.92, 0], [0.13, 0.07, -step_], 0.095, 0.055));
      d = Math.min(d, rod(x, y, z, [s * 0.13, 0.05, s < 0 ? step_ : -step_], [s * 0.15, 0.04, (s < 0 ? step_ : -step_) - 0.15], 0.055, 0.045));
      // The coat widens downward and hangs open a little.
      const down = clamp01((1.42 - y) / 0.75);
      const wide = Math.hypot(x / (0.2 + down * 0.035 + Math.sin(x * 23 + y * 3) * 0.006 * down), z / (0.115 + down * 0.05));
      d = melt(d, Math.max((wide - 1) * 0.14, y - 1.45, (pose === 1 ? 0.92 : 0.72) - y), 0.05);
      d = melt(d, rod(x, y, z, [-0.17, 1.42, 0], [0.17, 1.42, 0], 0.07, 0.07), 0.06);
      const raised = pose > 0 && s > 0;
      const elbow: [number, number, number] = raised ? [0.3, pose === 1 ? 1.22 : 1.5, -0.2] : [s * 0.29, 1.14, 0.05];
      const hand: [number, number, number] = raised ? (pose === 1 ? [0.14, 1.52, -0.36] : [0.36, 1.78, -0.42]) : [s * 0.27, 0.88, -0.03];
      d = melt(d, rod(x, y, z, [s * 0.2, 1.4, 0], elbow, 0.066, 0.054), 0.05);
      d = melt(d, rod(x, y, z, elbow, hand, 0.052, 0.036), 0.03);
      if (pose === 1) d = Math.min(d, box(x - 0.13, y - 1.6, z + 0.39, 0.04, 0.08, 0.012, 0.008));
      d = melt(d, rod(x, y, z, [0, 1.42, 0], [0, 1.6, -0.02], 0.06, 0.052), 0.04);
      const head = (Math.hypot(x / 0.082, (y - 1.69) / 0.118, (z - 0.012) / 0.103) - 1) * 0.09;
      d = melt(d, head, 0.02);
      // Hair, or a hood
      if (pose === 2) d = melt(d, rod(x, y, z, [0, 1.72, 0.04], [0, 1.5, 0.08], 0.095, 0.06), 0.04);
      return d;
    },
    [-0.46, -0.03, -0.52],
    [0.5, 1.9, 0.3],
    step,
  );
}
