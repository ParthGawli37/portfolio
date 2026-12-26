import * as THREE from "three";

export type P = [number, number, number];
export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Distance to a rod that is thicker at one end. */
export function rod(x: number, y: number, z: number, a: P, b: P, ra: number, rb: number) {
  const [bx, by, bz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [px, py, pz] = [x - a[0], y - a[1], z - a[2]];
  const k = clamp01((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz));
  return Math.hypot(px - bx * k, py - by * k, pz - bz * k) - (ra + (rb - ra) * k);
}
/** Two shapes grown into one, as flesh does. */
export function melt(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** Turns a shape given by distances into a smooth surface: one point for each cell that the surface crosses. */
export function surface(shape: (x: number, y: number, z: number) => number, low: P, high: P, step: number) {
  const [nx, ny, nz] = low.map((l, i) => Math.ceil((high[i] - l) / step) + 1);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const field = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) field[at(i, j, k)] = shape(low[0] + i * step, low[1] + j * step, low[2] + k * step);
  const own = new Int32Array(field.length).fill(-1);
  const [spots, normals, index]: number[][] = [[], [], []];
  const e = step * 0.5;
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let [n, sx, sy, sz] = [0, 0, 0, 0];
        for (let c = 0; c < 8; c++) {
          const from = [c & 1, (c >> 1) & 1, (c >> 2) & 1];
          for (let axis = 0; axis < 3; axis++) {
            if (from[axis]) continue;
            const to = [...from];
            to[axis] = 1;
            const a = field[at(i + from[0], j + from[1], k + from[2])];
            const b = field[at(i + to[0], j + to[1], k + to[2])];
            if (a < 0 === b < 0) continue;
            const t = a / (a - b);
            sx += from[0] + (to[0] - from[0]) * t;
            sy += from[1] + (to[1] - from[1]) * t;
            sz += from[2] + (to[2] - from[2]) * t;
            n++;
          }
        }
        if (!n) continue;
        const [x, y, z] = [low[0] + (i + sx / n) * step, low[1] + (j + sy / n) * step, low[2] + (k + sz / n) * step];
        own[at(i, j, k)] = spots.length / 3;
        spots.push(x, y, z);
        const g = [shape(x + e, y, z) - shape(x - e, y, z), shape(x, y + e, z) - shape(x, y - e, z), shape(x, y, z + e) - shape(x, y, z - e)];
        const l = Math.hypot(...g) || 1;
        normals.push(g[0] / l, g[1] / l, g[2] / l);
      }
  const strides = [1, nx, nx * ny];
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const here = at(i, j, k);
        for (let axis = 0; axis < 3; axis++) {
          const inside = field[here] < 0;
          if (inside === field[here + strides[axis]] < 0) continue;
          const [u, v] = [strides[(axis + 1) % 3], strides[(axis + 2) % 3]];
          const quad = [own[here], own[here - u], own[here - u - v], own[here - v]];
          if (quad.some((q) => q < 0)) continue;
          const [a, b, c, d] = inside ? quad : [quad[0], quad[3], quad[2], quad[1]];
          index.push(a, b, c, a, c, d);
        }
      }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(spots, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  g.setIndex(index);
  return g;
}
