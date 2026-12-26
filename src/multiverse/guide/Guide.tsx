import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { Universe } from "../universes";
import type { Mood } from "./face";
import Mascot, { type Pose } from "./Mascot";
import { createSpeech, type Speech } from "./speech";
import "./guide.css";

/** The part that understands questions is fetched when somebody opens her. */
const fetchMind = () => import("./mind");
type Mind = Awaited<ReturnType<typeof fetchMind>>;

interface Props {
  /** There is no room for her now, as in the battle. What she was saying goes on. */
  hidden: boolean;
  worlds: Universe[];
  newest: Universe | null;
  calm: boolean;
  /** Takes the visitor somewhere: a page, "world:<id>", "project:<id>", "resume", "simple", "collision" or "battle". */
  onGo: (where: string) => void;
  /** What is taken there, in words, or null if there is no such place. */
  placeOf: (where: string) => string | null;
  /** Other sounds step back while she talks. */
  onTalk: (talking: boolean) => void;
}
interface Offer {
  text: string;
  ask?: string;
  go?: string;
}

const FIRST: Offer[] = [
  { text: "Give me the tour", ask: "tour" },
  { text: "Who is Parth?", ask: "who" },
  { text: "Show me the best projects", ask: "projects" },
  { text: "Is Parth open to work?", ask: "hire" },
];
const MORE: Offer[] = [...FIRST, { text: "What are Parth's skills?", ask: "skills" }, { text: "What is this place?", ask: "site" }, { text: "What is new on GitHub?", ask: "newest" }, { text: "How can I reach Parth?", ask: "contact" }, { text: "How do I win the battle?", ask: "boss" }];
/** What she says on the tour, and where. */
const TOUR = ["who", "skills", "projects", "orangehrm", "district", "amazon"];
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

export default function Guide({ hidden, worlds, newest, calm, onGo, placeOf, onTalk }: Props) {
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
  const [touring, setTouring] = useState(false);
  const [hearing, setHearing] = useState(false);
  const [Listener, setListener] = useState(listenerOf);
  const speech = useRef<Speech | null>(null);
  const mind = useRef<Mind | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const listener = useRef<Listener | null>(null);
  /** Every new answer ends the one before it. */
  const turn = useRef(0);
  const asked = useRef(new Set<string>());
  const latest = useRef({ voice, worlds, newest, onGo, placeOf, onTalk });
  latest.current = { voice, worlds, newest, onGo, placeOf, onTalk };
  const level = useCallback(() => speech.current?.level() ?? 0, []);

  useEffect(
    () => () => {
      turn.current++;
      listener.current?.abort();
      speech.current?.close();
    },
    [],
  );

  /** Shows the words and speaks them. True if nothing came in between. */
  const say = async (clip: string, words: string, how: Mood) => {
    const mine = ++turn.current;
    setText(words);
    setMood(how);
    speech.current?.stop();
    const started = Date.now();
    if (latest.current.voice) {
      latest.current.onTalk(true);
      const heard = await speech.current!.say(clip).catch(() => false);
      if (mine !== turn.current) return false;
      latest.current.onTalk(false);
      if (heard) return true;
    }
    await wait(Math.max(0, reading(words) - (Date.now() - started)));
    return mine === turn.current;
  };
  const quiet = () => {
    turn.current++;
    speech.current?.stop();
    latest.current.onTalk(false);
    setTouring(false);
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
  const next = () => MORE.filter((o) => !asked.current.has(o.ask!)).slice(0, 3);
  const rest = async (done: boolean) => {
    if (!done) return;
    setPose("rest");
    setMood("happy");
  };

  const tour = async () => {
    const { topics, lines } = mind.current!;
    setTouring(true);
    setOffers([]);
    setPose("wave");
    if (!(await say("line-tour", lines.tour, "happy"))) return;
    for (const id of TOUR) {
      const topic = topics.find((t) => t.id === id)!;
      asked.current.add(id);
      latest.current.onGo(topic.go!);
      setPose("point");
      if (!(await say(id, topic.say, "calm"))) return;
      const mine = turn.current;
      await wait(700);
      if (mine !== turn.current) return;
    }
    latest.current.onGo("contact");
    setPose("wave");
    setTouring(false);
    setOffers(next());
    void rest(await say("line-end", lines.end, "happy"));
  };

  const answer = async (id: string, question = "") => {
    const topic = mind.current!.topics.find((t) => t.id === id)!;
    asked.current.add(id);
    if (topic.go === "tour") return tour();
    setTouring(false);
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
    setTouring(false);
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
    const first = !text;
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
              <button onClick={() => (quiet(), setMood("happy"), setOffers(next()))}>Stop the tour</button>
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
