import { useEffect, useRef } from "react";
import type { ExperienceEntry } from "../types/portfolio";

interface Props {
  entry: ExperienceEntry;
  onClose: () => void;
}

function formatRange(entry: ExperienceEntry) {
  return `${entry.startDate} — ${entry.current ? "Present" : entry.endDate}`;
}

export default function ExperienceDetailPanel({ entry, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={`panel-title-${entry.id}`}
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm px-4 py-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[var(--color-border)]">
          <div>
            <p className="font-mono text-xs uppercase tracking-wide" style={{ color: entry.color }}>
              {entry.type} · {formatRange(entry)}
            </p>
            <h3 id={`panel-title-${entry.id}`} className="font-display text-2xl font-semibold mt-1">
              {entry.title}
            </h3>
            <p className="text-[var(--color-text-muted)] mt-0.5">
              {entry.organization} — {entry.location}
            </p>
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            aria-label="Close details"
            className="shrink-0 rounded-md border border-[var(--color-border)] h-8 w-8 flex items-center justify-center hover:border-[var(--color-pass)] hover:text-[var(--color-pass)] transition"
          >
            ✕
          </button>
        </div>

        <div className="px-6 py-5 space-y-5">
          <p className="text-[var(--color-text)] leading-relaxed">{entry.description}</p>

          {entry.highlights.length > 0 && (
            <div>
              <p className="font-mono text-xs text-[var(--color-text-muted)] mb-2">$ highlights</p>
              <ul className="space-y-2">
                {entry.highlights.map((h, i) => (
                  <li key={i} className="flex gap-2 text-sm text-[var(--color-text)]">
                    <span className="text-[var(--color-pass)] mt-0.5">✓</span>
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {entry.technologies.length > 0 && (
            <div>
              <p className="font-mono text-xs text-[var(--color-text-muted)] mb-2">$ stack</p>
              <div className="flex flex-wrap gap-2">
                {entry.technologies.map((t) => (
                  <span
                    key={t}
                    className="rounded-full border border-[var(--color-border)] px-3 py-1 text-xs font-mono text-[var(--color-text-muted)]"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
