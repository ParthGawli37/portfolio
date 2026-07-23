import { useEffect, useRef } from "react";
import { cursorController } from "../lib/cursorController";

const BASE_RADIUS = 1.15;
const MAX_RADIUS = 2.6;
const INFLUENCE_RADIUS = 130; // px — how far the "magnetic field" reaches
const DRIFT_AMOUNT = 1.6; // px of slow wander
const DRIFT_SPEED = 0.00018;
const LERP = 0.18;
const RESIZE_DEBOUNCE_MS = 150;

interface Dot {
  baseX: number;
  baseY: number;
  col: number;
  row: number;
  radius: number;
  alpha: number;
  seed: number;
}

/** Fewer, more widely-spaced dots on smaller viewports — same feel, far less draw work. */
function spacingForWidth(width: number) {
  if (width < 640) return 46;
  if (width < 1024) return 40;
  return 34;
}

/**
 * Animated dot grid confined to its parent (the Hero section) rather than
 * the full page — it scrolls away naturally with Hero's content instead of
 * staying pinned behind the whole site.
 *
 * This component only ever reads from `cursorController` — it has no idea
 * whether a real mouse, a touch tap, or (later) Aura is driving that point.
 * The global pointer→controller binding happens once, app-wide, via
 * `useBindCursorController` — this component and `CustomCursor` are just
 * two independent readers of the same shared state.
 *
 * Perf notes:
 * - Dot spacing scales with container width, so phones render meaningfully
 *   fewer dots than ultrawide monitors.
 * - Each dot remembers its grid column/row, so the per-frame cursor check
 *   is a cheap integer bounding-box test before any sqrt distance math —
 *   only dots actually near the cursor pay for the real distance calc.
 * - The rAF loop pauses entirely while the tab is hidden.
 * - The canvas's on-screen position (needed to convert the cursor's
 *   viewport coordinates into canvas-local ones) is cached and only
 *   refreshed on scroll/resize, not every frame.
 * - Grid rebuilds are debounced via ResizeObserver instead of firing on
 *   every intermediate resize event.
 */
export default function InteractiveBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hasFinePointer = window.matchMedia("(pointer: fine)").matches;
    const interactive = hasFinePointer && !reduceMotion;

    let dots: Dot[] = [];
    let spacing = spacingForWidth(window.innerWidth);
    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let rafId = 0;
    let resizeTimer = 0;
    let canvasLeft = 0;
    let canvasTop = 0;
    let rectUpdateQueued = false;

    function updateRect() {
      const r = canvas!.getBoundingClientRect();
      canvasLeft = r.left;
      canvasTop = r.top;
      rectUpdateQueued = false;
    }

    function queueRectUpdate() {
      if (rectUpdateQueued) return;
      rectUpdateQueued = true;
      requestAnimationFrame(updateRect);
    }

    function buildGrid() {
      width = canvas!.clientWidth;
      height = canvas!.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      spacing = spacingForWidth(width);

      canvas!.width = width * dpr;
      canvas!.height = height * dpr;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);

      const cols = Math.ceil(width / spacing) + 1;
      const rows = Math.ceil(height / spacing) + 1;
      const next: Dot[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          next.push({
            baseX: c * spacing,
            baseY: r * spacing,
            col: c,
            row: r,
            radius: BASE_RADIUS,
            alpha: 0.16,
            seed: Math.random() * Math.PI * 2,
          });
        }
      }
      dots = next;
      updateRect();
    }

    function draw(time: number) {
      if (width === 0 || height === 0) {
        rafId = requestAnimationFrame(draw);
        return;
      }

      ctx!.clearRect(0, 0, width, height);
      const cursor = cursorController.getState();
      const localCursorX = cursor.x - canvasLeft;
      const localCursorY = cursor.y - canvasTop;
      const withinCanvas =
        localCursorX >= -INFLUENCE_RADIUS &&
        localCursorX <= width + INFLUENCE_RADIUS &&
        localCursorY >= -INFLUENCE_RADIUS &&
        localCursorY <= height + INFLUENCE_RADIUS;
      const active = interactive && cursor.isPointer && cursor.intensity > 0 && withinCanvas;

      // Cheap integer bounding box in grid space — avoids per-dot sqrt for
      // the vast majority of dots that are nowhere near the cursor.
      let colMin = -1, colMax = -1, rowMin = -1, rowMax = -1;
      if (active) {
        colMin = Math.floor((localCursorX - INFLUENCE_RADIUS) / spacing);
        colMax = Math.ceil((localCursorX + INFLUENCE_RADIUS) / spacing);
        rowMin = Math.floor((localCursorY - INFLUENCE_RADIUS) / spacing);
        rowMax = Math.ceil((localCursorY + INFLUENCE_RADIUS) / spacing);
      }

      for (const dot of dots) {
        let x = dot.baseX;
        let y = dot.baseY;

        if (!reduceMotion) {
          x += Math.sin(time * DRIFT_SPEED + dot.seed) * DRIFT_AMOUNT;
          y += Math.cos(time * DRIFT_SPEED + dot.seed * 1.3) * DRIFT_AMOUNT;
        }

        let targetRadius = BASE_RADIUS;
        let targetAlpha = 0.16;

        const withinBoundingBox =
          active && dot.col >= colMin && dot.col <= colMax && dot.row >= rowMin && dot.row <= rowMax;

        if (withinBoundingBox) {
          const dx = x - localCursorX;
          const dy = y - localCursorY;
          const distSq = dx * dx + dy * dy;
          if (distSq < INFLUENCE_RADIUS * INFLUENCE_RADIUS) {
            const dist = Math.sqrt(distSq);
            const strength = (1 - dist / INFLUENCE_RADIUS) * cursor.intensity;
            targetRadius = BASE_RADIUS + (MAX_RADIUS - BASE_RADIUS) * strength;
            targetAlpha = 0.16 + 0.55 * strength;
          }
        }

        dot.radius += (targetRadius - dot.radius) * LERP;
        dot.alpha += (targetAlpha - dot.alpha) * LERP;

        ctx!.beginPath();
        ctx!.arc(x, y, dot.radius, 0, Math.PI * 2);
        ctx!.fillStyle = `rgba(228, 231, 235, ${dot.alpha})`;
        ctx!.fill();
      }

      rafId = requestAnimationFrame(draw);
    }

    function startLoop() {
      if (!rafId) rafId = requestAnimationFrame(draw);
    }

    function stopLoop() {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }

    buildGrid();
    startLoop();

    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(buildGrid, RESIZE_DEBOUNCE_MS);
    };
    const onScroll = () => queueRectUpdate();
    const onVisibilityChange = () => {
      if (document.hidden) stopLoop();
      else startLoop();
    };

    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(canvas);

    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      stopLoop();
      window.clearTimeout(resizeTimer);
      resizeObserver.disconnect();
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="absolute inset-0 -z-10 h-full w-full pointer-events-none"
    />
  );
}
