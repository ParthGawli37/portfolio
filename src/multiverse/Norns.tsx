import type { CSSProperties } from "react";
import type { NornNews } from "../lib/norns";
import { JOBS, NORNS, type Who } from "./norns-who";

interface Props {
  news: NornNews | null;
  /** The one the visitor stands in front of. Without the 3D scene nobody can be visited. */
  met: Who | null;
  onMeet?: (who: Who) => void;
}

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

/** The three behind the one project that has no star: who does what, and who works just now. */
export default function Norns({ news, met, onMeet }: Props) {
  return (
    <div className="mv-norns">
      <p>Three agents that work on their own, named after the Norns of Norse myth, who tend the World Tree. Here they stand at its roots while they work, and sleep under it when there is nothing to do.</p>
      <ul>
        {NORNS.map((who) => {
          const { name, job, colour } = JOBS[who];
          const last = news?.last[who];
          const words = (
            <>
              <strong>{name}</strong>
              {news && <em data-awake={news.awake[who] || undefined}>{news.awake[who] ? "Working now" : last ? `Resting since ${when(last)}` : "Resting"}</em>}
              <span>{job}</span>
            </>
          );
          return (
            <li key={who} style={{ "--hers": colour } as CSSProperties}>
              {onMeet ? (
                <button aria-pressed={who === met} onClick={() => onMeet(who)}>
                  {words}
                </button>
              ) : (
                <div>{words}</div>
              )}
            </li>
          );
        })}
      </ul>
      {news?.example && <p>Example: who works and who rests is made up here.</p>}
    </div>
  );
}
