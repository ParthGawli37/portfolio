import * as THREE from "three";
import type { PortfolioData } from "../types/portfolio";
import { METAL, PLASTER, WALNUT, type createBronze } from "./bronze";

type Bronze = ReturnType<typeof createBronze>;
/** What is written on the things that lie around: only what the resume says. */
export interface Papers {
  files: string[];
  report: { title: string; lines: string[] };
  checks: string[];
}
export const papersOf = (data: PortfolioData): Papers => ({
  files: data.projects.slice(0, 3).map((p) => p.title.replace(/ (Hybrid )?Automation Framework$/, "")),
  report: { title: data.projects[0].title, lines: [...data.projects[0].stats.map((s) => `${s.label}: ${s.value}`), data.projects[0].technologies.slice(0, 3).join(", ")] },
  checks: (data.skills.categories.find((c) => /design/i.test(c.name))?.items ?? []).slice(0, 5),
});

const GOLD = 0xc8944c;
const PAPER = "#e9dcc0";
const INK = "#2a1c12";

/** A sheet of paper with words on it, lying face up. */
function paper(bronze: Bronze, w: number, d: number, draw: (pen: CanvasRenderingContext2D, wide: number, high: number) => void, ground = PAPER) {
  const c = document.createElement("canvas");
  c.width = 420;
  c.height = Math.round((420 * d) / w);
  const pen = c.getContext("2d")!;
  pen.fillStyle = ground;
  pen.fillRect(0, 0, c.width, c.height);
  pen.fillStyle = INK;
  draw(pen, c.width, c.height);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), bronze.material({ map, metalness: 0, roughness: 0.8 }, false, false));
  mesh.receiveShadow = true;
  return mesh;
}
/** Writes a text over as many lines as it needs and returns where the next one starts. */
function write(pen: CanvasRenderingContext2D, text: string, x: number, y: number, wide: number, high: number) {
  let line = "";
  for (const word of text.split(" ")) {
    if (line && pen.measureText(`${line} ${word}`).width > wide) {
      pen.fillText(line, x, y);
      y += high;
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  pen.fillText(line, x, y);
  return y + high;
}

/** A table someone has just left: case files, a stamped test report, a checklist, a mug and a lamp. Its top is at height 0. */
export function deskLoad(bronze: Bronze, papers: Papers, lamp: boolean) {
  const group = new THREE.Group();
  const parts = bronze.joiner();
  const lay = (mesh: THREE.Object3D, x: number, y: number, z: number, turn: number) => {
    mesh.position.set(x, y, z);
    mesh.rotation.y = turn;
    group.add(mesh);
  };
  // Case files, the top one readable
  papers.files.forEach((name, i) => {
    const y = 0.02 + (papers.files.length - 1 - i) * 0.05;
    const turn = [0.12, -0.08, 0.2][i];
    const tint = [0xb98a4e, 0xa85a2a, 0x8f7a55][i];
    const card = new THREE.BoxGeometry(0.62, 0.035, 0.8).rotateY(turn).translate(-0.95, y, 0.02);
    parts.add(card, tint, PLASTER);
    if (i) return;
    const front = paper(
      bronze,
      0.6,
      0.78,
      (pen, w, h) => {
        pen.strokeStyle = INK;
        pen.lineWidth = 3;
        pen.strokeRect(40, 60, w - 80, 190);
        pen.font = "600 30px Saira, sans-serif";
        pen.fillText("Case file", 62, 108);
        pen.font = "800 58px Saira, sans-serif";
        write(pen, name, 62, 168, w - 120, 54);
        pen.fillStyle = "#8c2c10";
        pen.fillRect(40, h - 110, w - 80, 22);
      },
      "#c0935a",
    );
    lay(front, -0.95, y + 0.02, 0.02, turn);
  });
  // The report, with a stamp across its corner
  lay(
    paper(bronze, 0.62, 0.86, (pen, w, h) => {
      pen.font = "800 54px Saira, sans-serif";
      pen.fillText("Test report", 34, 82);
      pen.font = "600 28px Saira, sans-serif";
      let y = write(pen, papers.report.title, 34, 132, w - 68, 34) + 18;
      pen.fillRect(34, y - 26, w - 68, 3);
      pen.font = "500 27px Saira, sans-serif";
      for (const l of papers.report.lines) y = write(pen, l, 34, y + 16, w - 68, 34);
      pen.translate(w * 0.56, h * 0.82);
      pen.rotate(-0.2);
      pen.strokeStyle = pen.fillStyle = "#b03a14";
      pen.lineWidth = 7;
      pen.strokeRect(-150, -46, 300, 84);
      pen.font = "800 62px Saira, sans-serif";
      pen.textAlign = "center";
      pen.fillText("Checked", 0, 20);
    }),
    -0.15,
    0.012,
    0.08,
    -0.1,
  );
  // The checklist
  lay(
    paper(bronze, 0.52, 0.7, (pen, w) => {
      pen.font = "800 50px Saira, sans-serif";
      pen.fillText("Before it ships", 30, 74, w - 60);
      pen.font = "500 27px Saira, sans-serif";
      papers.checks.forEach((c, i) => {
        const y = 140 + i * 78;
        pen.strokeStyle = INK;
        pen.lineWidth = 4;
        pen.strokeRect(32, y - 26, 32, 32);
        pen.strokeStyle = "#b03a14";
        pen.lineWidth = 7;
        pen.beginPath();
        pen.moveTo(38, y - 12);
        pen.lineTo(48, y);
        pen.lineTo(72, y - 34);
        pen.stroke();
        write(pen, c, 86, y, w - 110, 30);
      });
    }),
    0.55,
    0.014,
    0.1,
    0.16,
  );
  parts.add(new THREE.CylinderGeometry(0.016, 0.016, 0.5, 8).rotateZ(Math.PI / 2).rotateY(0.7).translate(0.62, 0.035, 0.3), 0xb8461a, PLASTER);
  // A mug of tea
  const [mx, mz] = [1.08, 0.2];
  parts.add(
    new THREE.LatheGeometry([[0, 0.012], [0.105, 0.012], [0.12, 0.03], [0.12, 0.25], [0.108, 0.25], [0.104, 0.05], [0, 0.05]].map(([x, y]) => new THREE.Vector2(x, y)), 28).translate(mx, 0, mz),
    0xb8461a,
    WALNUT,
  );
  parts.add(new THREE.TorusGeometry(0.07, 0.018, 8, 20, Math.PI).rotateZ(-Math.PI / 2).translate(mx + 0.115, 0.14, mz), 0xb8461a, WALNUT);
  parts.add(new THREE.CircleGeometry(0.106, 24).rotateX(-Math.PI / 2).translate(mx, 0.215, mz), 0x2a1006, WALNUT);
  if (lamp) {
    // A mushroom lamp: brass foot, opal shade
    const [x, z] = [1.4, -0.32];
    parts.add(new THREE.CylinderGeometry(0.17, 0.2, 0.05, 32).translate(x, 0.025, z), GOLD, METAL);
    parts.rod(0.024, 0.62, x, 0.33, z, "y", GOLD);
    const shade = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.78, 1),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.15, 0.55), side: THREE.DoubleSide }),
    );
    shade.position.set(x, 0.6, z);
    group.add(shade);
    // What the lamp throws on the table
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 1.9).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `varying vec2 at; void main() { at = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying vec2 at; void main() { float d = length(at); gl_FragColor = vec4(vec3(1.0, 0.62, 0.3) * 0.32 * pow(max(0.0, 1.0 - d), 1.7), 1.0); }`,
      }),
    );
    pool.position.set(0.7, 0.05, 0);
    group.add(pool);
  }
  group.add(parts.mesh());
  return group;
}
