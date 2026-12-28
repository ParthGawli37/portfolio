import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { githubUsernameFromUrl, useGithubRepos } from "../hooks/useGithubRepos";
import { usePortfolioData } from "../hooks/usePortfolioData";
import { fontReady, hasWebgl, useCalm } from "../lib/motion";
import { useNorns } from "../lib/norns";
import { useVisitors, visitorsLine } from "../lib/visitors";
import Battle from "../multiverse/Battle";
import Guide, { type Narrate } from "../multiverse/guide/Guide";
import Norns from "../multiverse/Norns";
import Orb from "../multiverse/Orb";
import Page from "../multiverse/Page";
import Resume from "../multiverse/Resume";
import Simple from "../multiverse/Simple";
import WorldPanel from "../multiverse/WorldPanel";
import { ASIDE, DISPLAYS, FLOOR_OF, ROOMS, marksOf, pagesOf, readingsOf, type PageId } from "../multiverse/pages";
import { NORNS, type Who } from "../multiverse/norns-who";
import { papersOf } from "../multiverse/props";
import { createSound } from "../multiverse/sound";
import Stick from "../multiverse/Stick";
import { RIFTS, STAGES, allUniverses, day, daysOf, doomedPair, isKeeper, stageOf, type Universe } from "../multiverse/universes";
import { useScrollSteps } from "../multiverse/useScrollSteps";
import type { World } from "../multiverse/world";
import { PAINTED, clipOf, fetchAhead } from "./media";
import Planet from "./Planet";
import Stage, { type Shot } from "./Stage";
import { useSideways } from "./useSideways";
import type { Walk } from "./walk";
import "../multiverse/multiverse.css";
import "../multiverse/simple.css";
import "./pocket.css";

type Scene = "front" | "inside" | "collision" | "held" | "smash" | "battle" | "fallen";
const SOUND = "sound";
/** Tells the 3D scene where to go: a room, the tree, or a planet. */
const send = (scene: Walk, to: string) => (to === "projects" ? scene.overview() : to.startsWith("@") ? scene.visit(to.slice(1)) : scene.planet(to));
const ROOM_LINES: Partial<Record<PageId, string>> = {
  lobby: "You are in. Go through the arch, or have a look round first.",
  atrium: "Every room off these balconies holds a part of my story. The control room is at the top.",
  cafe: "Nothing to read here. Have a look out of the window.",
};
/** What is said during the crash, and from which second. */
const SMASH_LINES = [
  { from: 0, say: "Nobody ran the tests in time." },
  { from: 11.8, say: "The crash tears the sky open." },
  { from: 15.3, say: "Universe hits universe." },
  { from: 20.4, say: "What is left becomes one battle world. And someone rules it." },
];

/** The multiverse for phones: light rooms to walk through, with the words over the whole screen. Only the crash is a film. */
export default function Pocket() {
  const { calm, undecided, setCalm } = useCalm();
  const data = usePortfolioData();
  const { personal, projects } = data;
  const github = data.socialLinks.find((s) => s.icon === "github");
  const username = github ? githubUsernameFromUrl(github.url) : null;
  const { repos, takenOn } = useGithubRepos(username);
  const worlds = useMemo(() => allUniverses(repos.filter((r) => !r.fork && r.name !== username), data), [repos, username, data]);
  const pages = useMemo(() => pagesOf(data), [data]);
  const stops = useMemo(
    () => pages.filter((p) => !ASIDE.includes(p.id)).flatMap((p) => (p.id === "projects" ? [{ id: "projects", name: "Projects" }, ...worlds.map((w) => ({ id: w.id, name: w.name }))] : [{ id: `@${p.id}`, name: p.name }])),
    [pages, worlds],
  );
  /** Every project but one hangs on the tree as a star. That one is the three Norns under it. */
  const stars = useMemo(() => worlds.filter((w) => !isKeeper(w)), [worlds]);
  const keeper = worlds.find(isKeeper);
  const doom = useMemo(() => doomedPair(stars), [stars]);
  const two = doom?.pair.map((i) => worlds[i]);
  const newest = worlds.reduce<Universe | null>((a, b) => (!a || (b.changed ?? "") > (a.changed ?? "") ? b : a), null);
  const checks = useMemo(() => {
    const kinds = data.skills.categories.find((c) => /testing types/i.test(c.name))?.items ?? [];
    return Array.from({ length: RIFTS }, (_, i) => `${kinds[i] ?? "Next"} test`);
  }, [data]);

  const [scene, setScene] = useState<Scene>("front");
  const [at, setAt] = useState("@home");
  /** The 3D scene: it wakes up when someone enters, and pictures stand in for it where it cannot run. */
  const [live, setLive] = useState<"off" | "waking" | "on" | "failed">("off");
  /** The visitor walked off by themselves, and no longer needs to be told where they are. */
  const [strolled, setStrolled] = useState(false);
  const [knows, setKnows] = useState(false);
  const [arrived, setArrived] = useState(false);
  /** The words are put aside to look around. */
  const [looking, setLooking] = useState(false);
  const [menu, setMenu] = useState(false);
  const [listing, setListing] = useState(false);
  const [search, setSearch] = useState("");
  const [reading, setReading] = useState(false);
  const [passed, setPassed] = useState<number[]>([]);
  const [clock, setClock] = useState<number | null>(null);
  const [line, setLine] = useState(0);
  const [round, setRound] = useState(0);
  const [sound, setSound] = useState(false);
  const { sideways, turn, back: turnBack } = useSideways();
  const music = useRef<ReturnType<typeof createSound> | null>(null);
  const narrator = useRef<Narrate | null>(null);
  const world = useRef<World | null>(null);
  const beat = useRef<((seconds: number) => void) | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const signs = useRef<HTMLDivElement>(null);
  const engine = useRef<Walk | null>(null);

  const switchSound = (on: boolean) => {
    setSound(on);
    try {
      localStorage.setItem(SOUND, on ? "on" : "off");
    } catch {
      /* private windows may refuse */
    }
  };
  useEffect(() => {
    if (sound) music.current ??= createSound(true);
    music.current?.setOn(sound);
  }, [sound]);
  useEffect(() => () => music.current?.stop(), []);
  // Some browsers let a page be heard only from within a tap.
  useEffect(() => {
    if (!sound || at !== "@home") return;
    const wake = () => music.current?.setOn(true);
    window.addEventListener("click", wake);
    return () => window.removeEventListener("click", wake);
  }, [sound, at]);

  const page = scene === "inside" && at.startsWith("@") ? pages.find((p) => `@${p.id}` === at) : undefined;
  const here = scene === "inside" ? worlds.find((w) => w.id === at) : undefined;
  const tree = scene === "inside" && at === "projects";
  const fight = scene === "battle" || scene === "fallen";
  const outside = !!here || tree;

  const room = page && page.id !== "home" && ROOMS.includes(page.id) ? page : null;
  const words = (page && page.id !== "home" && !room) || here;

  const [met, setMet] = useState<Who | null>(null);
  const news = useNorns(live !== "off" ? keeper?.url : undefined);
  const latest = useRef({ goTo: (_to: string, _who?: Who) => {}, scene, at, keeper, news });
  const goTo = useCallback(
    (to: string, who?: Who) => {
      // To the Norn who was asked for, or who works just now, or else to the first.
      const norn = to === latest.current.keeper?.id ? (who ?? NORNS.find((n) => latest.current.news?.awake[n]) ?? NORNS[0]) : null;
      setMet(norn);
      const from = scene === "inside" ? at : "";
      setScene("inside");
      setAt(to);
      setArrived(false);
      setLooking(false);
      setListing(false);
      setMenu(false);
      setStrolled(false);
      if (norn) engine.current?.meet(norn);
      else if (engine.current) send(engine.current, to);
      // The scene itself lets the door and the wormhole be heard.
      if (from !== to && (!engine.current || to === "projects" || (to.startsWith("@") && to !== "@lobby"))) music.current?.travel();
    },
    [scene, at],
  );
  const enter = useCallback(() => {
    try {
      setSound(localStorage.getItem(SOUND) !== "off");
    } catch {
      setSound(true);
    }
    setLive((was) => (was === "off" ? "waking" : was));
    goTo("@home");
  }, [goTo]);
  const front = () => {
    setScene("front");
    setMenu(false);
    setSound(false);
  };
  const stand = stops.findIndex((s) => s.id === at);
  const next = stand < 0 ? { id: at === "@cafe" ? "@atrium" : "@control", name: at === "@cafe" ? "Atrium" : "Control room" } : stops[stand + 1];
  const before = stand < 0 ? undefined : stops[stand - 1];
  const step = (by: number) => {
    const to = by > 0 ? next : before;
    if (to) goTo(to.id);
  };
  useScrollSteps((by) => {
    if (scene === "inside" && !menu && !reading && !listing && (at === "@home" || (words && !looking))) step(by);
  });

  const collide = () => {
    setScene("collision");
    setArrived(false);
    setPassed([]);
    setClock(null);
    setMenu(false);
    music.current?.slam();
    narrator.current?.("street");
  };
  const smash = () => {
    setScene("smash");
    setLine(0);
    setArrived(false);
    music.current?.worlds(1.2);
    narrator.current?.("smash");
  };
  const battle = useCallback(() => {
    setScene("battle");
    setMenu(false);
    setRound((n) => n + 1);
    engine.current?.battle();
    music.current?.slam();
  }, []);
  const seal = (i: number) => {
    const all = [...passed, i];
    setPassed(all);
    music.current?.seal(all.length);
    if (all.length === RIFTS - 1) narrator.current?.("last");
    if (all.length < RIFTS) return;
    setScene("held");
    narrator.current?.("held");
  };
  const leaveFight = () => {
    turnBack();
    goTo("projects");
  };
  const won = useCallback(() => setScene("fallen"), []);

  // The fight goes on only while the phone is held sideways.
  const fighting = scene === "battle" && sideways && !menu && !reading;
  const introduced = useRef(false);
  useEffect(() => {
    if (!fighting) return;
    if (!introduced.current) narrator.current?.("lord");
    introduced.current = true;
  }, [fighting]);

  // The scene is told where the visitor is. What it tells in turn is heard by the latest page.
  const film = scene === "collision" || scene === "held" || scene === "smash";
  useEffect(() => void (latest.current = { goTo, scene, at, keeper, news }));
  const waking = live !== "off";
  const visitors = useVisitors(waking);
  useEffect(() => engine.current?.setNorns(news?.awake ?? { urd: false, verdandi: false, skuld: false }), [news, live]);
  const shown = useMemo(
    () => ({
      worlds,
      displays: DISPLAYS.filter((id) => pages.some((p) => p.id === id)),
      counts: Object.fromEntries(Object.entries(marksOf(data)).map(([id, m]) => [id, m.length])),
      readings: readingsOf(data, worlds),
      papers: papersOf(data),
    }),
    [data, pages, worlds],
  );
  const given = useRef("");
  const keyOf = (all: Universe[]) => all.map((w) => w.id).join();
  useEffect(() => {
    if (!waking) return;
    let gone = false;
    const fail = () => {
      if (gone) return;
      engine.current = world.current = null;
      setLive("failed");
      setArrived(true);
    };
    void (async () => {
      if (!hasWebgl()) return fail();
      const [{ createWalk }] = await Promise.all([import("./walk"), fontReady("800 96px Saira")]);
      if (gone) return;
      const made = createWalk({
        canvas: canvas.current!,
        signs: signs.current!,
        sound: () => music.current,
        onRoom(id) {
          setAt(`@${id}`);
          setLooking(true);
        },
        onDesk: (id) => latest.current.goTo(id === "projects" ? id : `@${id}`),
        onStar: (id) => latest.current.goTo(id),
        onNorn: (who) => latest.current.goTo(latest.current.keeper!.id, who),
        onArrive: () => setArrived(true),
        onFight: (seconds) => beat.current?.(seconds),
        onFail: fail,
      });
      made.setData(shown);
      given.current = keyOf(shown.worlds);
      const now = latest.current;
      if (now.scene === "battle") made.battle();
      else if (now.at === now.keeper?.id) made.meet(NORNS[0]);
      else send(made, now.at);
      engine.current = made;
      world.current = { fight: made.fight } as World;
      await made.start();
      if (!gone && engine.current) setLive("on");
    })().catch((reason: unknown) => {
      console.error("The 3D scene could not start:", reason);
      fail();
    });
    return () => {
      gone = true;
      engine.current?.dispose();
      engine.current = world.current = null;
    };
    // It is made once. What changes later is handed over below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waking]);
  useEffect(() => {
    if (live !== "on" || given.current === keyOf(shown.worlds)) return;
    given.current = keyOf(shown.worlds);
    engine.current?.setData(shown);
  }, [live, shown]);
  useEffect(() => engine.current?.setCalm(calm), [calm, live]);
  useEffect(() => engine.current?.setVisitors(visitors), [visitors, live]);
  const rests = scene === "front" || film || menu || reading || (fight && !sideways);
  useEffect(() => engine.current?.pause(rests), [rests, live]);
  const covered = listing || (!!words && arrived && !looking);
  useEffect(() => engine.current?.setCovered(covered), [covered, live]);

  const shot: Shot = film ? { key: scene === "smash" ? "smash" : "collision", clip: scene === "smash" ? "smash" : "collision", loop: scene === "smash" ? "smash" : "collision", full: true } : { key: fight ? "battle" : at, loop: fight ? "battle" : here ? "space" : at.replace("@", ""), full: fight };

  // The music knows where the visitor is, as in the big scene.
  useEffect(() => {
    if (!sound) return;
    if (fight) music.current?.play(scene === "fallen" ? "tree" : "battle");
    else if (scene === "collision") music.current?.play("city", 0.5);
    else if (scene === "smash") music.current?.play("fusion", 0.6);
    else if (scene === "held" || outside) music.current?.play("tree");
    else music.current?.play(["@control", "@linkedin", "@contact", "@home"].includes(at) ? "hall" : "lounge", 1);
    music.current?.dread(scene === "collision" ? 0.7 : fight && scene !== "fallen" ? 0.7 : 0);
  }, [sound, scene, fight, outside, at]);

  useEffect(() => {
    if (calm || live !== "on") return;
    fetchAhead(clipOf("collision"));
    if (scene === "collision") fetchAhead(clipOf("smash"));
  }, [scene, live, calm]);

  const arrive = useCallback((played: boolean) => {
    setArrived(true);
    // Without the film the visitor goes on by a button.
    if (!played) return void (scene === "smash" && setLine(SMASH_LINES.length - 1));
    if (scene === "collision") smash();
    else if (scene === "smash") battle();
    // `smash` only sets what is shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, battle]);
  const tick = (now: number, long: number) => {
    if (scene === "collision") {
      const left = Math.max(0, Math.ceil(long - now));
      if (left !== clock) setClock(left);
      if (left === 10 && clock === 11) narrator.current?.("ten");
      if (left < 6 && left !== clock) music.current?.beat();
    } else if (scene === "smash") setLine(SMASH_LINES.findLastIndex((l) => now >= l.from));
  };

  const open = useCallback((id: PageId) => goTo(id === "projects" ? id : `@${id}`), [goTo]);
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
    if (where === "resume") return setReading(true);
    if (where === "simple") return front();
    if (scene === "front") {
      const spot = document.getElementById(`sp-${where.split(":").at(-1)}`) ?? (/^(world|repo|project):/.test(where) ? document.getElementById("sp-projects") : null);
      return spot ? spot.scrollIntoView() : enter();
    }
    if (where === "collision") return collide();
    if (where === "battle") return battle();
    const there = worldAt(where);
    if (there) goTo(there.id);
    else if (/:/.test(where)) goTo("projects");
    else open(where as PageId);
  };

  const found = worlds.filter((w) => `${w.name} ${w.language ?? ""} ${w.about ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()));
  const index = here ? worlds.indexOf(here) : -1;
  const roaming = live === "on" && !!page && page.id !== "home" && arrived && (!!room || looking) && !menu && !reading;
  const spot = scene === "front" ? "front" : at === "@home" && scene === "inside" ? "roof" : scene === "inside" ? `map:${tree ? "" : at}` : scene === "collision" ? "incursion" : scene === "smash" ? "fusion" : scene;

  return (
    <main className="mv pk" data-scene={scene} data-words={(words && arrived && !looking) || undefined} data-world={here ? "" : undefined} style={{ "--glow": here?.colors[3] ?? "#f0b469" } as CSSProperties}>
      {live !== "off" && live !== "failed" && (
        <div className="pk-live" hidden={scene === "front" || film}>
          <canvas ref={canvas} aria-hidden="true" onPointerDown={() => setStrolled(true)} />
          <div ref={signs} className="pk-signs" aria-hidden="true" />
        </div>
      )}
      {scene === "front" ? (
        <Simple data={data} worlds={worlds} takenOn={takenOn} onEnter={enter} onResume={() => setReading(true)} />
      ) : (
        (film || live !== "on") && <Stage shot={shot} calm={calm} hold={film && live === "waking"} paused={menu || scene === "held"} onArrive={arrive} onTime={tick} />
      )}
      {scene === "inside" && outside && !(here === keeper && live === "on") && <Planet world={here ?? worlds[0]} painted={here && PAINTED.includes(here.id) ? here.id : PAINTED[Math.max(0, index) % PAINTED.length]} calm={calm} shown={!!here && arrived} />}
      {scene !== "front" && <div className="pk-shade" aria-hidden="true" />}

      <header className="mv-top" data-ui hidden={scene === "front"}>
        <span className="mv-ends">
          <button className="mv-name" onClick={() => goTo("@home")}>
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
            {pages.map((p) => (
              <button key={p.id} aria-current={p.id === page?.id || (p.id === "projects" && outside) ? "page" : undefined} onClick={() => open(p.id)}>
                {p.name}
              </button>
            ))}
          </nav>
          <div role="group" aria-label="Play">
            {two && <button onClick={collide}>Collision</button>}
            <button onClick={battle}>Battle</button>
            <button aria-pressed={sound} onClick={() => switchSound(!sound)}>
              {sound ? "Sound on" : "Sound off"}
            </button>
          </div>
        </div>
      </header>

      {page?.id === "home" && (
        <section className="mv-title pk-title" data-ui>
          <h1>{personal.name}</h1>
          <p className="mv-lead">
            {personal.role} in {personal.location.split(",")[0]}. {worlds.length} projects, each its own universe, all on one tree that grows with the work.
          </p>
          {undecided && (
            <div className="mv-ask">
              <p>Your phone asks for less motion, so everything here would stand still.</p>
              <p className="mv-row">
                <button className="mv-button mv-solid" onClick={() => setCalm(false)}>
                  Play with full motion
                </button>
                <button className="mv-button" onClick={() => setCalm(true)}>
                  Keep it still
                </button>
              </p>
            </div>
          )}
          <p className="mv-row" hidden={undecided}>
            <button className="mv-button mv-solid" onClick={() => step(1)}>
              Open the door
            </button>
            <button className="mv-button" onClick={() => goTo("projects")}>
              Straight to the projects
            </button>
            {two && (
              <button className="mv-button mv-danger" onClick={collide}>
                Stop two from colliding
              </button>
            )}
          </p>
        </section>
      )}

      {page && (room || roaming) && arrived && (
        <section key={page.id} className="pk-room pk-place" data-ui data-short={strolled || !room || undefined}>
          <h2>{page.name}</h2>
          {room && (
            <>
              <p>
                {room.id === "control" ? `Out there is everything I have built: ${worlds.length} projects on one tree.${newest?.changed ? ` The latest work on it was ${newest.name}, on ${day(newest.changed)}.` : ""}${visitors ? ` ${visitorsLine(visitors)}` : ""}` : `Floor ${FLOOR_OF[room.id]} of 3. ${ROOM_LINES[room.id]}`}
              </p>
              <p className="mv-row">
                {room.id === "atrium" && (
                  <button className="mv-button" onClick={() => open("cafe")}>
                    Coffee first
                  </button>
                )}
                {room.id === "lobby" && (
                  <button className="mv-button" onClick={() => goTo("projects")}>
                    Straight to the projects
                  </button>
                )}
                {room.id === "control" && (
                  <>
                    <button className="mv-button" onClick={() => open("linkedin")}>
                      LinkedIn
                    </button>
                    <button className="mv-button" onClick={() => open("contact")}>
                      Contact
                    </button>
                  </>
                )}
              </p>
            </>
          )}
        </section>
      )}
      {roaming && (
        <>
          <Stick
            onMove={(x, y) => {
              engine.current?.setStick(x, y);
              if (x || y) {
                setStrolled(true);
                setKnows(true);
              }
            }}
          />
          {!knows && <p className="pk-hint-walk">Push the circle to walk. Drag the picture to look around. Tap a door or a desk to go there.</p>}
        </>
      )}
      {tree && arrived && !listing && (
        <section className="pk-room pk-low" data-ui>
          <h2>{stars.length} universes</h2>
          <p>
            Tap a star to fly there{keeper && ", or to one of the Norns at the roots"}.{takenOn && ` From GitHub on ${day(takenOn)}.`}
          </p>
          <p className="mv-row">
            <button className="mv-button" onClick={() => setListing(true)}>
              Find a project
            </button>
          </p>
        </section>
      )}
      {tree && listing && (
        <section className="pk-list" data-ui aria-label="All universes">
          <label>
            Find a project
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Java, Amazon, chatbot" />
          </label>
          <ul>
            {found.map((w) => (
              <li key={w.id}>
                <button onClick={() => goTo(w.id)}>
                  <Orb world={w} size="2.2rem" />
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

      {words && arrived && !looking && (
        <div className="pk-words" data-ui key={at}>
          {page && <Page id={page.id} name={page.name} data={data} before={null} after={null} onGo={open} onResume={() => setReading(true)} wait={0} />}
          {here && <WorldPanel world={here} place={here === keeper ? "The three Norns, at the roots of the tree" : `Universe ${index + 1} of ${stars.length}`} instead={here === keeper ? <Norns news={news} met={met} onMeet={live === "on" ? (who) => goTo(here.id, who) : undefined} /> : undefined} isNew={false} before={worlds[(index - 1 + worlds.length) % worlds.length]} after={worlds[(index + 1) % worlds.length]} onVisit={goTo} onBack={() => goTo("projects")} />}
        </div>
      )}

      {scene === "inside" && page?.id !== "home" && (
        <nav className="pk-bar" data-ui aria-label="Journey">
          {listing ? (
            <button onClick={() => setListing(false)}>Close the list</button>
          ) : (
            <>
              {here ? (
                <button onClick={() => goTo("projects")}>All stars</button>
              ) : (
                before && (
                  <button aria-label={`Back to ${before.name}`} onClick={() => step(-1)}>
                    Back
                  </button>
                )
              )}
              {words && (
                <button aria-pressed={looking} onClick={() => setLooking(!looking)}>
                  {looking ? "Read" : "Look around"}
                </button>
              )}
              {next && (
                <button className="pk-next" onClick={() => step(1)}>
                  <small>Next</small> {next.name}
                </button>
              )}
            </>
          )}
        </nav>
      )}

      {scene === "collision" && two && (
        <>
          <section className="pk-alarm" data-ui>
            <h2>{clock !== null && !calm ? `Impact in ${clock}` : "Two universes are colliding"}</h2>
            <p>
              <strong>{two[0].name}</strong> and <strong>{two[1].name}</strong> {doom?.twins ? "share one name" : "are the two newest"}, and the sky has no room for both. Run the {RIFTS} tests.
            </p>
          </section>
          <section className="pk-tests" data-ui aria-label="Tests">
            {checks.map((name, i) => (
              <button key={name} disabled={passed.includes(i)} onClick={() => seal(i)}>
                {passed.includes(i) ? "Passed" : `Run ${name.toLowerCase().replace("uat", "UAT")}`}
              </button>
            ))}
            <button className="pk-let" onClick={smash}>
              Let them collide
            </button>
          </section>
        </>
      )}
      {scene === "held" && (
        <section className="pk-room pk-end" data-ui>
          <h2>Both universes hold</h2>
          <p>All {RIFTS} tests passed. This is what I do: find the break before anyone else falls through it.</p>
          <p className="mv-row">
            <button className="mv-button mv-solid" onClick={battle}>
              Find who pushed them
            </button>
            <button className="mv-button" onClick={() => goTo("projects")}>
              Go to the projects
            </button>
          </p>
        </section>
      )}
      {scene === "smash" && (
        <section className="pk-room pk-end" data-ui>
          <h2 key={line}>{SMASH_LINES[line].say}</h2>
          <p className="mv-row">
            <button className="mv-button" onClick={battle}>
              {arrived ? "Go to the battle" : "Skip to the battle"}
            </button>
          </p>
        </section>
      )}

      {fight && (
        <div className="pk-fight" hidden={!sideways}>
          <Battle key={round} count={stars.length} name={personal.name.split(" ")[0]} turns={calm || live !== "on"} world={world} clock={beat} narrator={narrator} onWon={won} onAgain={battle} onReturn={leaveFight} />
        </div>
      )}
      {fight && !sideways && (
        <section className="pk-turn" data-ui aria-live="polite">
          <span className="pk-phone" aria-hidden="true" />
          <h2>Turn your phone sideways</h2>
          <p>The battle is played across the wide side of the screen. It opens as soon as you turn it.</p>
          <p className="pk-hint">Nothing happens? Rotation is locked on your phone. Switch the lock off in the quick settings.</p>
          <p className="mv-row">
            {turn && (
              <button className="mv-button mv-solid" onClick={() => void turn()}>
                Turn it for me
              </button>
            )}
            <button className="mv-button" onClick={leaveFight}>
              Back to the projects
            </button>
          </p>
        </section>
      )}

      <Guide
        hidden={menu || reading || listing || (fight && !sideways)}
        worlds={worlds}
        newest={newest}
        calm={calm}
        place={scene !== "inside" || listing || !arrived ? null : here ? "this project" : tree ? "this tree" : page?.id === "home" ? null : page?.id === "linkedin" || page?.id === "contact" ? "this desk" : "this room"}
        spot={spot}
        onGo={guided}
        placeOf={placeOf}
        onTalk={(on, soft) => music.current?.stepBack(on, soft)}
        narrator={narrator}
      />
      {reading && <Resume file={personal.resumeFile} email={data.contact.email} onClose={() => setReading(false)} />}
    </main>
  );
}
