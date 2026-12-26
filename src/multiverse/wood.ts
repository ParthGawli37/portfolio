import * as THREE from "three";

const { lerp } = THREE.MathUtils;

/** A length of wood along a curve, thick and thin where the widths say. Its uv.x runs from `from` to `to`. */
export function wood(points: THREE.Vector3[], widths: number[], steps: number, sides: number, from = 0, to = 1) {
  const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
  const frames = curve.computeFrenetFrames(steps, false);
  const spots: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const at = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    curve.getPointAt(u, at);
    const w = u * (widths.length - 1);
    const k = Math.min(widths.length - 2, Math.floor(w));
    const wide = lerp(widths[k], widths[k + 1], w - k);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const r = wide * (1 + 0.13 * Math.sin(a * 3 + u * 19) + 0.08 * Math.sin(a * 2 - u * 43));
      const [c, s] = [Math.cos(a) * r, Math.sin(a) * r];
      const [n, b] = [frames.normals[i], frames.binormals[i]];
      spots.push(at.x + n.x * c + b.x * s, at.y + n.y * c + b.y * s, at.z + n.z * c + b.z * s);
      uvs.push(lerp(from, to, u), j / sides);
      if (i < steps && j < sides) {
        const p = i * (sides + 1) + j;
        index.push(p, p + 1, p + sides + 1, p + 1, p + sides + 2, p + sides + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(spots, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return { geometry: g, curve };
}
