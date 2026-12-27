import { Suspense, lazy } from "react";
import { useSeo } from "./hooks/useSeo";

/** Phones get a multiverse of their own, which is light. Tablets and computers get the 3D one. */
const isPhone = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 600;
const Pocket = lazy(() => import("./pocket/Pocket"));
const Multiverse = lazy(() => import("./multiverse/Multiverse"));

export default function App() {
  useSeo();
  return (
    <Suspense fallback={<p className="grid h-screen place-items-center bg-[#05070f] text-lg text-white">Loading</p>}>
      {isPhone ? <Pocket /> : <Multiverse />}
    </Suspense>
  );
}
