export const LORD = 2200;
export const YOU = 100;
/** How long a turn lasts where the fight waits for the visitor. */
export const TURN = 1.4;
/** A breath between two moves, so that the order matters. */
const BREATH = 0.55;
const MARK = 6;
const GUARD = 3.2;
const FLIGHT = 0.35;
/** A step aside is short: it has to be timed to his blow. */
export const DODGE = { seconds: 0.7, cooldown: 2.6 };

export interface Move {
  id: string;
  name: string;
  /** For the round buttons on a phone: the name, and what it does. */
  short: readonly [string, string];
  /** What it does, in a few words. */
  effect: string;
  tint: string;
  cooldown: number;
  /** Of each hit. */
  damage: number;
  hits: number;
  /** Seconds from the press to the first hit. */
  windup: number;
  /** Stops the attack he is preparing. */
  breaks?: boolean;
  doubles?: boolean;
  guards?: boolean;
  heals?: number;
}

/** The tools and components that the frameworks on the resume are built with. Three of them attack, the other three win the fight in the right order. */
export const MOVES: Move[] = [
  { id: "selenium", name: "Selenium WebDriver", short: ["Selenium", "heavy hit"], effect: "Slow and heavy", tint: "#ffd27a", cooldown: 13, damage: 220, hits: 1, windup: 1.3 },
  { id: "testng", name: "TestNG", short: ["TestNG", "stops him"], effect: "Stops his attack", tint: "#7fe8ff", cooldown: 6.5, damage: 90, hits: 1, windup: 0.15, breaks: true },
  { id: "poi", name: "Apache POI", short: ["POI", "quick hits"], effect: "Three rows of data, three quick hits", tint: "#b8ff9a", cooldown: 3.2, damage: 18, hits: 3, windup: 0.1 },
  { id: "cucumber", name: "Cucumber BDD", short: ["Cucumber", "next ×2"], effect: "Next attack hits twice as hard", tint: "#8dffb0", cooldown: 11, damage: 0, hits: 0, windup: 0, doubles: true },
  { id: "pom", name: "Page Object Model", short: ["POM", "shield"], effect: "Shield against one attack", tint: "#a9c4ff", cooldown: 9, damage: 0, hits: 0, windup: 0, guards: true },
  { id: "jenkins", name: "Jenkins", short: ["Jenkins", "heals"], effect: "Runs again: 25 health back", tint: "#ff9d7a", cooldown: 17, damage: 0, hits: 0, windup: 0, heals: 25 },
];

export type ActId = "build" | "rollback" | "outage";
/** What he does, each announced while he prepares it. */
export const ACTS: Record<ActId, { name: string; hint: string; seconds: number; damage: number; heals?: number }> = {
  build: { name: "Broken build", hint: "20 damage", seconds: 1.7, damage: 20 },
  rollback: { name: "Rollback", hint: "undoes 120 of your damage", seconds: 2.8, damage: 8, heals: 120 },
  outage: { name: "Production outage", hint: "50 damage: dodge, block or stop it", seconds: 3.6, damage: 50 },
};

export type FightEvent =
  | { kind: "fire"; move: Move; seconds: number }
  | { kind: "tool"; move: Move }
  | { kind: "hit"; damage: number; doubled: boolean; move: Move }
  | { kind: "stopped"; act: ActId }
  | { kind: "prepare"; act: ActId }
  | { kind: "struck"; act: ActId; damage: number }
  | { kind: "blocked"; act: ActId }
  | { kind: "dodged"; act: ActId }
  | { kind: "won" }
  | { kind: "lost"; act: ActId };

export interface Fight {
  lord: number;
  you: number;
  clock: number;
  /** Seconds until each move can be used again. */
  wait: Record<string, number>;
  breath: number;
  shots: { left: number; damage: number; doubled: boolean; move: Move }[];
  /** Seconds left of the doubled hit and of the shield. */
  marked: number;
  guarded: number;
  /** Seconds left of the step aside, and until the next one. */
  aside: number;
  steady: number;
  act: { id: ActId; left: number; total: number } | null;
  rest: number;
  last: ActId | null;
  seed: number;
  status: "on" | "won" | "lost";
}

export const newFight = (seed: number): Fight => ({ lord: LORD, you: YOU, clock: 0, wait: {}, breath: 0, shots: [], marked: 0, guarded: 0, aside: 0, steady: 0, act: null, rest: 3, last: null, seed: seed || 1, status: "on" });

function roll(f: Fight) {
  f.seed = (f.seed * 48271) % 2147483647;
  return f.seed / 2147483647;
}
export const canUse = (f: Fight, move: Move) => f.status === "on" && f.breath <= 0 && !(f.wait[move.id] > 0);

/** The visitor steps aside. Where the fight waits for them, a step covers the turn. */
export function dodge(f: Fight, turns: boolean) {
  if (f.status !== "on" || f.steady > 0) return false;
  f.aside = turns ? TURN : DODGE.seconds;
  f.steady = DODGE.cooldown + (turns ? TURN : 0);
  return true;
}

/** The visitor makes a move. Nothing happens if it is not ready. */
export function perform(f: Fight, move: Move): FightEvent[] {
  if (!canUse(f, move)) return [];
  f.wait[move.id] = move.cooldown;
  f.breath = BREATH + move.windup * 0.6;
  if (move.doubles) f.marked = MARK;
  if (move.guards) f.guarded = GUARD;
  if (move.heals) f.you = Math.min(YOU, f.you + move.heals);
  if (!move.hits) return [{ kind: "tool", move }];
  const doubled = f.marked > 0;
  f.marked = 0;
  for (let i = 0; i < move.hits; i++) f.shots.push({ left: move.windup + FLIGHT + i * 0.22, damage: move.damage * (doubled ? 2 : 1), doubled, move });
  return [{ kind: "fire", move, seconds: move.windup + FLIGHT }];
}

function next(f: Fight): ActId {
  const r = roll(f);
  const hurt = f.lord < LORD * 0.75;
  let id: ActId = r < 0.4 ? "build" : r < 0.72 ? "outage" : hurt ? "rollback" : "build";
  if (id === f.last && id !== "build") id = "build";
  return id;
}

/** Lets time pass. */
export function tick(f: Fight, dt: number): FightEvent[] {
  const events: FightEvent[] = [];
  // Long steps are cut up, so that a turn plays out the same as a second of real time.
  for (let left = dt; left > 1e-6 && f.status === "on"; left -= 0.05) advance(f, Math.min(0.05, left), events);
  return events;
}
function advance(f: Fight, dt: number, events: FightEvent[]) {
  f.clock += dt;
  f.breath = Math.max(0, f.breath - dt);
  f.marked = Math.max(0, f.marked - dt);
  f.guarded = Math.max(0, f.guarded - dt);
  f.aside = Math.max(0, f.aside - dt);
  f.steady = Math.max(0, f.steady - dt);
  for (const id in f.wait) f.wait[id] = Math.max(0, f.wait[id] - dt);
  for (const s of f.shots) s.left -= dt;
  for (const s of f.shots.filter((x) => x.left <= 0)) {
    f.lord = Math.max(0, f.lord - s.damage);
    events.push({ kind: "hit", damage: s.damage, doubled: s.doubled, move: s.move });
    if (s.move.breaks && f.act) {
      events.push({ kind: "stopped", act: f.act.id });
      f.act = null;
      f.rest = 1.4;
    }
  }
  f.shots = f.shots.filter((x) => x.left > 0);
  if (f.lord <= 0) {
    f.status = "won";
    f.act = null;
    events.push({ kind: "won" });
    return;
  }
  if (!f.act) {
    f.rest -= dt;
    if (f.rest > 0) return;
    const id = next(f);
    // The closer he is to falling, the less time he leaves.
    const total = ACTS[id].seconds * (f.lord < LORD * 0.4 ? 0.75 : 1);
    f.act = { id, left: total, total };
    f.last = id;
    events.push({ kind: "prepare", act: id });
    return;
  }
  f.act.left -= dt;
  if (f.act.left > 0) return;
  const { id } = f.act;
  f.act = null;
  f.rest = 0.7 + roll(f) * 0.8;
  if (f.guarded > 0) {
    f.guarded = 0;
    events.push({ kind: "blocked", act: id });
    return;
  }
  // Stepping aside saves the visitor, but he still undoes what he meant to undo.
  f.lord = Math.min(LORD, f.lord + (ACTS[id].heals ?? 0));
  if (f.aside > 0) {
    events.push({ kind: "dodged", act: id });
    return;
  }
  f.you = Math.max(0, f.you - ACTS[id].damage);
  events.push({ kind: "struck", act: id, damage: ACTS[id].damage });
  if (f.you <= 0) {
    f.status = "lost";
    events.push({ kind: "lost", act: id });
  }
}
