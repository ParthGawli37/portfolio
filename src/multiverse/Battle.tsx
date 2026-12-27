import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { ACTS, DODGE, LORD, MOVES, TURN, YOU, canUse, dodge, newFight, tick, perform, type ActId, type Fight, type FightEvent, type Move } from "./fight";
import type { Narrate } from "./guide/Guide";
import type { World } from "./world";

/** What he says as he weakens. */
const TAUNTS = [
  [1, "Whatever you fix, I break again."],
  [0.7, "You tested that already. I have changed it since."],
  [0.35, "Nobody checks twice."],
] as const;
/** What would have helped against the blow that ended it. */
const LESSONS: Record<ActId, string> = {
  build: "Broken builds are quick. Dodge just before they land, and keep Jenkins for when your health is low.",
  rollback: "A Rollback undoes your damage. Stop it with TestNG.",
  outage: "A Production outage hits hardest. Raise the Page Object Model shield, dodge it, or stop it with TestNG.",
};
/** His throw is on its way for this long before it lands. */
const FLIGHT = 0.3;
/** The guide calls out his big attacks at first, and later only now and then: seconds between two warnings. */
const WARNINGS = 2;
const WARN_AGAIN = 14;

interface Props {
  count: number;
  name: string;
  /** The fight waits for the visitor, who takes turns with him. */
  turns: boolean;
  world: RefObject<World | null>;
  /** The scene calls this with the time that passes. */
  clock: RefObject<((seconds: number) => void) | null>;
  narrator: RefObject<Narrate | null>;
  onWon: () => void;
  onAgain: () => void;
  onReturn: () => void;
}

export default function Battle({ count, name, turns, world, clock, narrator, onWon, onAgain, onReturn }: Props) {
  const fight = useRef<Fight | null>(null);
  const [started, setStarted] = useState(false);
  const [line, setLine] = useState("");
  const [killer, setKiller] = useState<ActId | null>(null);
  const [blow, setBlow] = useState(0);
  const [, redraw] = useState(0);
  const drawn = useRef(0);
  const thrown = useRef(false);
  const bench = useRef<HTMLDivElement>(null);
  /** What the guide has told in this fight, and when she last warned. */
  const told = useRef({ lines: new Set<string>(), warnings: 0, warned: 0 });

  const tell = useCallback(
    (events: FightEvent[]) => {
      const f = fight.current;
      const scene = world.current?.fight;
      if (!f) return;
      for (const e of events) {
        if (e.kind === "fire") scene?.fire(e.move.tint, e.seconds);
        else if (e.kind === "tool") {
          scene?.tool(e.move.tint);
          setLine(e.move.heals ? `Jenkins runs the build again. Your health is ${Math.ceil(f.you)}.` : e.move.guards ? "The shield is up for one attack." : "The scenario is written. Your next attack hits twice as hard.");
        } else if (e.kind === "hit") {
          scene?.hit(f.lord / LORD, e.damage);
          setLine(`${e.move.name} hits for ${e.damage}${e.doubled ? ", doubled by Cucumber" : ""}.`);
        } else if (e.kind === "stopped") {
          scene?.stopped();
          setLine(`You stopped his ${ACTS[e.act].name}.`);
        } else if (e.kind === "blocked") {
          scene?.blocked();
          setLine(`The shield took his ${ACTS[e.act].name}.`);
        } else if (e.kind === "dodged") {
          scene?.heal(f.lord / LORD);
          setLine(`You dodged his ${ACTS[e.act].name}.${ACTS[e.act].heals ? " But he undid some of your damage." : ""}`);
        } else if (e.kind === "struck") {
          scene?.heal(f.lord / LORD);
          scene?.struck(e.damage);
          setBlow((n) => n + 1);
          setLine(`${ACTS[e.act].name} costs you ${e.damage} health.`);
        } else if (e.kind === "won") {
          scene?.bench(0);
          scene?.won();
          narrator.current?.("won");
          onWon();
        } else if (e.kind === "lost") {
          scene?.bench(0);
          scene?.lost();
          setKiller(e.act);
          narrator.current?.("lost");
        }
        if (e.kind === "prepare") {
          thrown.current = false;
          const t = told.current;
          if (e.act !== "build" && (t.warnings < WARNINGS || Date.now() - t.warned > WARN_AGAIN * 1000)) {
            t.warnings++;
            t.warned = Date.now();
            narrator.current?.(e.act);
          }
        }
      }
      scene?.stance(f.guarded > 0, f.marked > 0);
      scene?.charge(f.act?.id ?? null, f.act ? 1 - f.act.left / f.act.total : 0);
    },
    [world, narrator, onWon],
  );
  const pass = useCallback(
    (seconds: number) => {
      const f = fight.current;
      if (!f || f.status !== "on") return;
      tell(tick(f, seconds));
      if (f.act && f.act.left < FLIGHT && !thrown.current) {
        thrown.current = true;
        world.current?.fight.throw();
      }
      const advise = (id: string, now: boolean) => {
        if (now && !told.current.lines.has(id) && narrator.current?.(id)) told.current.lines.add(id);
      };
      if (f.status === "on" && !f.act) {
        advise("low", f.you <= 30 && !f.wait.jenkins);
        advise("faster", f.lord < LORD * 0.4);
        advise("tip", f.clock > 8 && !f.wait.cucumber && !f.wait.selenium);
      }
      // The bars need no more than a dozen pictures a second.
      drawn.current += seconds;
      if (drawn.current < 0.08 && f.status === "on") return;
      drawn.current = 0;
      redraw((n) => n + 1);
    },
    [tell, world, narrator],
  );
  useEffect(() => {
    clock.current = turns ? null : pass;
    return () => void (clock.current = null);
  }, [clock, turns, pass]);

  const start = () => {
    fight.current = newFight(Math.floor(Math.random() * 1e6) + 1);
    setStarted(true);
    narrator.current?.("start");
    setLine(turns ? "He moves only when you do. Choose your first move." : "Watch what he prepares, then dodge, block or stop it.");
  };
  const after = () => {
    if (turns) pass(TURN);
    redraw((n) => n + 1);
  };
  const play = (move: Move) => {
    const f = fight.current;
    if (!f || !canUse(f, move)) return;
    tell(perform(f, move));
    after();
  };
  const step = () => {
    const f = fight.current;
    if (!f || !dodge(f, turns)) return;
    world.current?.fight.dodge();
    after();
  };

  const keys = useRef({ play, step });
  keys.current = { play, step };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
      const move = MOVES[Number(e.key) - 1];
      if (move) keys.current.play(move);
      else if (["a", "d", "ArrowLeft", "ArrowRight"].includes(e.key)) keys.current.step();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The hands stay above the moves, however many rows those take.
  useEffect(() => {
    const el = bench.current;
    const scene = world.current;
    if (!el || !scene) return;
    const watch = new ResizeObserver(() => scene.fight.bench(el.isConnected ? window.innerHeight - el.getBoundingClientRect().top : 0));
    watch.observe(el);
    return () => {
      watch.disconnect();
      scene.fight.bench(0);
    };
  }, [started, killer, world]);

  const f = fight.current;
  if (f?.status === "won")
    return (
      <div className="mv-alarm mv-battle" data-ui>
        <h2>All suites passed</h2>
        <p className="mv-lead">
          You won in {Math.round(f.clock)} seconds with {Math.ceil(f.you)} health left.
        </p>
        <p>Regression is what happens when nobody checks twice. {name} checked twice, and the pieces are free.</p>
        <p className="mv-row">
          <button className="mv-button mv-solid" onClick={onReturn}>
            Return to the tree
          </button>
          <button className="mv-button" onClick={onAgain}>
            Fight again
          </button>
        </p>
      </div>
    );
  if (f && killer)
    return (
      <div className="mv-alarm mv-battle" data-ui data-lost>
        <h2>Regression wins</h2>
        <p className="mv-lead">
          He had {Math.ceil((100 * f.lord) / LORD)}% left. {LESSONS[killer]}
        </p>
        <p className="mv-row">
          <button className="mv-button mv-solid" onClick={onAgain}>
            Fight again
          </button>
          <button className="mv-button" onClick={onReturn}>
            Return to the tree
          </button>
        </p>
      </div>
    );
  if (!f)
    return (
      <div className="mv-alarm mv-battle" data-ui>
        <h2>Lord Regression</h2>
        <p className="mv-lead">“{TAUNTS[0][1]}”</p>
        <p>
          He broke {count} projects and stitched the pieces into one world. The tools {name} builds frameworks with are your weapons. Each has its own damage and cooldown, and some work better together.
        </p>
        <p className="mv-row">
          <button className="mv-button mv-solid" onClick={start}>
            Start the fight
          </button>
          <button className="mv-button" onClick={onReturn}>
            Return to the tree
          </button>
        </p>
      </div>
    );

  const left = f.lord / LORD;
  const act = f.act && ACTS[f.act.id];
  const taunt = TAUNTS.findLast(([from]) => left <= from) ?? TAUNTS[0];
  return (
    <>
      {blow > 0 && <div key={blow} className="mv-blow" aria-hidden="true" />}
      <section className="mv-lord" data-ui aria-label="Lord Regression">
        <h2>Lord Regression</h2>
        <div className="mv-life" role="meter" aria-label="His health" aria-valuemin={0} aria-valuemax={LORD} aria-valuenow={Math.ceil(f.lord)} style={{ "--full": left } as CSSProperties}>
          <span>{Math.ceil(f.lord)}</span>
        </div>
        {act && f.act ? (
          <p className="mv-act" data-act={f.act.id} style={{ "--full": 1 - f.act.left / f.act.total } as CSSProperties}>
            <b>{act.name}</b> {act.hint}
          </p>
        ) : (
          <p className="mv-taunt">“{taunt[1]}”</p>
        )}
      </section>
      <section ref={bench} className="mv-bench" data-ui aria-label="Your moves">
        <p className="mv-told" aria-live="polite">
          {line}
        </p>
        <div className="mv-you">
          <div className="mv-life" role="meter" aria-label="Your health" aria-valuemin={0} aria-valuemax={YOU} aria-valuenow={Math.ceil(f.you)} data-low={f.you <= 30 || undefined} style={{ "--full": f.you / YOU } as CSSProperties}>
            <span>You {Math.ceil(f.you)}</span>
          </div>
          <button className="mv-move mv-dodge" aria-disabled={f.steady > 0 || undefined} onClick={step} style={{ "--cool": Math.min(1, f.steady / DODGE.cooldown) } as CSSProperties}>
            <kbd aria-hidden="true">A D</kbd>
            <b>Dodge</b>
          </button>
          {turns && (
            <button className="mv-move mv-dodge" onClick={after}>
              <b>Wait</b>
            </button>
          )}
        </div>
        <div className="mv-moves">
          {MOVES.map((m, i) => {
            const wait = f.wait[m.id] ?? 0;
            return (
              <button key={m.id} className="mv-move" aria-disabled={wait > 0 || undefined} data-short={m.short[0]} data-does={m.short[1]} data-on={(m.doubles && f.marked > 0) || (m.guards && f.guarded > 0) || (m.breaks && !!act && !wait && f.act?.id !== "build") || undefined} onClick={() => play(m)} style={{ "--cool": wait / m.cooldown, "--tint": m.tint } as CSSProperties}>
                <kbd aria-hidden="true">{i + 1}</kbd>
                <b>{m.name}</b>
                <small>
                  {m.damage > 0 && (
                    <i>
                      {m.hits > 1 ? `${m.hits} × ` : ""}
                      {m.damage} damage.{" "}
                    </i>
                  )}
                  {m.effect}
                </small>
                <span className="mv-wait" aria-hidden="true">
                  {wait > 0 ? Math.ceil(wait) : ""}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </>
  );
}
