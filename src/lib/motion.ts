import type { Variants, UseInViewOptions } from "framer-motion";

/** Standard "ease out expo"-ish curve used for every reveal/hover animation on the site. */
export const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];

/**
 * Shared scroll-trigger config for every `whileInView` animation on the
 * site. `margin` shrinks the effective viewport from the bottom, so
 * elements start revealing once they cross roughly the vertical middle of
 * the screen, not only once fully on screen. `once: false` means sections
 * replay their reveal every time they re-enter view (scroll away and back,
 * and it animates again).
 */
export const REVEAL_VIEWPORT: UseInViewOptions & { amount?: number } = {
  once: false,
  amount: 0.15,
  margin: "0px 0px -45% 0px",
};

/** A staggering parent — children with `fadeUp`/`popIn` variants animate in sequence. */
export function staggerContainer(staggerChildren = 0.14, delayChildren = 0): Variants {
  return {
    hidden: {},
    visible: { transition: { staggerChildren, delayChildren } },
  };
}

/** Fade + slide up + a touch of scale. Used for section reveals, cards, and list items. */
export function fadeUp(y = 24, duration = 0.85, scale = 0.97): Variants {
  return {
    hidden: { opacity: 0, y, scale },
    visible: { opacity: 1, y: 0, scale: 1, transition: { duration, ease: EASE_OUT } },
  };
}

/** Fade + scale up from small. Used for round/point elements like timeline nodes. */
export function popIn(scale = 0.4, duration = 0.5): Variants {
  return {
    hidden: { opacity: 0, scale },
    visible: { opacity: 1, scale: 1, transition: { duration, ease: EASE_OUT } },
  };
}

/** Shared "lift on hover" used by cards across Projects/Skills/Experience. */
export const hoverLift = (distance = -6, duration = 0.3) => ({
  y: distance,
  transition: { duration, ease: EASE_OUT },
});
