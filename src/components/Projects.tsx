import { motion } from "framer-motion";
import SectionHeading from "./SectionHeading";
import { usePortfolioData } from "../hooks/usePortfolioData";
import { staggerContainer, fadeUp, hoverLift, REVEAL_VIEWPORT } from "../lib/motion";

export default function Projects() {
  const { projects } = usePortfolioData();

  if (projects.length === 0) {
    return (
      <section id="projects" className="mx-auto max-w-6xl px-5 md:px-8 xl:max-w-7xl 2xl:max-w-[92rem] 2xl:px-16 py-20 md:py-28">
        <SectionHeading index="04" dataKey="projects[]" title="Projects" />
        <p className="font-mono text-sm text-[var(--color-text-muted)]">
          No projects yet — add entries to portfolio.projects[] to populate this grid.
        </p>
      </section>
    );
  }

  return (
    <section id="projects" className="mx-auto max-w-6xl px-5 md:px-8 xl:max-w-7xl 2xl:max-w-[92rem] 2xl:px-16 py-20 md:py-28">
      <SectionHeading
        index="04"
        dataKey="projects[]"
        title="Projects"
        description="Automation frameworks built from the ground up — architecture, coverage, and the stack behind each one."
      />

      <motion.div
        className="grid md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-6"
        variants={staggerContainer()}
        initial="hidden"
        whileInView="visible"
        viewport={{ ...REVEAL_VIEWPORT, amount: 0.1 }}
      >
        {projects.map((p) => (
          <motion.article
            key={p.id}
            data-cursor-hover
            variants={fadeUp()}
            whileHover={hoverLift()}
            className="flex flex-col rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 transition-[border-color,box-shadow] duration-300 hover:border-[var(--color-pass)]/50 hover:shadow-[0_12px_40px_-12px_rgba(74,222,128,0.18)]"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs text-[var(--color-text-muted)]">{p.year}</span>
              {p.featured && (
                <span className="font-mono text-[10px] uppercase tracking-wide rounded-full border border-[var(--color-pass)]/40 text-[var(--color-pass)] px-2 py-0.5">
                  featured
                </span>
              )}
            </div>

            <h3 className="font-display text-xl font-semibold mt-3 leading-snug">{p.title}</h3>
            <p className="text-sm text-[var(--color-text-muted)] mt-2 flex-1">{p.summary}</p>

            {p.stats.length > 0 && (
              <dl className="mt-4 grid grid-cols-2 gap-3">
                {p.stats.map((s) => (
                  <div key={s.label}>
                    <dt className="font-mono text-[10px] uppercase text-[var(--color-text-muted)]">{s.label}</dt>
                    <dd className="text-sm text-[var(--color-text)] font-medium">{s.value}</dd>
                  </div>
                ))}
              </dl>
            )}

            <div className="flex flex-wrap gap-1.5 mt-4">
              {p.technologies.map((t) => (
                <span
                  key={t}
                  className="rounded-full border border-[var(--color-border)] px-2.5 py-1 text-[10px] font-mono text-[var(--color-text-muted)]"
                >
                  {t}
                </span>
              ))}
            </div>

            {p.links.length > 0 && (
              <div className="mt-5 pt-4 border-t border-[var(--color-border)] flex gap-4">
                {p.links.map((l) => (
                  <a
                    key={l.url}
                    href={l.url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-xs text-[var(--color-pass)] hover:underline"
                  >
                    {l.label} ↗
                  </a>
                ))}
              </div>
            )}
          </motion.article>
        ))}
      </motion.div>
    </section>
  );
}
