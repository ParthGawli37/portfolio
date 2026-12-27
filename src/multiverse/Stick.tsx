import { useEffect, useRef, useState } from "react";

const REACH = 38;

/** A stick for the thumb, on touch screens only: push it to walk. */
export default function Stick({ onMove }: { onMove: (x: number, y: number) => void }) {
  const [at, setAt] = useState<[number, number] | null>(null);
  const home = useRef({ x: 0, y: 0 });
  const move = useRef(onMove);
  move.current = onMove;
  useEffect(() => () => move.current(0, 0), []);
  const push = (x: number, y: number) => {
    const far = Math.max(1, Math.hypot(x, y) / REACH);
    setAt([x / far, y / far]);
    move.current(x / far / REACH, -y / far / REACH);
  };
  const stop = () => {
    setAt(null);
    move.current(0, 0);
  };
  return (
    <div
      className="mv-stick"
      data-ui
      data-on={at ? true : undefined}
      aria-hidden="true"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        const box = e.currentTarget.getBoundingClientRect();
        home.current = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
        push(e.clientX - home.current.x, e.clientY - home.current.y);
      }}
      onPointerMove={(e) => at && push(e.clientX - home.current.x, e.clientY - home.current.y)}
      onPointerUp={stop}
      onPointerCancel={stop}
    >
      <span style={at ? { transform: `translate(${at[0]}px, ${at[1]}px)` } : undefined} />
    </div>
  );
}
