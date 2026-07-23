import { motion, useReducedMotion, type Variants } from "framer-motion";
import type { ReactNode } from "react";
import { EASE_OUT, REVEAL_VIEWPORT } from "../lib/motion";

interface RevealProps {
  children: ReactNode;
  /** Extra delay in seconds, useful for staggering siblings manually. */
  delay?: number;
  /** Vertical travel distance in px. */
  y?: number;
  /** Starting scale (1 = no scale animation). */
  scale?: number;
  className?: string;
  /** Fraction of the element that must be visible before it animates. Overrides the shared default. */
  amount?: number;
  as?: "div" | "section";
}

/**
 * Fades + slides + slightly scales content into view as it crosses roughly
 * the middle of the viewport, and replays every time the element re-enters
 * (scroll up, scroll back down — it animates again). Used for whole
 * sections as well as individual cards. Respects prefers-reduced-motion.
 */
export default function Reveal({
  children,
  delay = 0,
  y = 32,
  scale = 0.97,
  className,
  amount,
  as = "div",
}: RevealProps) {
  const reduceMotion = useReducedMotion();

  const variants: Variants = {
    hidden: reduceMotion ? { opacity: 1 } : { opacity: 0, y, scale },
    visible: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: { duration: 0.9, delay, ease: EASE_OUT },
    },
  };

  const MotionTag = as === "section" ? motion.section : motion.div;

  return (
    <MotionTag
      className={className}
      initial="hidden"
      whileInView="visible"
      viewport={{ ...REVEAL_VIEWPORT, amount: amount ?? REVEAL_VIEWPORT.amount }}
      variants={variants}
    >
      {children}
    </MotionTag>
  );
}
