import * as THREE from "three";

const [W, H] = [512, 716];
const INK = { night: "#1d1410", orange: "#c8501e", mustard: "#dca03a", cream: "#ecdcbc", rust: "#7c2c14", teal: "#2f5f5c" };

/** House rules of a tester, drawn as posters: large flat shapes and few words. */
const DESIGNS: { words: string[]; paper: string; draw: (pen: CanvasRenderingContext2D) => void }[] = [
  {
    words: ["Look", "twice"],
    paper: INK.orange,
    draw(pen) {
      for (const [r, ink] of [[190, INK.cream], [150, INK.night], [104, INK.mustard], [52, INK.night]] as const) disc(pen, W / 2, 260, r, ink);
      star(pen, W / 2, 260, 44, INK.cream);
    },
  },
  {
    words: ["Break it", "first"],
    paper: INK.cream,
    draw(pen) {
      pen.fillStyle = INK.rust;
      pen.fillRect(96, 90, 320, 320);
      pen.fillStyle = INK.cream;
      poly(pen, [[270, 80], [232, 210], [290, 236], [214, 420], [250, 420], [330, 226], [274, 200], [312, 80]]);
      disc(pen, 160, 150, 26, INK.mustard);
    },
  },
  {
    words: ["Read", "the log"],
    paper: INK.night,
    draw(pen) {
      for (let i = 0; i < 9; i++) {
        pen.fillStyle = [INK.mustard, INK.orange, INK.cream][i % 3];
        pen.fillRect(80, 80 + i * 40, 130 + ((i * 97) % 220), 20);
      }
      disc(pen, 400, 370, 38, INK.orange);
    },
  },
  {
    words: ["Small steps,", "all green"],
    paper: INK.teal,
    draw(pen) {
      for (let i = 0; i < 6; i++) {
        pen.fillStyle = i % 2 ? INK.mustard : INK.cream;
        pen.fillRect(72 + i * 62, 390 - i * 54, 62, 40 + i * 54);
      }
      star(pen, 412, 92, 52, INK.orange);
    },
  },
  {
    words: ["Trust,", "then test"],
    paper: INK.mustard,
    draw(pen) {
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        pen.fillStyle = i % 2 ? INK.rust : INK.orange;
        poly(pen, [[W / 2, 255], [W / 2 + Math.cos(a) * 205, 255 + Math.sin(a) * 205], [W / 2 + Math.cos(a + 0.262) * 205, 255 + Math.sin(a + 0.262) * 205]]);
      }
      disc(pen, W / 2, 255, 92, INK.cream);
      pen.strokeStyle = INK.night;
      pen.lineWidth = 24;
      pen.beginPath();
      pen.moveTo(212, 258);
      pen.lineTo(246, 292);
      pen.lineTo(306, 218);
      pen.stroke();
    },
  },
  {
    words: ["Leave it", "better"],
    paper: INK.rust,
    draw(pen) {
      for (let i = 0; i < 5; i++) disc(pen, W / 2, 420, 330 - i * 62, [INK.orange, INK.mustard, INK.cream, INK.teal, INK.night][i], Math.PI);
    },
  },
];

function disc(pen: CanvasRenderingContext2D, x: number, y: number, r: number, ink: string, from = 0) {
  pen.fillStyle = ink;
  pen.beginPath();
  pen.arc(x, y, r, from, Math.PI * 2);
  pen.fill();
}
function poly(pen: CanvasRenderingContext2D, points: number[][]) {
  pen.beginPath();
  points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)));
  pen.fill();
}
function star(pen: CanvasRenderingContext2D, x: number, y: number, r: number, ink: string) {
  pen.fillStyle = ink;
  poly(pen, Array.from({ length: 8 }, (_, i) => [x + Math.sin((i * Math.PI) / 4) * (i % 2 ? r * 0.18 : r), y - Math.cos((i * Math.PI) / 4) * (i % 2 ? r * 0.18 : r)]));
}

export function posterOf(i: number) {
  const { words, paper, draw } = DESIGNS[i % DESIGNS.length];
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const pen = c.getContext("2d")!;
  pen.fillStyle = paper;
  pen.fillRect(0, 0, W, H);
  draw(pen);
  pen.fillStyle = paper === INK.cream || paper === INK.mustard ? INK.night : INK.cream;
  pen.font = "800 84px Saira, sans-serif";
  words.forEach((line, n) => pen.fillText(line, 44, 560 + n * 86, W - 88));
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
