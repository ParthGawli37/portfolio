import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { PLASTER, WORN, type createBronze } from "./bronze";

/** One true thing about the work: a figure, or a few bars. */
export interface Reading {
  title: string;
  value?: string;
  bars?: { name: string; share: number }[];
}

const GRID = 5;
const CELL = [256, 200];
const INKS = ["#ffb457", "#ff6a3a", "#ffd98a", "#7fd6cf"];

/** All the pictures of the monitors, drawn side by side on one sheet. */
function paint(readings: Reading[]) {
  const c = document.createElement("canvas");
  c.width = GRID * CELL[0];
  c.height = 4 * CELL[1];
  const pen = c.getContext("2d")!;
  for (let i = 0; i < 18; i++) {
    const [w, h] = CELL;
    const ink = INKS[(i * 3) % INKS.length];
    pen.save();
    pen.translate((i % GRID) * w, Math.floor(i / GRID) * h);
    pen.beginPath();
    pen.rect(0, 0, w, h);
    pen.clip();
    pen.fillStyle = i % 4 === 1 ? "#4a1108" : "#170c08";
    pen.fillRect(0, 0, w, h);
    pen.fillStyle = pen.strokeStyle = ink;
    const r = readings[i];
    if (r) {
      pen.font = "600 24px Saira, sans-serif";
      pen.fillText(r.title, 24, 44, w - 48);
      if (r.value) {
        let size = 92;
        do pen.font = `800 ${(size -= 4)}px Saira, sans-serif`;
        while (pen.measureText(r.value).width > w - 48 && size > 30);
        pen.fillText(r.value, 24, 144);
      }
      r.bars?.slice(0, 4).forEach((b, n) => {
        pen.globalAlpha = 1 - n * 0.17;
        pen.fillRect(24, 62 + n * 31, Math.max(6, b.share * (w - 48)), 7);
        pen.font = "500 17px Saira, sans-serif";
        pen.fillText(b.name, 24, 87 + n * 31, w - 48);
      });
    } else {
      // The rest watch and wait: a wave, a dial or a star.
      pen.lineWidth = 4;
      pen.beginPath();
      if (i % 3 === 0) for (let x = 0; x <= w; x += 4) pen.lineTo(x, h / 2 + Math.sin(x * 0.05 + i) * 34 * Math.sin(x * 0.012));
      else if (i % 3 === 1) for (const q of [70, 48, 24]) {
        pen.moveTo(w / 2 + q, h / 2);
        pen.arc(w / 2, h / 2, q, 0, Math.PI * 1.6);
      }
      else for (let n = 0; n < 9; n++) pen.lineTo(w / 2 + Math.sin((n * Math.PI) / 4) * (n % 2 ? 13 : 72), h / 2 - Math.cos((n * Math.PI) / 4) * (n % 2 ? 13 : 72));
      pen.stroke();
    }
    pen.restore();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = false;
  map.minFilter = THREE.LinearFilter;
  return map;
}

/** Picture tubes in round-shouldered cases. They sleep until someone comes near. */
export function createMonitors(readings: Reading[], time: THREE.IUniform<number>) {
  const uniforms = { time, sheet: { value: paint(readings) }, awake: { value: 0 } };
  const glass = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `attribute float id; varying vec2 at; varying float which; void main() { at = uv; which = id; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 at; varying float which; uniform sampler2D sheet; uniform float time; uniform float awake;
      void main() {
        vec2 q = at * 2.0 - 1.0;
        if (pow(abs(q.x), 5.0) + pow(abs(q.y), 5.0) > 1.0) discard;
        // Each wakes at its own moment, opening from a bright line.
        float on = clamp(awake * 2.6 - fract(which * 0.618) * 1.6, 0.0, 1.0);
        float open = smoothstep(0.0, 0.7, on);
        vec2 p = 0.5 + q * (1.0 + 0.07 * dot(q, q)) * 0.47;
        p.y = 0.5 + (p.y - 0.5) / max(0.02, open);
        float row = floor(which / ${GRID}.0 + 0.01);
        vec2 uv = (vec2(which - row * ${GRID}.0, 3.0 - row) + clamp(p, 0.01, 0.99)) / vec2(${GRID}.0, 4.0);
        vec3 c = texture2D(sheet, uv).rgb * step(abs(p.y - 0.5), 0.49);
        c *= 1.5 * (0.86 + 0.14 * sin(at.y * 260.0)) * (0.94 + 0.06 * sin(time * 9.0 + which * 3.0));
        c += vec3(1.0, 0.75, 0.5) * 0.1 * smoothstep(0.06, 0.0, abs(fract(at.y + time * 0.13 + which * 0.3) - 0.5));
        c += vec3(1.0, 0.85, 0.7) * (1.0 - open) * on * 3.0 * smoothstep(0.08, 0.0, abs(q.y));
        c *= smoothstep(2.1, 0.6, dot(q, q)) * step(0.001, on);
        gl_FragColor = vec4(c + vec3(0.02, 0.014, 0.01) + 0.05 * smoothstep(0.5, 0.0, length(q - vec2(-0.5, 0.6))), 1.0);
      }`,
  });
  const faces: THREE.BufferGeometry[] = [];
  return {
    /** Nine monitors, three by three, on a wall that `cases` is part of. */
    wall(group: THREE.Group, cases: ReturnType<ReturnType<typeof createBronze>["joiner"]>, first: number, tint: number) {
      const mine: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 9; i++) {
        const x = ((i % 3) - 1) * 2.05;
        const y = 6.2 - Math.floor(i / 3) * 1.72;
        cases.box(1.86, 1.52, 0.5, x, y, 0.1, tint, PLASTER, 0.22);
        cases.box(1.62, 1.28, 0.1, x, y, 0.34, 0x15100c, WORN, 0.05);
        const face = new THREE.PlaneGeometry(1.56, 1.22).translate(x, y, 0.402);
        face.setAttribute("id", new THREE.BufferAttribute(new Float32Array(4).fill(first + i), 1));
        mine.push(face);
      }
      const mesh = new THREE.Mesh(mergeGeometries(mine), glass);
      mine.forEach((g) => g.dispose());
      faces.push(mesh.geometry);
      group.add(mesh);
    },
    update(dt: number, calm: boolean, near: boolean) {
      uniforms.awake.value = calm ? 1 : THREE.MathUtils.clamp(uniforms.awake.value + (near ? dt / 2.4 : -dt), 0, 1);
    },
    dispose() {
      uniforms.sheet.value.dispose();
      glass.dispose();
      faces.forEach((g) => g.dispose());
    },
  };
}
