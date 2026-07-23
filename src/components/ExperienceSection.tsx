import { Suspense, lazy, useState } from "react";
import SectionHeading from "./SectionHeading";
import ExperienceTimeline2D from "./ExperienceTimeline2D";
import ExperienceDetailPanel from "./ExperienceDetailPanel";
import { usePortfolioData } from "../hooks/usePortfolioData";
import { useSupportsExperience3D } from "../hooks/useWebGLSupport";
import type { ExperienceEntry } from "../types/portfolio";

const Experience3DScene = lazy(() => import("./Experience3DScene"));

export default function ExperienceSection() {
  const { experience } = usePortfolioData();
  const canUse3D = useSupportsExperience3D();
  const [mode, setMode] = useState<"3d" | "2d">("3d");
  const [selected, setSelected] = useState<ExperienceEntry | null>(null);

  const sorted = [...experience].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const showing3D = canUse3D && mode === "3d";

  return (
    <section id="experience" className="mx-auto max-w-6xl px-5 md:px-8 xl:max-w-7xl 2xl:max-w-[92rem] 2xl:px-16 py-20 md:py-28">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <SectionHeading
          index="02"
          dataKey="experience[]"
          title="Experience"
          description="Every stage below is generated from one data source — add a new role to portfolio-data.json and a new node appears here automatically."
        />

        {canUse3D && (
          <div
            role="group"
            aria-label="Timeline view"
            className="mb-14 inline-flex rounded-md border border-[var(--color-border)] p-1 font-mono text-xs"
          >
            <button
              onClick={() => setMode("3d")}
              aria-pressed={mode === "3d"}
              className={`px-3 py-1.5 rounded ${mode === "3d" ? "bg-[var(--color-pass)] text-[#05130a]" : "text-[var(--color-text-muted)]"}`}
            >
              3D pipeline
            </button>
            <button
              onClick={() => setMode("2d")}
              aria-pressed={mode === "2d"}
              className={`px-3 py-1.5 rounded ${mode === "2d" ? "bg-[var(--color-pass)] text-[#05130a]" : "text-[var(--color-text-muted)]"}`}
            >
              2D list
            </button>
          </div>
        )}
      </div>

      {showing3D ? (
        <Suspense
          fallback={
            <div className="h-[420px] md:h-[480px] rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] flex items-center justify-center font-mono text-sm text-[var(--color-text-muted)]">
              loading scene…
            </div>
          }
        >
          <Experience3DScene entries={sorted} onSelect={setSelected} />
          <p className="mt-3 font-mono text-xs text-[var(--color-text-muted)]">
            drag to orbit · scroll to zoom · click a node for details
          </p>
        </Suspense>
      ) : (
        <ExperienceTimeline2D entries={sorted} onSelect={setSelected} />
      )}

      {selected && <ExperienceDetailPanel entry={selected} onClose={() => setSelected(null)} />}
    </section>
  );
}
