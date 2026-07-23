import { useEffect, useState } from "react";
import { usePortfolioData } from "../hooks/usePortfolioData";

const LINKS = [
  { href: "#about", label: "About" },
  { href: "#experience", label: "Experience" },
  { href: "#projects", label: "Projects" },
  { href: "#skills", label: "Skills" },
  { href: "#certifications", label: "Certs" },
  { href: "#github", label: "GitHub" },
  { href: "#contact", label: "Contact" },
];

export default function Nav() {
  const { personal, resume } = usePortfolioData();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-50 transition-colors duration-300 ${
        scrolled ? "bg-[var(--color-bg)]/85 backdrop-blur border-b border-[var(--color-border)]" : "bg-transparent"
      }`}
    >
      <nav className="mx-auto max-w-6xl px-5 md:px-8 xl:max-w-7xl 2xl:max-w-[92rem] 2xl:px-16 h-16 flex items-center justify-between">
        <a href="#top" className="font-display font-semibold text-lg tracking-tight flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--color-pass)] status-dot" aria-hidden="true" />
          {personal.name.split(" ")[0]}
          <span className="text-[var(--color-text-muted)]">.qa</span>
        </a>

        <ul className="hidden md:flex items-center gap-7 font-mono text-sm text-[var(--color-text-muted)]">
          {LINKS.map((l) => (
            <li key={l.href}>
              <a href={l.href} className="hover:text-[var(--color-pass)] transition-colors">
                {l.label}
              </a>
            </li>
          ))}
        </ul>

        <a
          href={resume.fileUrl}
          download
          className="hidden md:inline-flex items-center gap-2 rounded-md border border-[var(--color-border)] px-3.5 py-1.5 text-sm font-mono text-[var(--color-text)] hover:border-[var(--color-pass)] hover:text-[var(--color-pass)] transition-colors"
        >
          resume.pdf ↓
        </a>

        <button
          className="md:hidden p-2 text-[var(--color-text)]"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? "✕" : "☰"}
        </button>
      </nav>

      {open && (
        <div className="md:hidden border-t border-[var(--color-border)] bg-[var(--color-bg)]">
          <ul className="flex flex-col px-5 py-4 gap-4 font-mono text-sm">
            {LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href} onClick={() => setOpen(false)} className="text-[var(--color-text-muted)]">
                  {l.label}
                </a>
              </li>
            ))}
            <li>
              <a href={resume.fileUrl} download className="text-[var(--color-pass)]">
                resume.pdf ↓
              </a>
            </li>
          </ul>
        </div>
      )}
    </header>
  );
}
