import type { CSSProperties } from "react";
import type { Universe } from "./universes";

/** A world drawn without 3D, for lists and for devices that have none. */
export default function Orb({ world, size }: { world: Universe; size: string }) {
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
