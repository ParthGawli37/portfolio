import SectionHeading from "./SectionHeading";
import { usePortfolioData } from "../hooks/usePortfolioData";

export default function Education() {
  const { education } = usePortfolioData();

  return (
    <section id="education" className="mx-auto max-w-6xl px-5 md:px-8 xl:max-w-7xl 2xl:max-w-[92rem] 2xl:px-16 py-20 md:py-28">
      <SectionHeading index="03" dataKey="education[]" title="Education" />

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {education.map((e) => (
          <div key={e.id} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
            <p className="font-mono text-xs text-[var(--color-text-muted)]">
              {e.startDate} — {e.endDate}
              {e.status === "expected" && <span className="text-[var(--color-warn)]"> · expected</span>}
            </p>
            <h3 className="font-display text-lg font-semibold mt-2 leading-snug">{e.degree}</h3>
            <p className="text-sm text-[var(--color-text-muted)] mt-1">{e.institution}</p>
            <p className="text-xs text-[var(--color-text-muted)] mt-1">{e.location}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
