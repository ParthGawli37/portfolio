/** What her face shows, drawn on the glass of the visor. Lengths are shares of half the visor's width, y points up. */
export type Mood = "happy" | "calm" | "listen" | "think" | "wide" | "sorry";

const LIGHT = "#ffc56c";
const INK = "#2b1408";

interface Look {
  /** 0 is a smiling arc, 1 an open eye. */
  open: number;
  height: number;
  gaze: [number, number];
  smile: number;
}
const LOOKS: Record<Mood, Look> = {
  happy: { open: 0, height: 0.2, gaze: [0, 0], smile: 1 },
  calm: { open: 1, height: 0.19, gaze: [-0.01, 0], smile: 0.8 },
  listen: { open: 1, height: 0.21, gaze: [-0.045, -0.02], smile: 0.5 },
  think: { open: 1, height: 0.18, gaze: [0.03, 0.055], smile: 0.1 },
  wide: { open: 1, height: 0.25, gaze: [0, 0], smile: 0.9 },
  sorry: { open: 1, height: 0.15, gaze: [0, -0.04], smile: -0.5 },
};

/**
 * One picture of the face. `place` holds, for each eye and the mouth, where it is and
 * which way right and up go on the turned glass; `scale` turns its pixels into the canvas's.
 */
export function drawFace(ctx: CanvasRenderingContext2D, place: number[], scale: number, mood: Mood, blink: number, mouth: number) {
  const look = LOOKS[mood];
  const onto = (i: number) => {
    const [x, y, rx, ry, ux, uy] = place.slice(i * 6, i * 6 + 6).map((v) => v * scale);
    ctx.setTransform(rx, ry, ux, uy, x, y);
  };
  ctx.save();
  ctx.lineCap = ctx.lineJoin = "round";
  for (const side of [-1, 1]) {
    onto(side < 0 ? 0 : 1);
    ctx.scale(side, 1);
    ctx.fillStyle = "rgb(224 70 70 / 0.42)";
    ctx.beginPath();
    ctx.ellipse(0.17, -0.27, 0.11, 0.05, 0, 0, 7);
    ctx.fill();
    ctx.strokeStyle = ctx.fillStyle = LIGHT;
    if (!look.open) {
      ctx.lineWidth = 0.075;
      ctx.beginPath();
      ctx.moveTo(-0.16, -0.09);
      ctx.quadraticCurveTo(0, 0.27, 0.16, -0.09);
      ctx.stroke();
    } else {
      const height = Math.max(0.022, look.height * (1 - blink));
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.145, height, 0, 0, 7);
      ctx.fill();
      if (height > 0.08) {
        ctx.save();
        ctx.clip();
        ctx.scale(side, 1);
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.ellipse(look.gaze[0], look.gaze[1] - 0.01, 0.088, look.height * 0.68, 0, 0, 7);
        ctx.fill();
        ctx.fillStyle = "#fff6e2";
        ctx.beginPath();
        ctx.ellipse(look.gaze[0] - 0.035, look.gaze[1] + 0.06, 0.032, 0.036, 0, 0, 7);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.lineWidth = 0.032;
    ctx.beginPath();
    ctx.moveTo(0.15, 0.11);
    ctx.lineTo(0.235, 0.165);
    ctx.moveTo(0.18, 0.02);
    ctx.lineTo(0.265, 0.045);
    ctx.stroke();
  }
  onto(2);
  ctx.strokeStyle = LIGHT;
  if (mouth > 0.08) {
    const drop = 0.06 + mouth * 0.17;
    ctx.fillStyle = "#c4473a";
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    ctx.moveTo(-0.115, 0.01);
    ctx.quadraticCurveTo(0, -0.02, 0.115, 0.01);
    ctx.quadraticCurveTo(0.08, -drop * 1.5, 0, -drop * 1.5);
    ctx.quadraticCurveTo(-0.08, -drop * 1.5, -0.115, 0.01);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.lineWidth = 0.038;
    ctx.beginPath();
    ctx.moveTo(-0.12, 0.02 * look.smile);
    ctx.quadraticCurveTo(0, -0.1 * look.smile, 0.12, 0.02 * look.smile);
    ctx.stroke();
  }
  ctx.restore();
}
