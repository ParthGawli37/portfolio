import { useEffect, useState } from "react";
import { NORNS, type Awake, type Who } from "../multiverse/norns-who";

/** What the three agents of repo-caretaker are doing. */
export interface NornNews {
  awake: Awake;
  /** When each of them last finished a piece of work. */
  last: Partial<Record<Who, string>>;
  /** Made up, to show both states. */
  example: boolean;
}

const RECHECK = 4 * 60_000;
const ASLEEP: Awake = { urd: false, verdandi: false, skuld: false };

interface Run {
  name: string;
  status: string;
  updated_at: string;
}
/** Each of them is a workflow of her own, and GitHub tells everyone which workflows of a public repository are running. */
function read(runs: Run[]): NornNews {
  const news: NornNews = { awake: { ...ASLEEP }, last: {}, example: false };
  // The newest run comes first.
  for (const run of runs) {
    const who = NORNS.find((n) => n === run.name?.toLowerCase());
    if (!who) continue;
    if (run.status === "in_progress") news.awake[who] = true;
    else if (run.status === "completed") news.last[who] ??= run.updated_at;
  }
  return news;
}

/** VITE_NORNS=example shows them working and resting by turns, without asking anyone. */
const EXAMPLE = import.meta.env.VITE_NORNS === "example";

/** Null as long as nobody knows, and then all three sleep: they never pretend to work. */
export function useNorns(url: string | undefined): NornNews | null {
  const [news, setNews] = useState<NornNews | null>(null);
  useEffect(() => {
    if (!url) return;
    if (EXAMPLE) {
      const turns: Awake[] = [
        { urd: true, verdandi: false, skuld: true },
        { urd: true, verdandi: true, skuld: true },
        { urd: false, verdandi: true, skuld: true },
        { urd: false, verdandi: true, skuld: false },
        { urd: true, verdandi: true, skuld: false },
        { urd: true, verdandi: false, skuld: false },
      ];
      let turn = 0;
      const show = () => setNews({ awake: turns[turn++ % turns.length], last: {}, example: true });
      show();
      const clock = window.setInterval(show, 24_000);
      return () => clearInterval(clock);
    }
    const abort = new AbortController();
    const ask = () => {
      if (document.hidden) return;
      fetch(`https://api.github.com/repos/${new URL(url).pathname.slice(1)}/actions/runs?per_page=30`, { signal: abort.signal })
        .then((res) => (res.ok ? (res.json() as Promise<{ workflow_runs: Run[] }>) : Promise.reject(new Error(String(res.status)))))
        .then((all) => setNews(read(all.workflow_runs)))
        .catch(() => !abort.signal.aborted && setNews(null));
    };
    ask();
    const clock = window.setInterval(ask, RECHECK);
    document.addEventListener("visibilitychange", ask);
    return () => {
      abort.abort();
      clearInterval(clock);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [url]);
  return news;
}
