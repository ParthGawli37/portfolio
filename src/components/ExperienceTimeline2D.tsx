import { motion } from "framer-motion";
import type { ExperienceEntry } from "../types/portfolio";
import { staggerContainer, fadeUp, popIn, REVEAL_VIEWPORT } from "../lib/motion";

interface Props {
  entries: ExperienceEntry[];
  onSelect: (entry: ExperienceEntry) => void;
}

function formatRange(entry: ExperienceEntry) {
  return `${entry.startDate} — ${entry.current ? "Present" : entry.endDate}`;
}

/**
 * A responsive, fully keyboard-accessible pipeline visualization.
 * Used as the primary view on low-power devices / no-WebGL, and always
 * reachable via the "2D view" toggle for accessibility.
 */
export default function ExperienceTimeline2D({ entries, onSelect }: Props) {
  if (entries.length === 0) {
    return (
      <p className="font-mono text-sm text-[var(--color-text-muted)]">
        No pipeline stages yet — add entries to portfolio.experience[] to populate this timeline.
      </p>
    );
  }

  return (
    <motion.ol
      className="relative pl-8 md:pl-10"
      variants={staggerContainer(0.15)}
      initial="hidden"
      whileInView="visible"
      viewport={{ ...REVEAL_VIEWPORT, amount: 0.05 }}
    >
      <motion.div
        className="absolute left-[11px] md:left-[13px] top-2 bottom-2 w-px bg-[var(--color-border)]"
        style={{ transformOrigin: "top" }}
        initial={{ scaleY: 0 }}
        whileInView={{ scaleY: 1 }}
        viewport={{ ...REVEAL_VIEWPORT, amount: 0.05 }}
        transition={{ duration: entries.length * 0.35 + 0.4, ease: "easeInOut" }}
        aria-hidden="true"
      />
      {entries.map((entry) => (
        <motion.li key={entry.id} variants={fadeUp(18)} className="relative pb-10 last:pb-0">
          <motion.span
            variants={popIn()}
            className="absolute -left-8 md:-left-10 top-1 h-6 w-6 rounded-full border-2 flex items-center justify-center status-dot"
            style={{ borderColor: entry.color, backgroundColor: "var(--color-bg)" }}
            aria-hidden="true"
          >
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
          </motion.span>

          <motion.button
            onClick={() => onSelect(entry)}
            whileHover={{ y: -3, transition: { duration: 0.2 } }}
            className="w-full text-left rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-5 transition-colors duration-300 hover:border-[var(--color-pass)]/60 focus-visible:border-[var(--color-pass)]"
          >
            <p className="font-mono text-xs uppercase tracking-wide text-[var(--color-text-muted)]">
              {formatRange(entry)} · {entry.type}
            </p>
            <h3 className="font-display text-xl font-semibold mt-1">{entry.title}</h3>
            <p className="text-[var(--color-text-muted)] mt-0.5">{entry.organization}</p>
            <p className="text-sm text-[var(--color-text)] mt-3 line-clamp-2">{entry.description}</p>
            <span className="inline-block mt-3 font-mono text-xs text-[var(--color-pass)]">
              view stage details →
            </span>
          </motion.button>
        </motion.li>
      ))}
    </motion.ol>
  );
}
