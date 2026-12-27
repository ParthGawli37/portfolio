import type { ExperienceEntry, PortfolioData } from "../types/portfolio";
import type { Reading } from "./monitors";
import { STAGES, daysOf, stageOf, type Universe } from "./universes";

/** On which floor of the facility a page is, counted from 1. */
export const FLOOR_OF: Partial<Record<PageId, number>> = { lobby: 1, atrium: 1, about: 1, cafe: 1, experience: 2, education: 2, skills: 3, certificates: 3, awards: 3, control: 3, linkedin: 3, contact: 3 };

export type PageId = "home" | "about" | "experience" | "education" | "projects" | "skills" | "awards" | "linkedin" | "certificates" | "lobby" | "atrium" | "cafe" | "control" | "contact";

/** Rooms one walks through, not pages of their own: the menu leaves them out. */
export const ROOMS: PageId[] = ["lobby", "atrium", "cafe", "control"];
/** Places beside the journey: scrolling does not pass them. */
export const ASIDE: PageId[] = ["linkedin", "cafe"];
/** Those with a display in a room of the facility. */
export const DISPLAYS: PageId[] = ["about", "experience", "education", "skills", "certificates", "awards"];

/** Every page, in the order one walks through them. Awards joins it as soon as portfolio-data.json lists one. */
export function pagesOf(data: PortfolioData): { id: PageId; name: string }[] {
  const all: { id: PageId; name: string }[] = [
    { id: "home", name: "Home" },
    { id: "lobby", name: "Reception" },
    { id: "atrium", name: "Atrium" },
    { id: "about", name: "About" },
    { id: "experience", name: "Experience" },
    { id: "education", name: "Education" },
    { id: "skills", name: "Skills" },
    { id: "certificates", name: "Certificates" },
    { id: "awards", name: "Awards" },
    { id: "control", name: "Control room" },
    { id: "projects", name: "Projects" },
    { id: "linkedin", name: "LinkedIn" },
    { id: "cafe", name: "Cafe" },
    { id: "contact", name: "Contact" },
  ];
  return all.filter((p) => p.id !== "awards" || data.futureSections.awards.length > 0);
}

/** The words beside the lights of a page. Those with a link open it. */
export function marksOf(data: PortfolioData): Record<string, { text: string; url?: string }[]> {
  return {
    education: data.education.map((e) => ({ text: `${years(e.startDate, e.endDate)}: ${e.degree.split(/,| \(/)[0]}` })),
    skills: data.skills.categories.map((c) => ({ text: c.name })),
    certificates: data.certifications.map((c) => ({ text: c.title, url: c.url })),
    awards: data.futureSections.awards.map((a) => ({ text: a.title, url: a.url })),
  };
}

export const years = (from: string, to: string) => (from === to ? from : `${from} to ${to}`);
/** "2025-12" as "December 2025". */
export const month = (when: string) => (/^\d{4}-\d{2}$/.test(when) ? new Date(`${when}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) : when);

export const whenAndWhere = (e: ExperienceEntry) => [`${month(e.startDate)} to ${e.current ? "today" : month(e.endDate)}`, e.location].filter(Boolean).join(", ");

const MONTHS = { month: "long", year: "numeric", timeZone: "UTC" } as const;
/** What the monitors in the control room show: figures from the resume and from GitHub, in an order that mixes them. */
export function readingsOf(data: PortfolioData, repos: Universe[]): Reading[] {
  if (!repos.length) return [];
  const share = (names: string[]) => {
    const counts = new Map<string, number>();
    for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1);
    const most = Math.max(...counts.values());
    return [...counts].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name: `${name}, ${n}`, share: n / most }));
  };
  const newest = repos.reduce((a, b) => ((b.changed ?? "") > (a.changed ?? "") ? b : a));
  const facts: Reading[] = [
    { title: "Projects on GitHub", value: String(repos.length) },
    { title: "Languages", bars: share(repos.map((w) => w.language ?? "Other")) },
    { title: "Latest work on", value: newest.name },
    { title: "How grown they are", bars: share(repos.map((w) => STAGES[stageOf(daysOf(w))].name)) },
    { title: "Certificates", value: String(data.certifications.length) },
    { title: "First project", value: new Date(repos[0].born).toLocaleDateString("en-GB", MONTHS) },
    ...data.about.highlights.map((h) => ({ title: h.label, value: h.value })),
    ...data.projects.slice(0, 1).map((p) => ({ title: `${p.title.split(" ")[0]} ${p.stats[0].label.toLowerCase()}`, value: p.stats[0].value })),
  ];
  // Every other monitor or so shows a figure; the rest only keep watch.
  const order = [0, 10, 4, 12, 2, 14, 6, 16, 8, 9, 5];
  const all: Reading[] = [];
  facts.forEach((f, i) => void (all[order[i]] = f));
  return all;
}
