import { useEffect } from "react";
import { bindPointerToCursorController } from "../lib/cursorController";

/**
 * Binds the browser pointer to `cursorController` for the lifetime of the
 * app. Call this once, at the top level (App.tsx). Everything that reacts
 * to the cursor — the Hero's InteractiveBackground, CustomCursor — just
 * reads `cursorController` and never touches `pointermove` itself, so this
 * is the single place that would change if Aura ever takes over driving
 * the cursor.
 *
 * Skipped on coarse/touch pointers, where a persistent hover point doesn't
 * make sense.
 */
export function useBindCursorController() {
  useEffect(() => {
    const hasFinePointer = window.matchMedia("(pointer: fine)").matches;
    if (!hasFinePointer) return;
    return bindPointerToCursorController();
  }, []);
}
