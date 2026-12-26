import { Suspense, lazy } from "react";
import { useSeo } from "./hooks/useSeo";

const Multiverse = lazy(() => import("./multiverse/Multiverse"));

export default function App() {
  useSeo();
  return (
    <Suspense fallback={<p className="grid h-screen place-items-center bg-[#05070f] text-lg text-white">Loading</p>}>
      <Multiverse />
    </Suspense>
  );
}
