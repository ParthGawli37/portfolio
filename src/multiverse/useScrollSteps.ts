import { useEffect, useRef } from "react";

/** A new step needs this long after the last one, so that one flick is one step. */
const PAUSE = 750;
/** A touchpad keeps sending for a while after the fingers leave. A gap this long means it has stopped. */
const LULL = 140;
const SWIPE = 48;

/** Whether something under the pointer still has content to scroll to in this direction. */
function canScroll(from: EventTarget | null, direction: number) {
  for (let el = from instanceof Element ? from : null; el; el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
    if (direction > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 1) return true;
  }
  return false;
}
const isInDialog = (target: EventTarget | null) => target instanceof Element && !!target.closest("dialog");

/** Turns the mouse wheel, a touchpad and swipes into single steps forward (1) and back (-1). */
export function useScrollSteps(onStep: (by: 1 | -1) => void) {
  const latest = useRef(onStep);
  useEffect(() => void (latest.current = onStep));

  useEffect(() => {
    let stepped = -Infinity;
    let heard = -Infinity;
    let gathered = 0;
    let strength = 0;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || isInDialog(e.target)) return;
      const delta = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
      // When it happened, not when a busy page got round to it.
      const now = e.timeStamp;
      const quiet = now - heard > LULL;
      const harder = Math.abs(delta) > strength * 1.6 + 6;
      heard = now;
      strength = Math.abs(delta);
      if (!delta) return;
      if (canScroll(e.target, delta)) {
        // Reaching the end of a text does not also leave it.
        stepped = now - PAUSE / 2;
        gathered = 0;
        return;
      }
      if (now - stepped < PAUSE) return;
      if (quiet || Math.sign(delta) !== Math.sign(gathered)) gathered = 0;
      else if (gathered === 0 && !harder && now - stepped < PAUSE * 2.5) return;
      gathered += delta;
      if (Math.abs(gathered) < 40) return;
      stepped = now;
      latest.current(gathered > 0 ? 1 : -1);
      gathered = 0;
    };

    let touch: { x: number; y: number; id: number; up: boolean; down: boolean } | null = null;
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      const steering = e.target instanceof Element && !!e.target.closest(".mv-stick");
      touch = e.touches.length > 1 || steering || isInDialog(e.target) ? null : { x: t.clientX, y: t.clientY, id: t.identifier, down: canScroll(e.target, 1), up: canScroll(e.target, -1) };
    };
    const onEnd = (e: TouchEvent) => {
      const t = [...e.changedTouches].find((c) => c.identifier === touch?.id);
      if (!t || !touch) return;
      const [dx, dy] = [t.clientX - touch.x, t.clientY - touch.y];
      const { up, down } = touch;
      touch = null;
      if (Math.abs(dy) < SWIPE || Math.abs(dy) < Math.abs(dx) * 1.2) return;
      if (dy < 0 ? !down : !up) latest.current(dy < 0 ? 1 : -1);
    };
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchend", onEnd);
    };
  }, []);
}
