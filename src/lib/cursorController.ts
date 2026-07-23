/**
 * Cursor Controller
 * ------------------
 * A small, framework-agnostic pub/sub that tracks a single "point of
 * interest" in viewport space and lets any renderer (currently the
 * InteractiveBackground canvas) react to it without React re-renders on
 * every pointer move.
 *
 * Why this shape: today the point of interest is just the mouse. Later,
 * "Aura" (a future assistant presence) should be able to drive the exact
 * same point — e.g. moving it toward something it wants to highlight, or
 * pulsing `active` while it "speaks" — by calling `cursorController.set()`
 * from wherever Aura lives, with zero changes to InteractiveBackground.tsx.
 * Consumers never talk to the mouse directly; they only ever talk to this
 * controller, which is what makes the swap possible.
 */

export interface CursorState {
  x: number;
  y: number;
  /** 0 when idle/offscreen, 1 at full strength. Lets a future driver (Aura) ease influence in/out. */
  intensity: number;
  /** True while a real pointer is driving the controller. Aura can flip this off when it takes over. */
  isPointer: boolean;
  /** True while the point of interest sits over an interactive element (link, button, card, etc.). */
  hovering: boolean;
}

type Listener = (state: CursorState) => void;

function createCursorController() {
  let state: CursorState = { x: -9999, y: -9999, intensity: 0, isPointer: false, hovering: false };
  const listeners = new Set<Listener>();

  function emit() {
    listeners.forEach((l) => l(state));
  }

  return {
    /** Current snapshot — safe to call every animation frame, no allocation churn. */
    getState(): CursorState {
      return state;
    },

    /** Merge-update the point of interest. Used by the pointer binding today, and by Aura later. */
    set(partial: Partial<CursorState>) {
      state = { ...state, ...partial };
      emit();
    },

    /** Subscribe to changes. Returns an unsubscribe function. */
    subscribe(listener: Listener): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Reset to idle (e.g. pointer leaves the window). */
    clear() {
      state = { ...state, intensity: 0, isPointer: false, hovering: false };
      emit();
    },
  };
}

/** Single shared instance — one point of interest for the whole app. */
export const cursorController = createCursorController();

/**
 * Elements the cursor should visibly react to. Anything else can opt in
 * with `data-cursor-hover` (used on cards, which aren't themselves links).
 */
const INTERACTIVE_SELECTOR =
  'a, button, [role="button"], input, textarea, select, [data-cursor-hover]';

/**
 * Default driver: binds the controller to real mouse/touch input, plus a
 * delegated hover check for interactive elements. This is the piece that
 * should be removed/replaced when Aura takes over driving the cursor;
 * everything downstream (CustomCursor, InteractiveBackground) keeps
 * working unchanged since they only ever read `cursorController` state.
 */
export function bindPointerToCursorController() {
  const handleMove = (e: PointerEvent) => {
    cursorController.set({ x: e.clientX, y: e.clientY, intensity: 1, isPointer: true });
  };
  const handleLeave = () => cursorController.clear();

  const handleHoverCheck = (e: PointerEvent) => {
    const target = e.target as Element | null;
    const isHovering = !!target?.closest?.(INTERACTIVE_SELECTOR);
    if (cursorController.getState().hovering !== isHovering) {
      cursorController.set({ hovering: isHovering });
    }
  };

  window.addEventListener("pointermove", handleMove, { passive: true });
  window.addEventListener("pointermove", handleHoverCheck, { passive: true });
  window.addEventListener("pointerleave", handleLeave);
  window.addEventListener("blur", handleLeave);

  return () => {
    window.removeEventListener("pointermove", handleMove);
    window.removeEventListener("pointermove", handleHoverCheck);
    window.removeEventListener("pointerleave", handleLeave);
    window.removeEventListener("blur", handleLeave);
  };
}
