import SectionHeading from "./SectionHeading";
import { usePortfolioData } from "../hooks/usePortfolioData";

export default function About() {
  const { about } = usePortfolioData();

  return (
    <section id="about" className="mx-auto max-w-6xl px-5 md:px-8 xl:max-w-7xl 2xl:max-w-[92rem] 2xl:px-16 py-20 md:py-28">
      <SectionHeading index="01" dataKey="about" title="About" />

      <div className="grid md:grid-cols-[1.3fr_1fr] gap-12">
        <p className="text-lg md:text-xl leading-relaxed text-[var(--color-text)]">{about.summary}</p>

        <div className="grid grid-cols-2 gap-4">
          {about.highlights.map((h) => (
            <div
              key={h.id}
              className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
            >
              <p className="font-display text-2xl font-semibold text-[var(--color-pass)]">{h.value}</p>
              <p className="font-mono text-xs text-[var(--color-text-muted)] mt-1">{h.label}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-10 flex flex-wrap gap-2">
        {about.softSkills.map((s) => (
          <span
            key={s}
            className="rounded-full border border-[var(--color-border)] px-3.5 py-1.5 text-xs font-mono text-[var(--color-text-muted)]"
          >
            {s}
          </span>
        ))}
      </div>
    </section>
  );
}
