interface SectionHeadingProps {
  index: string;
  dataKey: string;
  title: string;
  description?: string;
}

/**
 * Every section header reads like the app introspecting its own data
 * source, e.g. `> portfolio.experience[]` — a small nod to the fact
 * that this entire site is rendered from portfolio-data.json.
 */
export default function SectionHeading({ index, dataKey, title, description }: SectionHeadingProps) {
  return (
    <div className="mb-10 md:mb-14">
      <div className="flex items-center gap-3 text-xs md:text-sm font-mono text-[var(--color-pass)] mb-3">
        <span className="text-[var(--color-text-muted)]">{index}</span>
        <span aria-hidden="true">&gt;</span>
        <span>portfolio.{dataKey}</span>
      </div>
      <h2 className="font-display text-3xl md:text-5xl font-semibold tracking-tight text-[var(--color-text)]">
        {title}
      </h2>
      {description && (
        <p className="mt-3 max-w-2xl text-[var(--color-text-muted)] text-sm md:text-base">{description}</p>
      )}
    </div>
  );
}
