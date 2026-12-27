import { useCallback, useEffect, useState } from "react";

const query = "(orientation: landscape)";
type Lockable = ScreenOrientation & { lock?: (to: string) => Promise<void> };
const canTurn = () => !!document.documentElement.requestFullscreen && !!(screen.orientation as Lockable | undefined)?.lock;

/** Whether the phone is held sideways, and a way to turn the picture where the browser allows it. */
export function useSideways() {
  const [sideways, setSideways] = useState(() => matchMedia(query).matches);
  const [turns, setTurns] = useState(canTurn);
  useEffect(() => {
    const m = matchMedia(query);
    const change = () => setSideways(m.matches);
    m.addEventListener("change", change);
    return () => m.removeEventListener("change", change);
  }, []);
  const turn = useCallback(async () => {
    try {
      await document.documentElement.requestFullscreen();
      await (screen.orientation as Lockable).lock!("landscape");
    } catch {
      // Not allowed here, so the hand has to do it.
      setTurns(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    }
  }, []);
  const back = useCallback(() => {
    try {
      screen.orientation?.unlock?.();
    } catch {
      /* it was never locked */
    }
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }, []);
  return { sideways, turn: turns ? turn : null, back };
}
