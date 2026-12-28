import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { githubUsernameFromUrl, useGithubRepos } from "../hooks/useGithubRepos";
import { usePortfolioData } from "../hooks/usePortfolioData";
import { fontReady, hasWebgl, useCalm } from "../lib/motion";
import { useNorns } from "../lib/norns";
import { useVisitors, visitorsLine } from "../lib/visitors";
import Battle from "./Battle";
import Growth from "./Growth";
import Guide, { type Narrate } from "./guide/Guide";
import Norns from "./Norns";
import Orb from "./Orb";
import Page from "./Page";
import Resume from "./Resume";
import Simple from "./Simple";
import Stick from "./Stick";
import WorldPanel from "./WorldPanel";
import { JOBS, NORNS, type Who } from "./norns-who";
import { papersOf } from "./props";
import { ASIDE, DISPLAYS, FLOOR_OF, ROOMS, marksOf, pagesOf, readingsOf, type PageId } from "./pages";
import { useScrollSteps } from "./useScrollSteps";
import { RIFTS, STAGES, allUniverses, day, daysOf, doomedPair, growthAt, isKeeper, stageOf } from "./universes";
import type { World } from "./world";
import "./multiverse.css";
import "./simple.css";

/** The cut scene after a collision, one line for each part. */
const FUSION_LINES = [
  () => "The crash tears the sky open.",
  (count: number) => `${count} universes, and an earth comes out of each.`,
  () => "Universe hits universe.",
  () => "What is left becomes one battle world. And someone rules it.",
];
/** What is said in a room that is not a page of its own. */
const ROOM_LINES: Partial<Record<PageId, string>> = {
  lobby: "You are in.",
  atrium: "Every room off these balconies holds a part of my story. The control room is at the top, by the stairs or the lift.",
  cafe: "Nothing to read here. Have a look out of the window.",
};
const SOUND = "sound";
const SEEN = "universes-seen";
const CHANGED = "universes-changed";

/** The scene is drawn by a large script. It is fetched while the visitor reads the first page. */
const fetchWorld = () => import("./world");

type Scene = "front" | "roof" | "map" | "incursion" | "held" | "smash" | "fusion" | "battle" | "fallen";

function remembered<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

export default function Multiverse() {
  const { asked, calm, undecided, setCalm } = useCalm();
  const [flat, setFlat] = useState(() => !hasWebgl());
  const data = usePortfolioData();
  const { personal, about, projects, skills } = data;
  const github = data.socialLinks.find((s) => s.icon === "github");
  const username = github ? githubUsernameFromUrl(github.url) : null;
  const { repos, takenOn } = useGithubRepos(username);
  const worlds = useMemo(() => allUniverses(repos.filter((r) => !r.fork && r.name !== username), data), [repos, username, data]);
  const count = worlds.length;
  /** Every project but one hangs on the tree as a star. That one is the three Norns under it. */
  const stars = useMemo(() => worlds.filter((w) => !isKeeper(w)), [worlds]);
  const keeper = worlds.find(isKeeper);
  const pages = useMemo(() => pagesOf(data), [data]);
  const marks = useMemo(() => marksOf(data), [data]);
  /** What scrolling passes, in order: the pages, with every project from the oldest to the newest after the whole tree. LinkedIn and the cafe are off the path: a visitor goes there by choosing it. */
  const stops = useMemo(
    () =>
      pages
        .filter((p) => !ASIDE.includes(p.id))
        .flatMap((p) => (p.id === "projects" ? [{ id: "projects", name: "Projects", dot: null }, ...worlds.map((w) => ({ id: w.id, name: w.name, dot: w.colors[3] }))] : [{ id: p.id === "home" ? "home" : `@${p.id}`, name: p.name, dot: null }])),
    [pages, worlds],
  );
  const newest = worlds.reduce<(typeof worlds)[number] | null>((a, b) => (!a || (b.changed ?? "") > (a.changed ?? "") ? b : a), null);
  const doom = useMemo(() => doomedPair(stars), [stars]);
  const [seen] = useState(() => remembered<string[]>(SEEN));
  const [knew] = useState(() => remembered<Record<string, string>>(CHANGED));
  const grew = useMemo(() => new Set(worlds.filter((w) => knew?.[w.id] && w.changed && w.changed > knew[w.id]).map((w) => w.id)), [knew, worlds]);
  const fresh = useMemo(() => new Set(seen ? worlds.filter((w) => !seen.includes(w.id)).map((w) => w.id) : []), [seen, worlds]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const world = useRef<World | null>(null);
  const labels = useRef(new Map<string, HTMLElement>());
  const riftLabels = useRef<(HTMLElement | null)[]>([]);
  const [ready, setReady] = useState(false);
  /** Nothing of the multiverse is built until someone asks for it. */
  const [entered, setEntered] = useState(false);
  const visitors = useVisitors(entered);
  const news = useNorns(entered ? keeper?.url : undefined);
  const [met, setMet] = useState<Who | null>(null);
  const [scene, setScene] = useState<Scene>("front");
  const [at, setAt] = useState<string | null>(null);
  const [sound, setSound] = useState(false);
  const switchSound = (on: boolean) => {
    setSound(on);
    try {
      localStorage.setItem(SOUND, on ? "on" : "off");
    } catch {
      /* private windows may refuse */
    }
  };
  const [listing, setListing] = useState(false);
  /** On a narrow screen the menu opens over the scene. */
  const [menu, setMenu] = useState(false);
  /** The resume lies open on top of everything. */
  const [reading, setReading] = useState(false);
  const resume = useCallback(() => setReading(true), []);
  const [search, setSearch] = useState("");
  const [clock, setClock] = useState<number | null>(null);
  const [passed, setPassed] = useState<number[]>([]);
  /** Counts the fights, so that each starts afresh. */
  const [round, setRound] = useState(0);
  /** On foot in a room, but not in front of what it shows. */
  const [away, setAway] = useState(false);
  const fightClock = useRef<((seconds: number) => void) | null>(null);
  /** The guide tells what happens in the collision and in the battle. True if she takes the line. */
  const narrator = useRef<Narrate | null>(null);
  /** The moment the tree is shown at, while the visitor looks at its growth. */
  const [when, setWhen] = useState<number | null>(null);
  const [today] = useState(() => Date.now());
  const [walked, setWalked] = useState(0.5);
  const [part, setPart] = useState(0);
  const latest = useRef({ calm, sound, worlds, doom, marks, pages, scene, data, keeper, news });
  latest.current = { calm, sound, worlds, doom, marks, pages, scene, data, keeper, news };

  // One check for each rift, each answered by something from the resume.
  const checks = useMemo(() => {
    const kinds = skills.categories.find((c) => /testing types/i.test(c.name))?.items ?? [];
    const proof = [...about.highlights.map((h) => `${h.label}: ${h.value}`), `${projects[0].title}: ${projects[0].stats[0].value} test cases`];
    return Array.from({ length: RIFTS }, (_, i) => ({ name: `${kinds[i] ?? "Next"} test`, proof: proof[i % proof.length] }));
  }, [skills, about, projects]);

  useEffect(() => {
    if (flat) return;
    const wait = window.setTimeout(() => void fetchWorld().catch(() => {}), 1200);
    return () => clearTimeout(wait);
  }, [flat]);
  useEffect(() => {
    if (!entered) return;
    if (flat || !canvasRef.current) {
      setReady(true);
      return;
    }
    let live = true;
    history.scrollRestoration = "manual";
    window.scrollTo(0, 0);
    Promise.all([fetchWorld(), fontReady("800 96px Saira")]).then(([{ createWorld }]) => {
      if (!live || !canvasRef.current) return;
      try {
        const made = createWorld({
          canvas: canvasRef.current,
          label: (id) => labels.current.get(id) ?? null,
          riftLabel: (i) => riftLabels.current[i] ?? null,
          onPick: (id) => visit(id),
          onNorn: (who) => meet(who),
          onDesk: (id) => visitPage(id),
          onRoom: (id, near) => {
            setWalked(0.1);
            setAt(`@${id}`);
            setAway(!near);
          },
          onClock: (seconds) => {
            setClock(seconds);
            if (seconds === 10) narrator.current?.("ten");
          },
          onSmash: () => setScene("smash"),
          onView: (view) => latest.current.scene === "incursion" && narrator.current?.(view),
          onFusion: (now) => {
            setScene("fusion");
            setPart(now);
          },
          onBattle: () => battle(),
          onFight: (seconds) => fightClock.current?.(seconds),
          onFail: () => setFlat(true),
        });
        world.current = made;
        const now = latest.current;
        made.setCalm(now.calm);
        made.setSound(now.sound);
        made.setDisplays(
          DISPLAYS.filter((id) => now.pages.some((p) => p.id === id)),
          Object.fromEntries(Object.entries(now.marks).map(([id, m]) => [id, m.length])),
          readingsOf(now.data, now.worlds),
          papersOf(now.data),
        );
        made.setUniverses(now.worlds);
        if (now.doom) made.setPair(now.worlds[now.doom.pair[0]], now.worlds[now.doom.pair[1]]);
        made.toDoor();
        made.warm().then(
          () => live && setReady(true),
          (error) => {
            console.error(error);
            if (live) setFlat(true);
          },
        );
      } catch (error) {
        console.error(error);
        setFlat(true);
      }
    }, () => live && setFlat(true));
    return () => {
      live = false;
      world.current?.dispose();
      world.current = null;
    };
    // The multiverse is built once; what changes in it is passed on below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flat, entered]);

  // Nothing is drawn behind the simple page.
  useEffect(() => world.current?.pause(scene === "front"), [scene, ready]);
  useEffect(() => void ((scene === "smash" || scene === "fusion" || scene === "held") && narrator.current?.(scene)), [scene]);
  useEffect(() => world.current?.setCalm(calm), [calm]);
  useEffect(() => world.current?.setVisitors(visitors), [visitors, ready]);
  useEffect(() => world.current?.setNorns(news?.awake ?? { urd: false, verdandi: false, skuld: false }), [news, ready]);
  useEffect(() => world.current?.setSound(sound), [sound]);
  // Some browsers let a page be heard only from within a tap, and the first one came before the sound was built.
  useEffect(() => {
    if (scene !== "roof" || !sound) return;
    const ready = () => world.current?.setSound(true);
    window.addEventListener("click", ready);
    return () => window.removeEventListener("click", ready);
  }, [scene, sound]);
  useEffect(() => {
    world.current?.setUniverses(worlds);
    if (doom) world.current?.setPair(worlds[doom.pair[0]], worlds[doom.pair[1]]);
    try {
      localStorage.setItem(SEEN, JSON.stringify(worlds.map((w) => w.id)));
      localStorage.setItem(CHANGED, JSON.stringify(Object.fromEntries(worlds.map((w) => [w.id, w.changed]))));
    } catch {
      /* private windows may refuse */
    }
  }, [worlds, doom]);

  const front = useCallback(() => {
    setScene("front");
    setAt(null);
    setListing(false);
    setMenu(false);
  }, []);
  const roof = useCallback(() => {
    // Whoever goes in hears the place, unless they once switched the sound off.
    try {
      setSound(localStorage.getItem(SOUND) !== "off");
    } catch {
      setSound(true);
    }
    setEntered(true);
    setScene("roof");
    setAt(null);
    setListing(false);
    world.current?.toDoor();
  }, []);
  const map = useCallback(() => {
    setScene("map");
    setAt(null);
    world.current?.enterMap();
  }, []);
  /** One of the three under the tree. */
  const meet = useCallback((who: Who) => {
    const { keeper } = latest.current;
    if (!keeper) return;
    setScene("map");
    setAt(keeper.id);
    setListing(false);
    setMet(who);
    world.current?.meet(who);
  }, []);
  const visit = useCallback((id: string) => {
    const { keeper, news } = latest.current;
    // To the one who works just now, or else to the first.
    if (id === keeper?.id) return meet(NORNS.find((who) => news?.awake[who]) ?? NORNS[0]);
    setScene("map");
    setAt(id);
    setListing(false);
    world.current?.visit(id);
  }, [meet]);
  const visitPage = useCallback((id: string) => {
    // Let the door open before the words come up.
    setWalked(latest.current.scene === "roof" ? 2.8 : 1.2);
    setScene("map");
    setAt(`@${id}`);
    setAway(false);
    setListing(false);
    world.current?.visitPlace(id);
  }, []);
  const leave = useCallback(() => {
    setAt(null);
    world.current?.overview();
  }, []);
  const collide = useCallback(() => {
    setScene("incursion");
    setAt(null);
    setListing(false);
    setPassed([]);
    setClock(null);
    world.current?.incursion();
    narrator.current?.("street");
  }, []);
  const letCollide = () => {
    if (world.current) return world.current.collide();
    setPart(FUSION_LINES.length - 1);
    setScene("fusion");
  };
  const seal = (i: number) => {
    if (passed.includes(i)) return;
    const now = [...passed, i];
    setPassed(now);
    world.current?.seal(i);
    if (now.length === RIFTS - 1) narrator.current?.("last");
    if (now.length === RIFTS) setScene("held");
  };

  const battle = useCallback(() => {
    setScene("battle");
    setAt(null);
    setListing(false);
    setRound((n) => n + 1);
    world.current?.battle();
    // Whoever fights again knows him.
    if (latest.current.scene !== "battle" && latest.current.scene !== "fallen") narrator.current?.("lord");
  }, []);
  const won = useCallback(() => setScene("fallen"), []);
  const replant = () => {
    setScene("map");
    setAt(null);
    world.current?.plantAgain();
  };

  useEffect(() => {
    if (scene !== "map" || at || listing) setWhen(null);
  }, [scene, at, listing]);
  useEffect(() => world.current?.replay(when === null ? null : (w) => growthAt(w, when, today)), [when, today, worlds]);

  const index = worlds.findIndex((w) => w.id === at);
  const here = worlds.find((w) => w.id === at) ?? null;
  const page = at?.startsWith("@") ? pages.find((p) => `@${p.id}` === at) : undefined;
  const current: PageId | null = scene === "roof" ? "home" : scene !== "map" ? null : (page?.id ?? "projects");
  const go = useCallback(
    (id: string) => {
      setMenu(false);
      if (id === "home") roof();
      else if (id === "projects") map();
      else if (id.startsWith("@")) visitPage(id.slice(1));
      else visit(id);
    },
    [roof, map, visit, visitPage],
  );
  const open = useCallback((id: PageId) => go(id === "home" || id === "projects" ? id : `@${id}`), [go]);
  const stand = scene === "roof" ? 0 : stops.findIndex((s) => s.id === (at ?? "projects"));
  /** One stop along the journey. From a place beside it every way leads back to it. */
  const step = useCallback(
    (by: number) => {
      const next = stand < 0 ? (at === "@cafe" ? "@atrium" : "@control") : stops[stand + by]?.id;
      if (next) go(next);
    },
    [stand, stops, at, go],
  );
  const stopAt = (i: number) => (stops[i] ? { name: stops[i].name, go: () => go(stops[i].id) } : null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (reading) return;
      if (e.key === "Escape" && menu) return setMenu(false);
      if ((scene !== "map" && scene !== "roof") || e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "Escape") {
        if (listing) setListing(false);
        else if (at) leave();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [scene, menu, listing, at, step, leave, reading]);

  // Scrolling is a journey through every page and every project.
  useScrollSteps((by) => {
    if (menu || reading) return;
    if (scene === "roof" || scene === "map") step(by);
  });

  /** The world on the tree that belongs to a place the guide names, if it names one. */
  const worldAt = (where: string) => {
    const [kind, id] = where.split(":");
    if (kind === "world") return worlds.find((w) => w.id === id);
    const same = (url: string) => url.toLowerCase().replace(/\.git$/, "");
    const url = projects.find((p) => p.id === id)?.links[0]?.url;
    return worlds.find((w) => (kind === "repo" ? w.url.endsWith(`/${id}`) : kind === "project" && url && same(w.url) === same(url)));
  };
  const placeOf = (where: string) => {
    if (/^(world|repo|project):/.test(where)) return `See ${worldAt(where)?.name ?? "the projects"}`;
    const known: Record<string, string> = { resume: "Open the resume", simple: scene === "front" ? "" : "Open the simple page", collision: two ? "Go to the collision" : "", battle: "Go to the battle", home: scene === "front" ? "Enter the multiverse" : "Go to the entrance" };
    return known[where] ?? (pages.some((p) => p.id === where) ? `Go to ${pages.find((p) => p.id === where)!.name}` : null);
  };
  const guided = (where: string) => {
    if (where === "resume") return resume();
    if (where === "simple") return front();
    if (scene === "front") {
      // The simple page has everything but the places to play.
      const spot = document.getElementById(`sp-${where.split(":").at(-1)}`) ?? (/^(world|repo|project):/.test(where) ? document.getElementById("sp-projects") : null);
      return spot ? spot.scrollIntoView() : roof();
    }
    if (where === "collision") return collide();
    if (where === "battle") return battle();
    const there = worldAt(where);
    if (there) visit(there.id);
    else if (/:/.test(where)) map();
    else open(where as PageId);
  };

  const found = worlds.filter((w) => `${w.name} ${w.language ?? ""} ${w.about ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()));
  const two = doom?.pair.map((i) => worlds[i]);
  const flatList = flat && scene === "map" && !at;
  const fight = scene === "battle" || scene === "fallen";
  const over = scene === "incursion" || scene === "smash" || scene === "fusion";
  const still = flat || calm;

  return (
    <main className="mv" data-scene={scene} data-flat={flat || undefined} data-page={page?.id} style={{ "--glow": here?.colors[3] ?? "#f0b469" } as CSSProperties}>
      {entered && !flat && <canvas ref={canvasRef} className="mv-canvas" aria-hidden="true" />}
      {(flat || !ready) && <div className="mv-still" aria-hidden="true" />}
      {scene === "front" && <Simple data={data} worlds={worlds} takenOn={takenOn} onEnter={roof} onResume={resume} />}

      <header className="mv-top" data-ui hidden={scene === "front"}>
        <span className="mv-ends">
          <button className="mv-name" onClick={roof}>
            {personal.name}
          </button>
          <button className="mv-exit" onClick={front}>
            Simple page
          </button>
        </span>
        <button className="mv-menu" aria-expanded={menu} aria-controls="mv-menu" onClick={() => setMenu(!menu)}>
          {menu ? "Close" : "Menu"}
        </button>
        <div id="mv-menu" data-open={menu || undefined}>
          <nav aria-label="Pages">
            {pages.filter((p) => !ROOMS.includes(p.id)).map((p) => (
              <button key={p.id} aria-current={p.id === current ? "page" : undefined} onClick={() => open(p.id)}>
                {p.name}
              </button>
            ))}
          </nav>
          <div role="group" aria-label="Play">
            {two && (
              <button aria-current={over || undefined} onClick={() => (setMenu(false), collide())}>
                Collision
              </button>
            )}
            <button aria-current={fight || undefined} onClick={() => (setMenu(false), battle())}>
              Battle
            </button>
            {!flat && (
              <button aria-pressed={sound} onClick={() => switchSound(!sound)}>
                {sound ? "Sound on" : "Sound off"}
              </button>
            )}
            {!flat && asked && (
              <button aria-pressed={!calm} onClick={() => setCalm(!calm)}>
                {calm ? "Motion off" : "Motion on"}
              </button>
            )}
          </div>
        </div>
      </header>

      {scene === "roof" && (
        <section className="mv-title" data-ui>
          <h1>
            {personal.name.split(" ").map((word) => (
              <span key={word}>{word} </span>
            ))}
          </h1>
          <p className="mv-lead">
            {personal.role} in {personal.location.split(",")[0]}. {count} projects, each its own universe, all on one tree that grows with the work.
          </p>
          {undecided && !flat ? (
            <div className="mv-ask">
              <p>Your device asks for less motion, so the journey, the cut scene and the battle would stand still.</p>
              <p className="mv-row">
                <button className="mv-button mv-solid" onClick={() => setCalm(false)}>
                  Play with full motion
                </button>
                <button className="mv-button" onClick={() => setCalm(true)}>
                  Keep it still
                </button>
              </p>
            </div>
          ) : (
            <p className="mv-row">
              <button className="mv-button mv-solid" disabled={!ready} onClick={() => step(1)}>
                {ready ? "Open the door" : "Building the multiverse"}
              </button>
              <button className="mv-button" onClick={map}>
                Straight to the projects
              </button>
              {two && (
                <button className="mv-button mv-danger" onClick={collide}>
                  Stop two from colliding
                </button>
              )}
            </p>
          )}
        </section>
      )}

      {(scene === "map" || fight) && !flat && (
        <div className="mv-labels" inert={scene === "battle"}>
          {keeper &&
            NORNS.map((who) => (
              <button key={who} className="mv-over" ref={(el) => void (el ? labels.current.set(`norn:${who}`, el) : labels.current.delete(`norn:${who}`))} onClick={() => meet(who)}>
                <span>{JOBS[who].name}</span>
              </button>
            ))}
          {stars.map((w) => (
            <button
              key={w.id}
              ref={(el) => {
                if (el) labels.current.set(w.id, el);
                else labels.current.delete(w.id);
              }}
              onClick={() => visit(w.id)}
            >
              <span>
                {w.name}
                {fresh.has(w.id) ? <em>new</em> : grew.has(w.id) && <em>grew</em>}
              </span>
            </button>
          ))}
          {scene === "map" &&
            pages.map((p) => (
              <button key={p.id} className="mv-sign" ref={(el) => void (el ? labels.current.set(`@${p.id}`, el) : labels.current.delete(`@${p.id}`))} aria-label={p.name} onClick={() => open(p.id)}>
                <span>{p.id === "projects" ? "Go out to the projects" : "Walk over"}</span>
              </button>
            ))}
          {scene === "map" &&
            page &&
            marks[page.id]?.map((m, i) => (
              <a key={`${page.id}/${i}`} className="mv-mark" href={m.url} target="_blank" rel="noreferrer" ref={(el) => void (el ? labels.current.set(`@${page.id}/${i}`, el) : labels.current.delete(`@${page.id}/${i}`))}>
                <span>{m.text}</span>
              </a>
            ))}
        </div>
      )}

      {scene === "map" && !at && when !== null && <Growth worlds={stars} time={when} today={today} calm={calm} onTime={setWhen} onClose={() => setWhen(null)} />}
      {scene === "map" && !at && when === null && (
        <div className="mv-bar" data-ui>
          <p>
            {fresh.size > 0 && <strong>{fresh.size === 1 ? "1 new universe since your last visit. " : `${fresh.size} new universes since your last visit. `}</strong>}
            {grew.size > 0 && <strong>{grew.size === 1 ? "1 grew since your last visit. " : `${grew.size} grew since your last visit. `}</strong>}
            {stars.length} universes{keeper && " and the three Norns who look after them"}, {takenOn ? `as GitHub had them on ${day(takenOn)}.` : "live from GitHub."}
            {!flat && " Scroll to travel from one to the next, or click any of them."}
          </p>
          {!flat && (
            <span className="mv-row">
              <button className="mv-button" aria-expanded={listing} onClick={() => setListing(!listing)}>
                {listing ? "Close the list" : "Find a project"}
              </button>
              <button className="mv-button mv-solid" onClick={() => (setListing(false), setWhen(calm ? today : Date.parse(worlds[0].born)))}>
                Watch it grow
              </button>
            </span>
          )}
        </div>
      )}
      {scene === "map" && !at && (listing || flatList) && (
        <section className="mv-list" data-ui aria-label="All universes">
          <label>
            Find a project
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Java, Amazon, chatbot" />
          </label>
          <ul>
            {found.map((w) => (
              <li key={w.id}>
                <button onClick={() => visit(w.id)}>
                  <Orb world={w} size={flat ? "4.5rem" : "2rem"} />
                  <span>
                    {w.name}
                    <small>{[w.language, w.born.slice(0, 4), STAGES[stageOf(daysOf(w))].name.toLowerCase()].filter(Boolean).join(", ")}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {found.length === 0 && <p>No project matches. Try a language, such as Python.</p>}
        </section>
      )}

      {scene === "map" && !flatList && !listing && (
        <nav className="mv-rail" data-ui aria-label="Journey">
          {stops.map((stop, i) => (
            <button key={stop.id} aria-current={i === stand || undefined} aria-label={stop.name} data-page={!stop.dot || undefined} style={{ "--dot": stop.dot ?? undefined } as CSSProperties} onClick={() => go(stop.id)}>
              <span>{stop.name}</span>
            </button>
          ))}
        </nav>
      )}

      {scene === "map" && page && !away && !ROOMS.includes(page.id) && <Page id={page.id} name={page.name} data={data} before={stand < 0 ? null : stopAt(stand - 1)} after={stand < 0 ? null : stopAt(stand + 1)} onGo={open} onResume={resume} wait={still ? 0 : walked} />}
      {scene === "map" && page && page.id !== "control" && page.id !== "home" && (away || ROOMS.includes(page.id)) && (
        <section className="mv-bar mv-control" data-ui aria-labelledby="mv-room">
          <div>
            <h2 id="mv-room">{page.name}</h2>
            <p>
              Floor {FLOOR_OF[page.id]} of 3. {ROOMS.includes(page.id) ? ROOM_LINES[page.id] : "Walk up to the display to read about it, or just look around."}
              {!flat && page.id === "lobby" && <> Drag to look around, and tap where you want to go<span className="mv-keys">, or use W, A, S and D, with Shift to run</span>.</>}
            </p>
          </div>
          <span className="mv-row">
            {page.id === "lobby" && (
              <button className="mv-button" onClick={map}>
                Straight to the projects
              </button>
            )}
            {page.id === "atrium" && (
              <button className="mv-button" onClick={() => open("cafe")}>
                Coffee first
              </button>
            )}
            {!ROOMS.includes(page.id) && (
              <button className="mv-button" onClick={() => open(page.id)}>
                Read about it
              </button>
            )}
            <button className="mv-button mv-solid" onClick={() => step(1)}>
              {page.id === "cafe" ? "Back to the atrium" : `Go to ${stops[stand + 1]?.name ?? "the next stop"}`}
            </button>
          </span>
        </section>
      )}
      {scene === "map" && page && page.id !== "home" && !flat && (away || ROOMS.includes(page.id)) && <Stick onMove={(x, y) => world.current?.setStick(x, y)} />}
      {scene === "map" && page?.id === "control" && (
        <section className="mv-bar mv-control" data-ui aria-labelledby="mv-control">
          <div>
            <h2 id="mv-control">Control room</h2>
            <p>
              Out there is everything I have built: {count} projects on one tree. {newest?.changed && `The latest work on it was ${newest.name}, on ${day(newest.changed)}.`} {visitors && visitorsLine(visitors)}
              {!flat && <> Drag to look around, and tap the floor to walk<span className="mv-keys">, or use W, A, S and D</span>.</>}
            </p>
          </div>
          <span className="mv-row">
            <button className="mv-button" onClick={() => step(-1)}>
              Back to the rooms
            </button>
            <button className="mv-button" onClick={() => open("linkedin")}>
              LinkedIn
            </button>
            <button className="mv-button" onClick={() => open("contact")}>
              Contact
            </button>
            <button className="mv-button mv-solid" onClick={() => step(1)}>
              Go out to the projects
            </button>
          </span>
        </section>
      )}
      {here && (
        <>
          {flat && (
            <div className="mv-flat-world">
              <Orb world={here} size="min(38vw, 60vh)" />
            </div>
          )}
          <WorldPanel
            world={here}
            place={here === keeper ? "The three Norns, at the roots of the tree" : `Universe ${index + 1} of ${stars.length}`}
            instead={here === keeper ? <Norns news={news} met={met} onMeet={flat ? undefined : meet} /> : undefined}
            isNew={fresh.has(here.id)}
            before={worlds[(index - 1 + count) % count]}
            after={worlds[(index + 1) % count]}
            onVisit={visit}
            onBack={leave}
          />
        </>
      )}

      {(scene === "incursion" || scene === "held") && two && (
        <>
          <div className="mv-alarm" data-ui>
            {scene === "incursion" ? (
              <>
                <h2>{clock !== null && !flat && !calm ? `Impact in ${clock}` : "Two universes are colliding"}</h2>
                <p>
                  <strong>{two[0].name}</strong> and <strong>{two[1].name}</strong> {doom?.twins ? "share one name" : "are the two newest"}, and the sky has no room for both. Run the{" "}
                  {RIFTS} tests to close the rifts.
                </p>
                <p className="mv-row">
                  <button className="mv-button mv-danger" onClick={letCollide}>
                    Let them collide
                  </button>
                </p>
              </>
            ) : (
              <>
                <h2>Both universes hold</h2>
                <p>All {RIFTS} tests passed. This is what I do: find the break before anyone else falls through it.</p>
                <p className="mv-row">
                  <button className="mv-button mv-solid" onClick={battle}>
                    Find who pushed them
                  </button>
                  <button className="mv-button" onClick={map}>
                    Enter the multiverse
                  </button>
                </p>
              </>
            )}
            <ul className="mv-proof" aria-live="polite">
              {passed.map((i) => (
                <li key={i}>
                  <strong>{checks[i].name} passed.</strong> {checks[i].proof}
                </li>
              ))}
            </ul>
          </div>
          {scene === "incursion" && (
            <div className="mv-rifts" data-ui>
              {checks.map((c, i) => (
                <button key={c.name} ref={(el) => void (riftLabels.current[i] = el)} hidden={passed.includes(i)} onClick={() => seal(i)}>
                  <span>Run {c.name.toLowerCase().replace("uat", "UAT")}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {fight && <Battle key={round} count={stars.length} name={personal.name.split(" ")[0]} turns={still} world={world} clock={fightClock} narrator={narrator} onWon={won} onAgain={battle} onReturn={replant} />}

      {scene === "fusion" && (
        <div className="mv-opening" data-ui>
          <p key={part} className="mv-line" aria-live="polite">
            {FUSION_LINES[part](stars.length)}
          </p>
          <button className={still ? "mv-button mv-solid" : "mv-button"} onClick={battle}>
            {still ? "Go to the battle" : "Skip to the battle"}
          </button>
        </div>
      )}
      <Guide
        hidden={menu || reading || ((scene === "roof" || scene === "map") && !ready && !flat)}
        worlds={worlds}
        newest={newest}
        calm={calm}
        place={scene !== "map" || listing || when !== null ? null : here ? "this project" : !at ? "this tree" : page?.id === "home" ? null : page?.id === "linkedin" || page?.id === "contact" ? "this desk" : "this room"}
        spot={scene === "map" ? `map:${at ?? ""}` : scene}
        onGo={guided}
        placeOf={placeOf}
        onTalk={(on, soft) => world.current?.stepBack(on, soft)}
        narrator={narrator}
      />
      {reading && (
        <Resume file={personal.resumeFile} email={data.contact.email} onClose={() => setReading(false)} />
      )}
    </main>
  );
}
