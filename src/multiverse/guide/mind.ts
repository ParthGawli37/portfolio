import answers from "./answers.json";
import mind from "./mind.json";
import packed from "./mind.txt?raw";

/**
 * Understands a question without a server: words and pieces of words go through a small
 * network that was trained once, by hand (see tools/guide). It knows only the topics in answers.json.
 */
export interface Topic {
  id: string;
  ask: string[];
  say: string;
  mood: string;
  go: string | null;
}
export const topics = answers.topics as Topic[];
export const lines = answers.lines;
/** The stops of the long tour. Some are only in the journey, not on the simple page. */
export const long = answers.long as { id: string; go: string; only?: string; say: string }[];

const { dims, hidden, grams, scales } = mind;
const words = mind.words.split(" ");
const small = new Set(mind.small.split(" "));
const wordAt = new Map(words.map((w, i) => [w, i]));
const gramAt = new Map(grams.map((g, i) => [g, i]));
const names = mind.topics;

const raw = Uint8Array.from(atob(packed), (c) => c.charCodeAt(0)).buffer;
let at = 0;
const floats = (n: number) => new Float32Array(raw, (at += n * 4) - n * 4, n);
const bytes = (n: number) => new Int8Array(raw, (at += n) - n, n);
const bias = floats(hidden);
const lean = floats(names.length);
const rarity = floats(grams.length);
const table = bytes(words.length * dims);
const fromWords = bytes(dims * hidden);
const fromGrams = bytes(grams.length * hidden);
const toTopics = bytes(hidden * names.length);

/** Only what the question is about is kept: every "Parth", "he" or "she" means the same person. */
export const plain = (question: string) =>
  question
    .toLowerCase()
    .replaceAll("’", "'")
    .replace(/'s\b|'re\b|'ll\b|'d\b|'m\b/g, "")
    .replaceAll("'", "")
    .replace(/\b(parths?|gawli|he|she|him|his|her|hers|they|them|their|this (person|guy)|sir)\b/g, " ")
    .replace(/[^a-z0-9+#]/g, " ")
    .replace(/ +/g, " ")
    .trim();

function unit(v: Float32Array) {
  const length = Math.hypot(...v);
  return length ? v.map((x) => x / length) : v;
}

/** The topics a question may be about, the likeliest first. An empty id means: none of this guide's business. */
export function understand(question: string) {
  const list = plain(question).split(" ").filter(Boolean);
  // Only the name was typed.
  if (!list.length) return [{ id: "who", sure: 1 }];
  const meaning = new Float32Array(dims);
  const found = new Map<number, number>();
  const count = (gram: string) => {
    const i = gramAt.get(gram);
    if (i !== undefined) found.set(i, (found.get(i) ?? 0) + 1);
  };
  list.forEach((word, n) => {
    count(`w${word}`);
    if (n) count(`b${list[n - 1]}_${word}`);
    const marked = `<${word}>`;
    for (const size of [3, 4]) for (let i = 0; i + size <= marked.length; i++) count(marked.slice(i, i + size));
    let i = wordAt.get(word);
    let weight = i === undefined ? mind.rare : mind.weights[i];
    if (i === undefined && word.endsWith("s")) i = wordAt.get(word.slice(0, -1));
    if (i === undefined) return;
    if (small.has(word)) weight *= 0.3;
    for (let d = 0; d < dims; d++) meaning[d] += table[i * dims + d] * scales[0] * weight;
  });
  const sense = unit(meaning);
  const seen = [...found];
  const parts = unit(Float32Array.from(seen, ([i, n]) => (1 + Math.log(n)) * rarity[i]));
  const inner = bias.slice();
  for (let h = 0; h < hidden; h++) {
    for (let d = 0; d < dims; d++) inner[h] += sense[d] * fromWords[d * hidden + h] * scales[1];
    seen.forEach(([i], n) => (inner[h] += parts[n] * fromGrams[i * hidden + h] * scales[2]));
    inner[h] = Math.max(0, inner[h]);
  }
  const score = names.map((_, t) => inner.reduce((sum, x, h) => sum + x * toTopics[h * names.length + t] * scales[3], lean[t]));
  const top = Math.max(...score);
  const all = score.reduce((sum, x) => sum + Math.exp(x - top), 0);
  return names.map((id, t) => ({ id, sure: Math.exp(score[t] - top) / all })).sort((a, b) => b.sure - a.sure);
}

/** Words that say what kind of thing a project is, not which one. */
const COMMON = new Set("automation framework java python maven testng test tests game system live interaction portfolio platform sense pract programing chatbot dual apitest".split(" "));
/** A project the question names, found by a word that no other project has. */
export function named<W extends { name: string }>(question: string, projects: W[]): W | null {
  const asked = new Set(plain(question).split(" "));
  const split = projects.map((p) => new Set(`${p.name} ${p.name.replace(/([a-z])([A-Z])/g, "$1 $2")}`.toLowerCase().split(/[^a-z0-9]+/)));
  const hits = projects.filter((_, i) => [...split[i]].some((w) => w.length > 3 && !COMMON.has(w) && asked.has(w) && split.filter((s) => s.has(w)).length === 1));
  return hits.length === 1 ? hits[0] : null;
}
