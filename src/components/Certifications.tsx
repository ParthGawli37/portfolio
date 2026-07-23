import SectionHeading from "./SectionHeading";
import { usePortfolioData } from "../hooks/usePortfolioData";

export default function Certifications() {
  const { certifications } = usePortfolioData();

  return (
    <section id="certifications" className="mx-auto max-w-6xl px-5 md:px-8 xl:max-w-7xl 2xl:max-w-[92rem] 2xl:px-16 py-20 md:py-28">
      <SectionHeading index="06" dataKey="certifications[]" title="Certifications" />

      <ul className="grid sm:grid-cols-2 gap-3">
        {certifications.map((c) => (
          <li
            key={c.id}
            className="flex items-start gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
          >
            <span className="text-[var(--color-pass)] mt-0.5">✓</span>
            <div>
              <p className="text-sm font-medium text-[var(--color-text)]">{c.title}</p>
              <p className="font-mono text-xs text-[var(--color-text-muted)] mt-0.5">
                {c.issuer}
                {c.year && ` · ${c.year}`}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
