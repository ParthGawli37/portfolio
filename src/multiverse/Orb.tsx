import type { CSSProperties } from "react";
import { JOBS, NORNS } from "./norns-who";
import { isKeeper, type Universe } from "./universes";

/** A world drawn without 3D, for lists and for devices that have none. */
export default function Orb({ world, size }: { world: Universe; size: string }) {
  if (isKeeper(world))
    return (
      <span className="mv-orb mv-three" aria-hidden="true" style={{ "--size": size } as CSSProperties}>
        {NORNS.map((who) => (
          <i key={who} style={{ background: JOBS[who].colour }} />
        ))}
      </span>
    );
  const [deep, mid, high, glow] = world.colors;
  return (
    <span
      className="mv-orb"
      aria-hidden="true"
      data-ringed={world.ringed || undefined}
      style={{ "--deep": deep, "--mid": mid, "--high": high, "--glow": glow, "--turn": `${Math.round(world.seed * 180 - 90)}deg`, "--size": size } as CSSProperties}
    />
  );
}
