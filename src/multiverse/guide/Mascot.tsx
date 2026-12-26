import { useEffect, useRef } from "react";
import { drawFace, type Mood } from "./face";
import frames from "./frames.json";
import sheetUrl from "./guide.webp";

export type Pose = "rest" | "wave" | "point";

/** Which pictures of the sheet belong to which movement. */
const REST = [0, 32];
const LIFT: Record<"wave" | "point", { up: [number, number]; keep: [number, number] }> = {
  wave: { up: [32, 37], keep: [37, 51] },
  point: { up: [51, 56], keep: [56, 72] },
};
const RATE = 11;
const range = ([from, to]: number[]) => Array.from({ length: to - from }, (_, i) => from + i);

let sheet: Promise<HTMLImageElement> | null = null;
const loadSheet = () =>
  (sheet ??= (async () => {
    const image = new Image();
    image.src = sheetUrl;
    await image.decode();
    return image;
  })());

interface Props {
  pose: Pose;
  mood: Mood;
  /** How loud she is speaking right now, 0 to 1. */
  level: () => number;
  calm: boolean;
}

/** The guide herself. Her body is a set of pictures, her face is drawn live. */
export default function Mascot({ pose, mood, level, calm }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const want = useRef({ pose, mood, level });
  want.current = { pose, mood, level };
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let image: HTMLImageElement | null = null;
    let live = true;
    let raf = 0;
    let doing: Pose = "rest";
    let queue = range(REST);
    let from = 0;
    let to = 1;
    let between = 0;
    let last = performance.now();
    let drawn = 0;
    let mouth = 0;
    let blinkAt = last + 2500;
    loadSheet().then(
      (made) => {
        if (!live) return;
        image = made;
        canvas.dataset.ready = "";
      },
      () => {},
    );

    /** The next picture: movements are played to their end before another begins. */
    const next = () => {
      const asked = want.current.pose;
      if (asked !== doing) {
        const down = doing === "rest" ? [] : range(LIFT[doing].up).reverse();
        const up = asked === "rest" ? [] : range(LIFT[asked].up);
        queue = [...down, ...up];
        doing = asked;
      }
      if (!queue.length) queue = range(doing === "rest" ? REST : LIFT[doing].keep);
      return queue.shift()!;
    };
    const cell = (i: number) => ctx.drawImage(image!, (i % frames.columns) * frames.w, Math.floor(i / frames.columns) * frames.h, frames.w, frames.h, 0, 0, canvas.width, canvas.height);

    const draw = (time: number) => {
      raf = requestAnimationFrame(draw);
      if (!image || time - drawn < (calm ? 200 : 30)) return;
      drawn = time;
      const seconds = Math.min(0.1, (time - last) / 1000);
      last = time;
      const width = Math.round(Math.min(frames.w, canvas.clientWidth * devicePixelRatio));
      const height = Math.round((width * frames.h) / frames.w);
      if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
      if (!calm) {
        between += seconds * RATE;
        while (between >= 1) {
          between -= 1;
          from = to;
          to = next();
        }
      }
      if (time > blinkAt + 170) blinkAt = time + 1800 + Math.random() * 3200;
      const blink = calm ? 0 : Math.max(0, 1 - Math.abs(time - blinkAt - 85) / 85);
      const loud = calm ? 0 : want.current.level();
      mouth += (loud - mouth) * (loud > mouth ? 0.7 : 0.4);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      // Two pictures shared out exactly, so that she never turns see-through on the way.
      ctx.globalAlpha = 1 - between;
      cell(from);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = between;
      cell(to);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      const place = frames.faces[from].map((v, i) => v + (frames.faces[to][i] - v) * between);
      drawFace(ctx, place, width / frames.w, want.current.mood, blink, mouth);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      live = false;
      cancelAnimationFrame(raf);
    };
  }, [calm]);
  return <canvas ref={canvasRef} className="gd-body" width={frames.w} height={frames.h} aria-hidden="true" />;
}
