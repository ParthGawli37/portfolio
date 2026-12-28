/**
 * How many people have entered the multiverse, and how often.
 *
 * Only these two totals are kept, and nothing at all about anybody who visits: each browser
 * remembers by itself whether it has been counted. They live in the Redis database that is connected
 * to the project on Vercel or, without one, with Abacus, a free public counter that needs no key.
 * Abacus only ever hears from this function, never from a visitor's browser.
 */
const PEOPLE = "people";
const VISITS = "visits";
/** Visits counted in one hour, all together, so that a script cannot run the numbers up. */
const MOST = 500;

const link = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;

/** Runs commands one after another and gives their answers. */
async function redis(...commands: (string | number)[][]): Promise<unknown[]> {
  const answer = await fetch(`${link}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(commands),
    signal: AbortSignal.timeout(5000),
  });
  if (!answer.ok) throw new Error(`The database answered ${answer.status}`);
  const all = (await answer.json()) as { result?: unknown; error?: string }[];
  return all.map((one) => {
    if (one.error) throw new Error(one.error);
    return one.result;
  });
}

const read = async (...first: (string | number)[][]) => {
  const [people, visits] = (await redis(...first, ["GET", PEOPLE], ["GET", VISITS])).slice(-2);
  return { people: Number(people ?? 0), visits: Number(visits ?? 0) };
};

/**
 * Nobody holds the key that would set these counters back, but anybody who reads this can add to
 * them. Abacus drops a counter that nobody has asked for in six months.
 */
const ABACUS = "https://abacus.jasoncameron.dev";
const SHELF = "tally-q7m2x9vd4k";

async function abacus(what: "get" | "hit", name: string) {
  const answer = await fetch(`${ABACUS}/${what}/${SHELF}/${name}`, { signal: AbortSignal.timeout(5000) });
  // Nothing has been counted under this name yet.
  if (what === "get" && answer.status === 404) return 0;
  if (!answer.ok) throw new Error(`Abacus answered ${answer.status}`);
  const { value } = (await answer.json()) as { value?: unknown };
  if (typeof value !== "number") throw new Error("Abacus gave no number");
  return value;
}

/** The numbers from Abacus, after counting this visit, and this person if it is their first. */
async function tally(visit: boolean, first: boolean) {
  const [people, visits] = await Promise.all([abacus(first ? "hit" : "get", PEOPLE), abacus(visit ? "hit" : "get", VISITS)]);
  return { people, visits };
}

async function count(request: Request) {
  const database = link && token;
  /** Previews of a change show the numbers, but never alter them. */
  const real = !process.env.VERCEL_ENV || process.env.VERCEL_ENV === "production";
  if (request.method === "GET" || !real) return database ? read() : tally(false, false);

  const { first } = (await request.json().catch(() => ({}))) as { first?: unknown };
  if (typeof first !== "boolean") return null;
  if (!database) return tally(true, first);
  const hour = `visits:hour:${Math.floor(Date.now() / 3_600_000)}`;
  const [many] = await redis(["INCR", hour], ["EXPIRE", hour, 7200]);
  if (Number(many) > MOST) return read();
  return read(["INCR", VISITS], ...(first ? [["INCR", PEOPLE]] : []));
}

export default {
  async fetch(request: Request) {
    const say = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
    if (!["GET", "POST"].includes(request.method)) return say({ error: "Not allowed" }, 405);
    try {
      const counted = await count(request);
      return counted ? say(counted) : say({ error: "Say whether it is the first visit" }, 400);
    } catch (error) {
      console.error(error);
      return say({ error: "The count is not available" }, 502);
    }
  },
};
