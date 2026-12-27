import portfolio from "../../src/data/portfolio-data.json";
import snapshot from "../../src/data/github-snapshot.json";
import type { Repo } from "../../src/hooks/useGithubRepos";
import { DISPLAYS, marksOf, pagesOf, readingsOf } from "../../src/multiverse/pages";
import { papersOf } from "../../src/multiverse/props";
import { allUniverses, doomedPair } from "../../src/multiverse/universes";
import { createWorld } from "../../src/multiverse/world";
import type { PortfolioData } from "../../src/types/portfolio";

/** Builds the scene once and hands it to film.cjs, which moves the clock itself. */
const data = portfolio as unknown as PortfolioData;
const user = data.socialLinks.find((s) => s.icon === "github")!.url.split("/").pop();
const worlds = allUniverses((snapshot.repos as Repo[]).filter((r) => !r.fork && r.name !== user), data);
await document.fonts.load("800 96px Saira").catch(() => null);
const said: string[] = [];
const film = ((window as unknown as { film: { now?: number } }).film ??= {});
const note = (what: string) => said.push(`${film.now ?? 0} ${what}`);
const nothing = () => null;
const world = createWorld({
  canvas: document.getElementById("view") as HTMLCanvasElement,
  label: nothing,
  riftLabel: nothing,
  onPick() {},
  onDesk() {},
  onRoom() {},
  onClock: (s) => note(`clock ${s}`),
  onSmash: () => note("smash"),
  onView: (v) => note(`view ${v}`),
  onFusion: (n) => note(`fusion ${n}`),
  onBattle: () => note("battle"),
  onFight() {},
  onFail: () => note("FAILED"),
});
const marks = marksOf(data);
world.setDisplays(
  DISPLAYS.filter((id) => pagesOf(data).some((p) => p.id === id)),
  Object.fromEntries(Object.entries(marks).map(([id, m]) => [id, m.length])),
  readingsOf(data, worlds),
  papersOf(data),
);
world.setUniverses(worlds);
const pair = doomedPair(worlds)!.pair;
world.setPair(worlds[pair[0]], worlds[pair[1]]);
world.toDoor();
await world.warm();
Object.assign(film, { world, worlds, said, ready: true });
world.pause(false);
