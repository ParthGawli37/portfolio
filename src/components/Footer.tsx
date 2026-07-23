import { usePortfolioData } from "../hooks/usePortfolioData";

export default function Footer() {
  const { personal } = usePortfolioData();
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-[var(--color-border)]">
      <div className="mx-auto max-w-6xl px-5 md:px-8 xl:max-w-7xl 2xl:max-w-[92rem] 2xl:px-16 py-8 flex flex-col sm:flex-row items-center justify-between gap-3">
        <p className="font-mono text-xs text-[var(--color-text-muted)]">
          © {year} {personal.name}. Built from a single JSON file.
        </p>
        <p className="font-mono text-xs text-[var(--color-text-muted)]">
          <span className="text-[var(--color-pass)]">●</span> all systems operational
        </p>
      </div>
    </footer>
  );
}
