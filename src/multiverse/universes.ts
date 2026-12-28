import type { Repo } from "../hooks/useGithubRepos";
import { turnHue } from "../lib/hue";
import type { PortfolioData, Project } from "../types/portfolio";

/** How the land lies. The numbers are read by the baking shader. */
export const LANDS = { continents: 0, islands: 1, ranges: 2, lakes: 3, rivers: 4, fjords: 5 };

/** A kind of world that could be lived on. Each has seas, land, plants and weather of its own. */
export interface Climate {
  land: number;
  /** Deep sea and shallow water. */
  sea: [string, string];
  /** What grows, and the heights above it. */
  plants: string;
  heights: string;
  /** How much of it is under water, how far the ice comes down from the poles, and how thick the clouds are: 0 to 1. */
  water: number;
  ice: number;
  clouds: number;
  air: string;
  /** Life or fire that glows at night along the shores and on the heights. */
  shine?: string;
}

const CLIMATES: Climate[] = [
  { land: LANDS.continents, sea: ["#04204e", "#1f86b4"], plants: "#2f7a2c", heights: "#a98a5c", water: 0.6, ice: 0.42, clouds: 0.8, air: "#5aa8ff" },
  { land: LANDS.rivers, sea: ["#0a4a58", "#3cc8c2"], plants: "#5f8f35", heights: "#c5562e", water: 0.32, ice: 0.05, clouds: 0.35, air: "#ffb98a" },
  { land: LANDS.islands, sea: ["#024a5e", "#27cdbb"], plants: "#3fa03a", heights: "#e6d2a0", water: 0.72, ice: 0.08, clouds: 0.6, air: "#6fe6e0" },
  { land: LANDS.fjords, sea: ["#08294f", "#62b6d8"], plants: "#3f8a66", heights: "#93a6b0", water: 0.5, ice: 0.62, clouds: 0.7, air: "#b4dcff" },
  { land: LANDS.ranges, sea: ["#0d2850", "#3f86a8"], plants: "#b8481f", heights: "#dba75a", water: 0.48, ice: 0.25, clouds: 0.6, air: "#ffc890" },
  { land: LANDS.lakes, sea: ["#0a3a34", "#23a07a"], plants: "#155f2a", heights: "#7da04a", water: 0.4, ice: 0.0, clouds: 1.0, air: "#9df0b0" },
  { land: LANDS.continents, sea: ["#1b1c66", "#5a78dc"], plants: "#7c4cb8", heights: "#d9c2ea", water: 0.55, ice: 0.3, clouds: 0.6, air: "#b09aff" },
  { land: LANDS.islands, sea: ["#03283c", "#1a93a6"], plants: "#2f8048", heights: "#2b2428", water: 0.62, ice: 0.12, clouds: 0.7, air: "#7fc0d8", shine: "#ff6a22" },
  { land: LANDS.rivers, sea: ["#0a4666", "#35a8bc"], plants: "#c39a32", heights: "#8c5a2e", water: 0.42, ice: 0.12, clouds: 0.45, air: "#ffe0a0" },
  { land: LANDS.ranges, sea: ["#2a2d68", "#86a0ea"], plants: "#cf5f8c", heights: "#f2d6d0", water: 0.52, ice: 0.35, clouds: 0.65, air: "#ffb0d0" },
  { land: LANDS.fjords, sea: ["#07184a", "#1c66c8"], plants: "#109c86", heights: "#405e96", water: 0.58, ice: 0.2, clouds: 0.5, air: "#5ff0d8", shine: "#2af0d0" },
  { land: LANDS.lakes, sea: ["#174470", "#72b8d6"], plants: "#86a648", heights: "#d0bf98", water: 0.5, ice: 0.5, clouds: 0.95, air: "#d6ecff" },
];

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
  climate: Climate;
  /** Its sea, its plants and its heights, then the light of its star and its towns. */
  colors: [string, string, string, string];
  seed: number;
  size: number;
  ringed: boolean;
  /** 0 a young world, 1 a world of cities: how far the work on it has come. */
  growth: number;
}

/** The light of a star tells the language of its project. */
const LIGHTS: Record<string, string> = { Java: "#ff6a1c", Python: "#ffd27a", HTML: "#ff8a5c", JavaScript: "#ffe14d", TypeScript: "#6fb4ff", C: "#9fd0ff" };
const OTHER = "#b07bff";

function hash(text: string) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
}
const DAY = 864e5;

/** Days of work until a world is fully grown. */
const GROWN = 90;
export const STAGES = [
  { name: "Young world", days: 0 },
  { name: "First life", days: 2 },
  { name: "Lush world", days: 14 },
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

/** The same climate comes round again only after all the others, and then with plants of another colour. */
function climateOf(place: number, seed: number): Climate {
  const climate = CLIMATES[place % CLIMATES.length];
  const round = Math.floor(place / CLIMATES.length);
  const turn = (hex: string, by: number) => turnHue(hex, by + (seed - 0.5) * 0.03);
  return {
    ...climate,
    sea: [turn(climate.sea[0], round * 0.05), turn(climate.sea[1], round * 0.05)],
    plants: turn(climate.plants, round * 0.13),
    heights: turn(climate.heights, round * 0.05),
    land: (climate.land + round * 2) % 6,
    water: climate.water + (seed - 0.5) * 0.08,
  };
}

/** Each public repository becomes a world, the oldest first. What it looks like follows from its place and its data, so a new one needs no work. */
export function universeOf(repo: Repo, projects: Project[], place: number): Universe {
  const growth = growthOf((Date.parse(repo.pushed_at) - Date.parse(repo.created_at)) / DAY);
  const seed = hash(repo.name);
  const climate = climateOf(place, seed);
  return {
    id: repo.name,
    name: repo.name.replace(/[-_]+/g, " ").replace(/([a-z])([A-Z][a-z])/g, "$1 $2"),
    url: repo.html_url,
    language: repo.language,
    about: repo.description?.trim() || null,
    born: repo.created_at,
    changed: repo.pushed_at,
    project: projects.find((p) => p.links.some((l) => l.url.replace(/\.git$/, "") === repo.html_url)) ?? null,
    climate,
    colors: [climate.sea[0], climate.plants, climate.heights, (repo.language && LIGHTS[repo.language]) || OTHER],
    seed,
    size: sizeOf(growth),
    ringed: growth > RINGED,
    growth,
  };
}

/** The agent that looks after all the other projects. It has no star: the three Norns under the tree are this project. */
const KEEPER = "repo-caretaker";
export const isKeeper = (w: Universe) => w.id === KEEPER;

/** The oldest first, and after all of them the one that looks after them. */
export const allUniverses = (repos: Repo[], data: PortfolioData): Universe[] =>
  [...repos]
    .sort((a, b) => Number(a.name === KEEPER) - Number(b.name === KEEPER) || a.created_at.localeCompare(b.created_at))
    .map((r, i) => universeOf(r, data.projects, i));

const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Two worlds on a collision course: the newest pair that share a name, or else the two newest. */
export function doomedPair(worlds: Universe[]): { pair: [number, number]; twins: boolean } | null {
  for (let b = worlds.length - 1; b > 0; b--) for (let a = b - 1; a >= 0; a--) if (plain(worlds[a].id) === plain(worlds[b].id)) return { pair: [a, b], twins: true };
  return worlds.length > 1 ? { pair: [worlds.length - 2, worlds.length - 1], twins: false } : null;
}

export const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
