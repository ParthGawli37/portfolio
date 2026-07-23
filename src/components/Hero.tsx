import { useEffect, useState } from "react";
import { usePortfolioData } from "../hooks/usePortfolioData";
import InteractiveBackground from "./InteractiveBackground";

const LINES = [
  { key: "role", labelWidth: 11 },
  { key: "stack", labelWidth: 11 },
  { key: "pipelines", labelWidth: 11 },
  { key: "location", labelWidth: 11 },
  { key: "status", labelWidth: 11 },
];

export default function Hero() {
  const { personal, statistics } = usePortfolioData();
  const [typedCommand, setTypedCommand] = useState("");
  const [showLines, setShowLines] = useState<number>(0);
  const fullCommand = `run --suite=${personal.name.toLowerCase().replace(/\s+/g, "-")}`;

  useEffect(() => {
    let i = 0;
    const typeTimer = setInterval(() => {
      i += 1;
      setTypedCommand(fullCommand.slice(0, i));
      if (i >= fullCommand.length) {
        clearInterval(typeTimer);
        let line = 0;
        const lineTimer = setInterval(() => {
          line += 1;
          setShowLines(line);
          if (line >= LINES.length) clearInterval(lineTimer);
        }, 160);
      }
    }, 28);
    return () => clearInterval(typeTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const values: Record<string, string> = {
    role: personal.role,
    stack: "Selenium · Java · TestNG · Cucumber",
    pipelines: "Jenkins CI/CD",
    location: personal.location,
    status: personal.availability,
  };

  return (
    <section id="top" className="relative overflow-hidden pt-16 md:pt-24 xl:pt-32 pb-20 xl:pb-28">
      <InteractiveBackground />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-40 md:h-56 bg-gradient-to-b from-transparent to-[var(--color-bg)]"
      />

      <div className="mx-auto max-w-6xl px-5 md:px-8 xl:max-w-7xl 2xl:max-w-[92rem] 2xl:px-16 grid md:grid-cols-[1.1fr_1fr] xl:grid-cols-[1fr_0.85fr] gap-12 xl:gap-20 items-center">
        <div>
          <p className="font-mono text-sm text-[var(--color-pass)] mb-4">$ whoami</p>
          <h1 className="font-display text-4xl sm:text-5xl md:text-6xl xl:text-7xl 2xl:text-8xl font-semibold leading-[1.05] tracking-tight">
            {personal.name}
          </h1>
          <p className="mt-5 text-lg md:text-xl xl:text-2xl text-[var(--color-text-muted)] max-w-xl xl:max-w-2xl">{personal.tagline}</p>

          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href="#projects"
              className="rounded-md bg-[var(--color-pass)] text-[#05130a] font-medium px-5 py-2.5 text-sm hover:brightness-110 transition"
            >
              View projects
            </a>
            <a
              href="#contact"
              className="rounded-md border border-[var(--color-border)] px-5 py-2.5 text-sm hover:border-[var(--color-pass)] hover:text-[var(--color-pass)] transition"
            >
              Get in touch
            </a>
          </div>

          <dl className="mt-12 grid grid-cols-2 sm:grid-cols-4 gap-6">
            {statistics.map((s) => (
              <div key={s.id}>
                <dt className="font-mono text-xs text-[var(--color-text-muted)] uppercase tracking-wide">
                  {s.label}
                </dt>
                <dd className="font-display text-2xl font-semibold text-[var(--color-text)] mt-1">{s.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-2xl shadow-black/40 overflow-hidden">
          <div className="flex items-center gap-1.5 px-4 py-3 border-b border-[var(--color-border)] bg-[var(--color-surface-alt)]">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--color-fail)]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--color-warn)]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--color-pass)]" />
            <span className="ml-3 font-mono text-xs text-[var(--color-text-muted)]">test-runner — zsh</span>
          </div>
          <div className="p-5 font-mono text-sm leading-relaxed min-h-[280px]">
            <p className="text-[var(--color-text-muted)]">
              <span className="text-[var(--color-pass)]">➜</span> ~ {typedCommand}
              <span className="animate-pulse">▍</span>
            </p>
            <div className="mt-3 space-y-1.5">
              {LINES.map((l, idx) => (
                <p
                  key={l.key}
                  className={`transition-opacity duration-300 ${idx < showLines ? "opacity-100" : "opacity-0"}`}
                >
                  <span className="text-[var(--color-pass)]">✓</span>{" "}
                  <span className="text-[var(--color-text-muted)]">{l.key.padEnd(l.labelWidth, ".")}</span>{" "}
                  <span className="text-[var(--color-text)]">{values[l.key]}</span>
                </p>
              ))}
            </div>
            {showLines >= LINES.length && (
              <p className="mt-4 pt-3 border-t border-[var(--color-border)] text-[var(--color-pass)]">
                {LINES.length} passed, 0 failed <span className="text-[var(--color-text-muted)]">(0.4s)</span>
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
