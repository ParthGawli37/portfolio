import { useEffect, useState } from "react";

function detectWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2") ||
      canvas.getContext("webgl") ||
      canvas.getContext("experimental-webgl");
    return !!gl;
  } catch {
    return false;
  }
}

function detectLowPower(): boolean {
  const cores = (navigator as Navigator & { hardwareConcurrency?: number }).hardwareConcurrency;
  const coarsePointer = window.matchMedia?.("(pointer: coarse)").matches;
  const smallViewport = window.innerWidth < 768;
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion) return true;
  if (typeof cores === "number" && cores <= 4 && coarsePointer) return true;
  return coarsePointer && smallViewport;
}

/**
 * Decides whether the WebGL 3D timeline should render, or whether we
 * should drop to the 2D fallback (no WebGL, low-power/mobile device,
 * or the user prefers reduced motion).
 */
export function useSupportsExperience3D(): boolean {
  const [supported, setSupported] = useState(false);

  useEffect(() => {
    setSupported(detectWebGL() && !detectLowPower());
  }, []);

  return supported;
}
