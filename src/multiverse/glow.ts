import * as THREE from "three";
import { ATRIUM, FLOOR, LONG, RECEPTION, SIDE, SIDES, type RoomId } from "./plan";

/** A lamp of the facility. It only lights the room it hangs in. */
export interface Lamp {
  room: RoomId;
  at: THREE.Vector3;
  color: readonly [number, number, number];
  power: number;
}

const LOW = new THREE.Vector3(-32, -0.4, -LONG - 1.6);
const SIZE = new THREE.Vector3(64, ATRIUM.high + 0.8, LONG + 1.6);

/** Which room a place is in, and how far its closest wall is. */
function roomAt(x: number, y: number, z: number): { room: RoomId; wall: number } {
  const level = Math.min(2, Math.max(0, Math.floor(y / FLOOR)));
  if (Math.abs(x) > 13.4) {
    const side = SIDES.find((s) => s.level === level && s.side === Math.sign(x))!;
    return { room: side.id, wall: Math.min(SIDE.half - Math.abs(z - ATRIUM.z), Math.abs(x) - SIDE.from, SIDE.from + SIDE.deep - Math.abs(x)) };
  }
  if (z > -20.5 && y < FLOOR) return { room: "reception", wall: z < -18.4 ? 1.2 : RECEPTION.r - Math.hypot(x, z - RECEPTION.z) };
  return { room: "atrium", wall: ATRIUM.r - Math.hypot(x, z - ATRIUM.z) };
}

/**
 * The light of all lamps, worked out once for a grid of places indoors. However many lamps
 * there are, a wall or a person then needs just two looks into it: how much light of which
 * colour, and from where.
 */
export function createGlow(small: boolean) {
  const cell = small ? 1 : 0.72;
  const [w, h, d] = [Math.ceil(SIZE.x / cell), Math.ceil(SIZE.y / cell), Math.ceil(SIZE.z / cell)];
  const make = () => {
    const t = new THREE.Data3DTexture(new Uint16Array(w * h * d * 4), w, h, d);
    t.format = THREE.RGBAFormat;
    t.type = THREE.HalfFloatType;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.unpackAlignment = 1;
    return t;
  };
  const [glow, aim] = [make(), make()];
  const half = THREE.DataUtils.toHalfFloat;
  return {
    uniforms: { glow: { value: glow }, aim: { value: aim }, low: { value: LOW }, span: { value: SIZE } },
    shine(lamps: Lamp[], fill: Record<RoomId, readonly [number, number, number]>) {
      const by = new Map<RoomId, Lamp[]>();
      for (const l of lamps) by.set(l.room, [...(by.get(l.room) ?? []), l]);
      const [a, b] = [glow.image.data as unknown as Uint16Array, aim.image.data as unknown as Uint16Array];
      let i = 0;
      for (let k = 0; k < d; k++)
        for (let j = 0; j < h; j++)
          for (let n = 0; n < w; n++, i += 4) {
            const x = LOW.x + ((n + 0.5) / w) * SIZE.x;
            const y = LOW.y + ((j + 0.5) / h) * SIZE.y;
            const z = LOW.z + ((k + 0.5) / d) * SIZE.z;
            const { room, wall } = roomAt(x, y, z);
            let [r, g, bl] = fill[room];
            let [dx, dy, dz, all] = [0, 0, 0, 0];
            for (const l of by.get(room) ?? []) {
              const [ax, ay, az] = [l.at.x - x, l.at.y - y, l.at.z - z];
              const far = ax * ax + ay * ay + az * az;
              if (far > 400) continue;
              const p = (l.power / (1.6 + far)) * (1 - far / 400);
              r += l.color[0] * p;
              g += l.color[1] * p;
              bl += l.color[2] * p;
              const q = p / Math.sqrt(far + 0.05);
              dx += ax * q;
              dy += ay * q;
              dz += az * q;
              all += p;
            }
            // How much of the light comes from one side. The rest comes from everywhere.
            const one = 1 / (all + (fill[room][0] + fill[room][1] + fill[room][2]) * 0.5 + 1e-4);
            a[i] = half(Math.min(r, 40));
            a[i + 1] = half(Math.min(g, 40));
            a[i + 2] = half(Math.min(bl, 40));
            a[i + 3] = half(Math.min(3, Math.max(0, wall)));
            b[i] = half(dx * one);
            b[i + 1] = half(dy * one);
            b[i + 2] = half(dz * one);
          }
      glow.needsUpdate = aim.needsUpdate = true;
    },
    dispose() {
      glow.dispose();
      aim.dispose();
    },
  };
}
