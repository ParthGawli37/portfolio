import { useState } from "react";
import SectionHeading from "./SectionHeading";
import { usePortfolioData } from "../hooks/usePortfolioData";

const ICONS: Record<string, string> = {
  linkedin: "in",
  github: "gh",
  mail: "@",
  phone: "tel",
};

export default function Contact() {
  const { contact, socialLinks } = usePortfolioData();
  const [form, setForm] = useState({ name: "", email: "", message: "" });
  const [sent, setSent] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const subject = encodeURIComponent(`Portfolio contact from ${form.name || "a visitor"}`);
    const body = encodeURIComponent(`${form.message}\n\n— ${form.name} (${form.email})`);
    window.location.href = `mailto:${contact.email}?subject=${subject}&body=${body}`;
    setSent(true);
  };

  return (
    <section id="contact" className="mx-auto max-w-6xl px-5 md:px-8 xl:max-w-7xl 2xl:max-w-[92rem] 2xl:px-16 py-20 md:py-28">
      <SectionHeading index="08" dataKey="contact" title="Contact" description={contact.message} />

      <div className="grid md:grid-cols-[1fr_1.2fr] gap-10">
        <div>
          <ul className="space-y-3">
            {socialLinks.map((s) => (
              <li key={s.id}>
                <a
                  href={s.url}
                  target={s.url.startsWith("http") ? "_blank" : undefined}
                  rel="noreferrer"
                  className="flex items-center gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 hover:border-[var(--color-pass)]/50 transition-colors"
                >
                  <span className="font-mono text-xs w-8 text-[var(--color-pass)]">{ICONS[s.icon] ?? "→"}</span>
                  <span className="text-sm text-[var(--color-text)]">{s.platform}</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="font-mono text-xs text-[var(--color-text-muted)] mt-4">{contact.location}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="name" className="font-mono text-xs text-[var(--color-text-muted)]">
              name
            </label>
            <input
              id="name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mt-1 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm text-[var(--color-text)] focus:border-[var(--color-pass)] outline-none"
            />
          </div>
          <div>
            <label htmlFor="email" className="font-mono text-xs text-[var(--color-text-muted)]">
              email
            </label>
            <input
              id="email"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="mt-1 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm text-[var(--color-text)] focus:border-[var(--color-pass)] outline-none"
            />
          </div>
          <div>
            <label htmlFor="message" className="font-mono text-xs text-[var(--color-text-muted)]">
              message
            </label>
            <textarea
              id="message"
              required
              rows={4}
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
              className="mt-1 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm text-[var(--color-text)] focus:border-[var(--color-pass)] outline-none resize-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-md bg-[var(--color-pass)] text-[#05130a] font-medium px-5 py-2.5 text-sm hover:brightness-110 transition"
          >
            Send message
          </button>
          {sent && (
            <p className="font-mono text-xs text-[var(--color-pass)]">
              ✓ opening your mail client — thanks for reaching out!
            </p>
          )}
        </form>
      </div>
    </section>
  );
}
