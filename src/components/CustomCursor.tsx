import { useEffect, useState } from "react";
import { motion, useMotionValue, useSpring } from "framer-motion";
import { cursorController } from "../lib/cursorController";
import { EASE_OUT } from "../lib/motion";

const RING_SIZE = 26;

/**
 * A minimal, premium cursor replacement: a single outlined ring that lags
 * gently behind the real pointer via a spring. It reads position (and
 * hover intent) from `cursorController` — the same shared state the Hero
 * background reads — so the ring, the dot "magnetic field", and the hover
 * reaction are always in sync, and any of them can later be driven by
 * something other than a real mouse (Aura) without touching this component.
 *
 * No blur, no glow — just a ring that scales up and softly fills when it
 * crosses a link, button, or card (via `data-cursor-hover` / the built-in
 * interactive selector in cursorController). Disabled on touch/coarse
 * pointer devices and under prefers-reduced-motion, where the native
 * cursor (or no cursor, on touch) is left alone.
 */
export default function CustomCursor() {
  const mvX = useMotionValue(-100);
  const mvY = useMotionValue(-100);
  const springX = useSpring(mvX, { stiffness: 340, damping: 32, mass: 0.4 });
  const springY = useSpring(mvY, { stiffness: 340, damping: 32, mass: 0.4 });
  const [enabled, setEnabled] = useState(false);
  const [hovering, setHovering] = useState(false);

  useEffect(() => {
    const hasFinePointer = window.matchMedia("(pointer: fine)").matches;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!hasFinePointer || reduceMotion) return;

    setEnabled(true);
    document.body.classList.add("custom-cursor-active");

    const unsubscribe = cursorController.subscribe((state) => {
      if (state.isPointer) {
        mvX.set(state.x);
        mvY.set(state.y);
      }
      setHovering(state.hovering);
    });

    return () => {
      unsubscribe();
      document.body.classList.remove("custom-cursor-active");
      setEnabled(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!enabled) return null;

  return (
    <motion.div
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-[100] rounded-full border"
      style={{
        x: springX,
        y: springY,
        translateX: "-50%",
        translateY: "-50%",
        width: RING_SIZE,
        height: RING_SIZE,
        borderColor: "var(--color-pass)",
        borderWidth: 1.5,
        mixBlendMode: "difference",
      }}
      initial={false}
      animate={{
        scale: hovering ? 1.7 : 1,
        backgroundColor: hovering ? "rgba(74, 222, 128, 0.18)" : "rgba(74, 222, 128, 0)",
      }}
      transition={{ duration: 0.35, ease: EASE_OUT }}
    />
  );
}
