import { useEffect, useState } from "react";

const query = "(prefers-reduced-motion: reduce)";

const KEY = "portfolio:motion";
const saved = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/**
 * Whether things may move by themselves. A device with animations turned off starts
 * calm. The visitor is asked once what they want here, and that is remembered.
 */
export function useCalm() {
  const [asked] = useState(() => window.matchMedia(query).matches);
  const [choice, setChoice] = useState(saved);
  const calm = asked && choice !== "full";
  useEffect(() => {
    document.documentElement.toggleAttribute("data-calm", calm);
  }, [calm]);
  const setCalm = (value: boolean) => {
    const next = value ? "still" : "full";
    setChoice(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* private windows may refuse */
    }
  };
  /** Nobody has chosen yet, and the device asks for less motion. */
  return { asked, calm, undecided: asked && choice === null, setCalm };
}

export const hasWebgl = () => !!document.createElement("canvas").getContext("webgl2");

/** Settles once the typeface is there, or after two seconds without it. */
export const fontReady = (font: string) =>
  Promise.race([document.fonts.load(font).catch(() => null), new Promise((done) => setTimeout(done, 2000))]);
