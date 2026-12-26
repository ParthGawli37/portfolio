import type { Repo } from "../hooks/useGithubRepos";
import type { PortfolioData, Project } from "../types/portfolio";

/** How a world's surface is made. The numbers are read by the baking shader. */
export const SURFACE = { sea: 0, ember: 1, crystal: 2, storm: 3, dune: 4 };

export interface Universe {
  id: string;
  name: string;
  url: string;
  language: string | null;
  about: string | null;
  born: string;
  changed: string | null;
  /** The write-up in portfolio-data.json, where there is one. */
  project: Project | null;
  surface: number;
  /** Deep, middle and high ground, then what glows in the dark. */
  colors: [string, string, string, string];
  seed: number;
  size: number;
  ringed: boolean;
  /** 0 bare rock, 1 a world of cities: how far the work on it has come. */
  growth: number;
}

const LOOKS: Record<string, { surface: number; colors: Universe["colors"] }> = {
  Java: { surface: SURFACE.ember, colors: ["#120a0c", "#4a1a14", "#a3492a", "#ff6a1c"] },
  Python: { surface: SURFACE.sea, colors: ["#04193f", "#0d5c8c", "#d9b45a", "#ffd27a"] },
  HTML: { surface: SURFACE.storm, colors: ["#3b1230", "#b8404a", "#f3b184", "#ff8a5c"] },
  JavaScript: { surface: SURFACE.dune, colors: ["#2a1c08", "#a8741c", "#f2d06b", "#ffe14d"] },
  TypeScript: { surface: SURFACE.crystal, colors: ["#071033", "#2350b8", "#b9dcff", "#6fb4ff"] },
  C: { surface: SURFACE.crystal, colors: ["#10131c", "#4c5a70", "#d5dee8", "#9fd0ff"] },
};
const OTHER: (typeof LOOKS)[string] = { surface: SURFACE.crystal, colors: ["#150a2e", "#5b2f9c", "#d6b3ff", "#b07bff"] };

function hash(text: string) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
}
const DAY = 864e5;

/** Days of work until a world is fully grown. */
const GROWN = 90;
export const STAGES = [
  { name: "Bare rock", days: 0 },
  { name: "First life", days: 2 },
  { name: "Green world", days: 14 },
  { name: "First towns", days: 35 },
  { name: "City lights", days: 80 },
];
const growthOf = (days: number) => Math.min(1, Math.sqrt(Math.max(0, days) / GROWN));
/** Days from the first push to the latest: the measure of work that GitHub gives for every repository. */
export const daysOf = (w: Universe) => (w.changed ? Math.max(0, (Date.parse(w.changed) - Date.parse(w.born)) / DAY) : 0);
export const stageOf = (days: number) => STAGES.findLastIndex((s) => days >= s.days);

/** How grown a world was at a moment, or null before it began. After today, as if work on it went on every day. */
export function growthAt(w: Universe, time: number, today: number): number | null {
  if (!w.changed) return w.growth;
  const born = Date.parse(w.born);
  if (time < born) return null;
  const until = Math.min(time, Date.parse(w.changed));
  return growthOf((until - born + Math.max(0, time - today)) / DAY);
}

export const sizeOf = (growth: number) => 1.7 + 1.5 * growth;
export const RINGED = 0.66;
/** The wounds in the sky over the collision, one for each test. */
export const RIFTS = 5;

/** Each public repository becomes a world. What it looks like follows from its data, so a new one needs no work. */
export function universeOf(repo: Repo, projects: Project[]): Universe {
  const growth = growthOf((Date.parse(repo.pushed_at) - Date.parse(repo.created_at)) / DAY);
  const look = (repo.language && LOOKS[repo.language]) || OTHER;
  return {
    id: repo.name,
    name: repo.name.replace(/[-_]+/g, " ").replace(/([a-z])([A-Z][a-z])/g, "$1 $2"),
    url: repo.html_url,
    language: repo.language,
    about: repo.description?.trim() || null,
    born: repo.created_at,
    changed: repo.pushed_at,
    project: projects.find((p) => p.links.some((l) => l.url.replace(/\.git$/, "") === repo.html_url)) ?? null,
    ...look,
    seed: hash(repo.name),
    size: sizeOf(growth),
    ringed: growth > RINGED,
    growth,
  };
}

export const allUniverses = (repos: Repo[], data: PortfolioData): Universe[] =>
  [...repos].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((r) => universeOf(r, data.projects));

const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Two worlds on a collision course: the newest pair that share a name, or else the two newest. */
export function doomedPair(worlds: Universe[]): { pair: [number, number]; twins: boolean } | null {
  for (let b = worlds.length - 1; b > 0; b--) for (let a = b - 1; a >= 0; a--) if (plain(worlds[a].id) === plain(worlds[b].id)) return { pair: [a, b], twins: true };
  return worlds.length > 1 ? { pair: [worlds.length - 2, worlds.length - 1], twins: false } : null;
}

export const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
