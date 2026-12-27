import { useCallback, useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import type { Universe } from "../universes";
import type { Mood } from "./face";
import Mascot, { type Pose } from "./Mascot";
import { createSpeech, type Speech } from "./speech";
import script from "./story.json";
import "./guide.css";

/** The part that understands questions is fetched when somebody opens her. */
const fetchMind = () => import("./mind");
type Mind = Awaited<ReturnType<typeof fetchMind>>;

/** What she tells while the visitor plays. "now" cuts in, "free" is dropped if she is talking, all else waits a moment. */
const STORY: Record<string, { say: string; mood: string; when?: string }> = script;
/** True if she says the line, or will. */
export type Narrate = (id: string) => boolean;
/** After this many milliseconds a line that had to wait is out of date. */
const STALE = 9000;

interface Props {
  /** There is no room for her now, as in the battle. What she was saying goes on. */
  hidden: boolean;
  worlds: Universe[];
  newest: Universe | null;
  calm: boolean;
  /** Where the visitor is now: "front" is the simple page, "roof" the entrance, "map:..." a room or a project. The rest is play. */
  spot: string;
  /** Takes the visitor somewhere: a page, "world:<id>", "project:<id>", "resume", "simple", "collision" or "battle". */
  onGo: (where: string) => void;
  /** What is taken there, in words, or null if there is no such place. */
  placeOf: (where: string) => string | null;
  /** Other sounds step back while she talks. */
  onTalk: (talking: boolean, soft?: boolean) => void;
  narrator: RefObject<Narrate | null>;
}
interface Offer {
  text: string;
  ask?: string;
  go?: string;
}

/** The two tours. They are no topics of their own, so the questions about a tour lead to a choice between them. */
const SHORT = "tour-short";
const LONG = "tour-long";
const FIRST: Offer[] = [
  { text: "Short tour, 1 minute", ask: SHORT },
  { text: "Long tour, 4 minutes", ask: LONG },
  { text: "Show me the best projects", ask: "projects" },
  { text: "Is Parth open to work?", ask: "hire" },
];
const MORE: Offer[] = [...FIRST.slice(2), { text: "Who is Parth?", ask: "who" }, { text: "What are Parth's skills?", ask: "skills" }, { text: "What is this place?", ask: "site" }, { text: "What is new on GitHub?", ask: "newest" }, { text: "How can I reach Parth?", ask: "contact" }, { text: "How do I win the battle?", ask: "boss" }, ...FIRST.slice(0, 2)];
/** What she says on the short tour, and where. */
const TOUR = ["who", "skills", "projects", "orangehrm", "district", "amazon"];
const LENGTHY = /\b(long|longer|full|complete|entire|whole|detailed|every|everything)\b/i;
const BRIEF = /\b(short|shorter|quick|brief|highlights|(one|1|a) minute|short on time)\b/i;
const VOICE = "guide:voice";
/** The visitor asks to be taken, not only to be told. */
const TAKE = /\b(show|take|open|go|goto|bring|visit|start|play|let me see|jump|download|skip)\b/i;
const reading = (text: string) => 1600 + text.length * 48;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

interface Listener {
  lang: string;
  start(): void;
  abort(): void;
  onresult: ((e: { results: { transcript: string }[][] }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}
/** Speaking to her works only where the browser can write down speech and lets this page use the microphone. */
function listenerOf(): (new () => Listener) | null {
  const from = window as unknown as Record<string, new () => Listener>;
  const policy = (document as unknown as { featurePolicy?: { allowsFeature(name: string): boolean } }).featurePolicy;
  if (policy && !policy.allowsFeature("microphone")) return null;
  return from.SpeechRecognition ?? from.webkitSpeechRecognition ?? null;
}

export default function Guide({ hidden, worlds, newest, calm, spot, onGo, placeOf, onTalk, narrator }: Props) {
  const [open, setOpen] = useState(false);
  const [voice, setVoice] = useState(() => {
    try {
      return localStorage.getItem(VOICE) !== "off";
    } catch {
      return true;
    }
  });
  const [text, setText] = useState("");
  const [typed, setTyped] = useState("");
  const [offers, setOffers] = useState<Offer[]>([]);
  const [mood, setMood] = useState<Mood>("happy");
  const [pose, setPose] = useState<Pose>("rest");
  /** The stop of a tour she is at, counted from 1. */
  const [stop, setStop] = useState<{ now: number; of: number } | null>(null);
  const touring = stop !== null;
  const [paused, setPaused] = useState(false);
  /** The line of the story she tells, while the visitor plays. */
  const [telling, setTelling] = useState("");
  const [hearing, setHearing] = useState(false);
  const [Listener, setListener] = useState(listenerOf);
  const speech = useRef<Speech | null>(null);
  const mind = useRef<Mind | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const listener = useRef<Listener | null>(null);
  /** Every new answer ends the one before it. */
  const turn = useRef(0);
  /** The same for tours: skipping a stop ends her words, but not the tour. */
  const trip = useRef(0);
  /** Where the visitor was when the tour was paused, or null while it goes on. */
  const held = useRef<string | null>(null);
  /** Where the tour stands. */
  const stand = useRef<string | null>(null);
  const asked = useRef(new Set<string>());
  const latest = useRef({ voice, worlds, newest, spot, onGo, placeOf, onTalk });
  latest.current = { voice, worlds, newest, spot, onGo, placeOf, onTalk };
  const level = useCallback(() => speech.current?.level() ?? 0, []);

  useEffect(
    () => () => {
      turn.current++;
      listener.current?.abort();
      speech.current?.close();
    },
    [],
  );

  /** Waits, not counting the time a tour is paused. True if nothing came in between. */
  const pass = async (ms: number) => {
    const mine = turn.current;
    for (let left = ms; left > 0 && mine === turn.current; ) {
      await wait(Math.min(left, 100));
      if (held.current === null) left -= 100;
    }
    return mine === turn.current;
  };
  /** Shows the words and speaks them. True if nothing came in between. */
  const say = async (clip: string, words: string, how: Mood, soft = false) => {
    const mine = ++turn.current;
    setText(words);
    setMood(how);
    speech.current?.stop();
    const started = Date.now();
    if (latest.current.voice) {
      latest.current.onTalk(true, soft);
      const heard = await speech.current!.say(clip).catch(() => false);
      if (mine !== turn.current) return false;
      latest.current.onTalk(false);
      if (heard) return true;
    }
    return pass(reading(words) - (Date.now() - started));
  };
  const resume = () => {
    held.current = null;
    setPaused(false);
    speech.current?.hold(false);
  };
  const endTour = () => {
    trip.current++;
    setStop(null);
    resume();
  };
  const quiet = () => {
    turn.current++;
    speech.current?.stop();
    latest.current.onTalk(false);
    endTour();
    setPose("rest");
  };
  const switchVoice = (on: boolean) => {
    setVoice(on);
    latest.current.voice = on;
    try {
      localStorage.setItem(VOICE, on ? "on" : "off");
    } catch {
      /* private windows may refuse */
    }
    if (on) speech.current?.wake();
    else {
      speech.current?.stop();
      latest.current.onTalk(false);
    }
  };

  /** The place an answer belongs to. The newest project is looked up at that moment. */
  const whereOf = (go: string | null) => (go === "newest" ? (latest.current.newest ? `world:${latest.current.newest.id}` : "projects") : go);
  const met = useRef(false);
  const next = () => MORE.filter((o) => !asked.current.has(o.ask!)).slice(0, 3);
  const rest = async (done: boolean) => {
    if (!done) return;
    setPose("rest");
    setMood("happy");
  };

  const tour = async (kind: string) => {
    const { topics, lines, long } = mind.current!;
    endTour();
    const mine = trip.current;
    const lengthy = kind === LONG;
    const onPage = () => latest.current.spot === "front";
    const stops = lengthy ? long.filter((s) => !(s.only && onPage())).map((s) => ({ ...s, clip: `long-${s.id}` })) : topics.filter((t) => TOUR.includes(t.id)).sort((a, b) => TOUR.indexOf(a.id) - TOUR.indexOf(b.id)).map((t) => ({ ...t, clip: t.id }));
    asked.current.add(kind);
    setStop({ now: 0, of: stops.length });
    setOffers([]);
    setPose("wave");
    speech.current?.fetch(stops[0].clip);
    await say(lengthy ? "line-long" : "line-tour", lengthy ? lines.long : lines.tour, "happy");
    for (const [i, { id, clip, go, say: words }] of stops.entries()) {
      if (mine !== trip.current) return;
      if (topics.some((t) => t.id === id)) asked.current.add(id);
      setStop({ now: i + 1, of: stops.length });
      setPose("point");
      // Two stops may share a room.
      if (go !== stops[i - 1]?.go) latest.current.onGo((stand.current = go!));
      if (stops[i + 1]) speech.current?.fetch(stops[i + 1].clip);
      if (await say(clip, words, "calm")) await pass(700);
    }
    if (mine !== trip.current) return;
    if (!lengthy) latest.current.onGo("contact");
    setPose("wave");
    endTour();
    const end = !lengthy ? "end" : onPage() ? "plain" : "played";
    const after = !lengthy ? [...(asked.current.has(LONG) ? [] : [FIRST[1]]), ...next().slice(0, 2)] : (onPage() ? ["home"] : ["collision", "battle", "resume"]).map((go) => ({ text: latest.current.placeOf(go), go })).filter((o): o is Offer & { go: string } => !!o.text);
    setOffers(after.length ? after : next());
    void rest(await say(`line-${end}`, lines[end], "happy"));
  };
  const skip = () => {
    resume();
    turn.current++;
    speech.current?.stop();
  };
  const pause = () => {
    if (held.current !== null) {
      // Back to the room she talks about, if the visitor looked around in the meantime.
      if (held.current !== latest.current.spot && stand.current) latest.current.onGo(stand.current);
      resume();
      if (latest.current.voice) latest.current.onTalk(true);
      return;
    }
    held.current = latest.current.spot;
    setPaused(true);
    speech.current?.hold(true);
    latest.current.onTalk(false);
  };

  const talking = useRef(false);
  const queued = useRef<{ id: string; at: number } | null>(null);
  const tell = async (id: string) => {
    const line = STORY[id];
    // Whoever starts to play has left the tour, and the panel would cover the game.
    endTour();
    setOpen(false);
    speech.current ??= createSpeech();
    if (latest.current.voice) speech.current.wake();
    talking.current = true;
    queued.current = null;
    setTelling(id);
    setPose("rest");
    if (!(await say(`story-${id}`, line.say, line.mood as Mood, true)) || !(await pass(500))) return;
    talking.current = false;
    const then = queued.current as { id: string; at: number } | null;
    if (then && Date.now() - then.at < STALE) return void tell(then.id);
    setTelling("");
    setMood("happy");
  };
  const playing = !/^(front|roof|map)/.test(spot);
  useEffect(() => {
    if (playing) return Object.keys(STORY).forEach((id) => speech.current?.fetch(`story-${id}`));
    if (talking.current) quiet();
    talking.current = false;
    queued.current = null;
    setTelling("");
    // Only on the way into a game and out of it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);
  useEffect(() => {
    narrator.current = (id) => {
      const how = STORY[id]?.when;
      if (!STORY[id] || (talking.current && how === "free")) return false;
      if (talking.current && how !== "now") queued.current = { id, at: Date.now() };
      else void tell(id);
      return true;
    };
  });

  const answer = async (id: string, question = "") => {
    if (id === SHORT || id === LONG) return tour(id);
    const topic = mind.current!.topics.find((t) => t.id === id)!;
    asked.current.add(id);
    if (topic.go === "tour") {
      if (LENGTHY.test(question)) return tour(LONG);
      if (BRIEF.test(question)) return tour(SHORT);
      endTour();
      setPose("wave");
      setOffers(FIRST.slice(0, 2));
      return void rest(await say(id, topic.say, topic.mood as Mood));
    }
    endTour();
    const where = topic.go === "mute" ? null : whereOf(topic.go);
    const place = where && latest.current.placeOf(where);
    const taken = !!place && TAKE.test(question);
    setOffers([...(place && !taken ? [{ text: place, go: where! }] : []), ...next()]);
    setPose(id === "hello" || id === "thanks" ? "wave" : place ? "point" : "rest");
    if (taken) latest.current.onGo(where!);
    if (topic.go === "mute") switchVoice(false);
    const name = id === "newest" && latest.current.newest ? ` Right now it is ${latest.current.newest.name}.` : "";
    void rest(await say(id, topic.say + name, topic.mood as Mood));
  };

  const ask = async (question: string) => {
    if (!question.trim() || !mind.current) return;
    const { understand, named, lines, topics } = mind.current;
    const [best, ...others] = understand(question);
    const project = named(question, latest.current.worlds);
    if (best.id && best.sure > 0.4 && !(project && ["projects", "ai", "newest"].includes(best.id))) return answer(best.id, question);
    endTour();
    if (project) {
      const where = `world:${project.id}`;
      latest.current.onGo(where);
      setOffers(next());
      setPose("point");
      return void rest(await say("line-found", `${project.name}: ${project.about ?? "a public project"}${project.language ? ` (${project.language})` : ""}. ${lines.found.split(". ")[1]}`, "happy"));
    }
    setPose("rest");
    if (!best.id && best.sure > 0.55) {
      setOffers(next());
      return void rest(await say("line-off", lines.off, "sorry"));
    }
    setOffers([best, ...others].filter((t) => t.id && t.id !== "hello" && t.id !== "thanks").slice(0, 3).map((t) => ({ text: topics.find((x) => x.id === t.id)!.ask[0], ask: t.id })));
    void rest(await say("line-unsure", lines.unsure, "think"));
  };

  const show = async () => {
    setOpen(true);
    speech.current ??= createSpeech();
    if (voice) speech.current.wake();
    const first = !met.current;
    met.current = true;
    if (first) setText("One moment.");
    mind.current ??= await fetchMind().catch(() => null);
    if (matchMedia("(hover: hover)").matches) field.current?.focus({ preventScroll: true });
    if (!mind.current) return setText("I could not load my answers. Please check your connection and open me again.");
    if (!first) return;
    setOffers(FIRST);
    setPose("wave");
    void rest(await say("line-welcome", mind.current.lines.welcome, "happy"));
  };
  const hide = () => {
    quiet();
    listener.current?.abort();
    setOpen(false);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void ask(typed);
    setTyped("");
  };
  const listen = () => {
    if (!Listener) return;
    if (hearing) return listener.current?.abort();
    quiet();
    const made = new Listener();
    listener.current = made;
    made.lang = "en-IN";
    let words = "";
    made.onresult = (e) => (words = e.results[0][0].transcript);
    made.onerror = () => {
      setListener(null);
      setText("I cannot use the microphone here. Please type your question.");
    };
    made.onend = () => {
      setHearing(false);
      setMood("happy");
      if (words) void ask(words);
    };
    setHearing(true);
    setMood("listen");
    setText("I am listening.");
    made.start();
  };

  // While the visitor plays she keeps out of the way: a small figure, the words she says, and a way to silence her.
  if (telling || (playing && spot !== "held" && spot !== "fallen"))
    return (
      <aside className="gd gd-story" hidden={hidden} data-ui data-spot={spot} aria-label="Guide">
        <div className="gd-her">
          <Mascot pose={pose} mood={mood} level={level} calm={calm} />
        </div>
        <div className="gd-tale">
          {/* The cut scene writes the same in large letters. */}
          {telling && spot !== "fusion" && <p aria-live="polite">{STORY[telling].say}</p>}
          <button aria-pressed={voice} onClick={() => switchVoice(!voice)}>
            {voice ? "Voice on" : "Voice off"}
          </button>
        </div>
      </aside>
    );
  return (
    <aside className="gd" hidden={hidden} data-ui data-open={open || undefined} aria-label="Guide" onKeyDown={(e) => e.key === "Escape" && open && (e.stopPropagation(), hide())}>
      <button className="gd-her" aria-expanded={open} aria-label={open ? "Close the guide" : "Talk to the guide"} onClick={() => (open ? hide() : void show())}>
        <Mascot pose={pose} mood={typed ? "listen" : mood} level={level} calm={calm} />
        {!open && <span>Ask me</span>}
      </button>
      {open && (
        <section className="gd-talk">
          <p className="gd-text" aria-live="polite">
            {text}
          </p>
          {touring ? (
            <p className="gd-offers">
              <button onClick={pause}>{paused ? "Continue" : "Pause"}</button>
              <button onClick={skip}>Skip</button>
              <button onClick={() => (quiet(), setMood("happy"), setOffers(next()))}>Stop the tour</button>
              {stop.now > 0 && (
                <span>
                  Stop {stop.now} of {stop.of}
                </span>
              )}
            </p>
          ) : (
            offers.length > 0 && (
              <p className="gd-offers">
                {offers.map((o) => (
                  <button key={o.text} data-go={o.go ? "" : undefined} onClick={() => (o.go ? (onGo(o.go), setOffers(next())) : void answer(o.ask!))}>
                    {o.text}
                  </button>
                ))}
              </p>
            )
          )}
          {!touring && (
            <form onSubmit={submit}>
              <input ref={field} value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Your question" placeholder="Ask about Parth or a project" maxLength={160} autoComplete="off" enterKeyHint="send" />
              <button disabled={!typed.trim()}>Ask</button>
            </form>
          )}
          <p className="gd-tools">
            {Listener && (
              <button aria-pressed={hearing} onClick={listen}>
                {hearing ? "Stop listening" : "Speak"}
              </button>
            )}
            <button aria-pressed={voice} onClick={() => switchVoice(!voice)}>
              {voice ? "Voice on" : "Voice off"}
            </button>
            <button onClick={hide}>Close</button>
          </p>
        </section>
      )}
    </aside>
  );
}
