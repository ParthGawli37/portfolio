import { useEffect, useRef, type ReactNode } from "react";
import { clipOf, fetchAhead, nearest, stillOf } from "./media";

export interface Shot {
  /** A new key begins the shot. */
  key: string;
  /** The way there, played once. */
  clip?: string;
  /** What goes on there, over and over. A picture of the same name stands in for it. */
  loop?: string;
  /** Filmed for the whole screen, with nothing more at the sides. */
  full?: boolean;
}
interface Props {
  shot: Shot;
  /** Nothing moves by itself: pictures instead of videos. */
  calm: boolean;
  /** The clip stands still for now. */
  paused?: boolean;
  /** The phone is still busy with something else, so a film would stutter: only its picture shows. */
  hold?: boolean;
  /** The visitor has arrived: the clip is over, or it could not be played. */
  onArrive: (played: boolean) => void;
  /** Seconds into the clip, and how long it is. */
  onTime?: (now: number, long: number) => void;
  /** What stands on the picture, and moves with it. */
  children?: ReactNode;
}

const wait = (ms: number) => new Promise<false>((done) => setTimeout(() => done(false), ms));
/** Longer than this nobody waits for a clip: then the picture comes instead. */
const PATIENCE = 2200;
/** The crash is loaded whole before it starts, so that it never stops halfway. After half a second its picture shows. */
const WHOLE = 25_000;
const SOON = 500;
const LOOK = 6;

/** The multiverse behind the words: one video at a time, each melting into the next. */
export default function Stage({ shot, calm, paused = false, hold = false, onArrive, onTime, children }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const running = useRef<HTMLVideoElement | null>(null);
  const latest = useRef({ onArrive, onTime });
  useEffect(() => void (latest.current = { onArrive, onTime }));

  useEffect(() => {
    const el = box.current!;
    let live = true;
    running.current = null;
    /** Puts a layer on top. What is under it goes once it covers everything, so that no phone has to play two videos for long. */
    const show = (layer: HTMLElement, ms: number) => {
      const below = [...el.children].filter((x) => x !== layer);
      layer.className = shot.full ? "pk-layer pk-full" : "pk-layer";
      el.append(layer);
      const drop = () =>
        below.forEach((x) => {
          if (x instanceof HTMLVideoElement) {
            x.pause();
            x.removeAttribute("src");
            x.load();
          }
          x.remove();
        });
      layer.animate({ opacity: [0, 1] }, { duration: ms, easing: "ease-out" }).finished.then(drop, drop);
    };
    const play = async (name: string, loop: boolean) => {
      const url = clipOf(name);
      if (!url) return null;
      const video = document.createElement("video");
      Object.assign(video, { muted: true, playsInline: true, loop, preload: "auto" });
      video.setAttribute("muted", "");
      video.setAttribute("playsinline", "");
      if (shot.full) fetchAhead(url);
      const start = async () => {
        video.src = await nearest(url);
        await video.play();
        return true;
      };
      const on = await Promise.race([start().catch(() => false), wait(loop ? 20_000 : shot.full ? WHOLE : PATIENCE)]);
      if (on && live) return video;
      video.removeAttribute("src");
      return null;
    };
    /** The picture of the place, if it is still wanted by the time it is there. */
    const picture = async (ms: number, wanted = () => true) => {
      if (!shot.loop || !stillOf(shot.loop)) return;
      const image = new Image();
      image.src = stillOf(shot.loop)!;
      await Promise.race([image.decode().catch(() => {}), wait(PATIENCE)]);
      if (live && wanted()) show(image, ms);
    };
    if (hold) {
      void picture(420);
      return () => void (live = false);
    }
    void (async () => {
      let begun = false;
      if (shot.full && !calm) setTimeout(() => live && !begun && !el.children.length && void picture(420, () => !begun), SOON);
      const video = !calm && shot.clip ? await play(shot.clip, false) : null;
      begun = true;
      if (!live) return;
      if (video) {
        running.current = video;
        show(video, 260);
        video.ontimeupdate = () => live && latest.current.onTime?.(video.currentTime, video.duration);
        await new Promise((done) => (video.onended = video.onerror = done));
      } else await picture(calm ? 1 : 420);
      if (!live) return;
      latest.current.onArrive(!!video);
      if (!shot.loop || calm || shot.loop === shot.clip) return;
      const loop = await play(shot.loop, true);
      if (loop && live) show(loop, 420);
    })();
    return () => void (live = false);
    // A shot is begun by its key alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shot.key, calm, hold]);
  useEffect(() => {
    if (paused) running.current?.pause();
    else if (running.current && !running.current.ended) void running.current.play().catch(() => {});
  }, [paused]);
  // Phones stop videos when the page is left, and do not always go on by themselves.
  useEffect(() => {
    const back = () => {
      if (!document.hidden && !paused) for (const v of box.current?.querySelectorAll("video") ?? []) if (!v.ended) void v.play().catch(() => {});
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [paused]);

  // A finger that moves sideways looks around.
  useEffect(() => {
    const el = root.current!;
    let pan = 0;
    let from: { id: number; x: number; y: number; pan: number; on: boolean } | null = null;
    el.style.setProperty("--pan", "0px");
    const limit = () => Math.max(0, (Math.max(el.clientHeight, el.clientWidth / 1.125) * 1.125 - el.clientWidth) / 2 - LOOK);
    const down = (e: PointerEvent) => {
      if (!e.isPrimary || (e.target instanceof Element && e.target.closest("input, dialog, .gd"))) return;
      from = { id: e.pointerId, x: e.clientX, y: e.clientY, pan, on: false };
    };
    const move = (e: PointerEvent) => {
      if (from?.id !== e.pointerId) return;
      const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
      if (!from.on && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) from.on = true;
      if (!from.on) return;
      pan = Math.max(-limit(), Math.min(limit(), from.pan + dx));
      el.style.setProperty("--pan", `${pan}px`);
    };
    const up = () => void (from = null);
    window.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [shot.key]);

  return (
    <div ref={root} className="pk-stage">
      <div ref={box} aria-hidden="true" />
      <div className="pk-layer pk-over">{children}</div>
    </div>
  );
}
