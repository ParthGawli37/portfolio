import { useEffect, useState } from "react";

/** When this browser was last counted. It stays in the browser. */
const LAST = "portfolio:visited";
const OWNER = "portfolio:owner";
/** Coming back within half an hour is still the same visit, so a reload adds nothing. */
const PAUSE = 30 * 60_000;

/** How many people have entered the multiverse, how often in all, and whether this browser is the owner's, which never counts. */
export interface Visitors {
  people: number;
  visits: number;
  owner: boolean;
}

async function ask(first?: boolean) {
  const answer = await fetch("/api/visitors", first === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ first }) });
  if (!answer.ok) throw new Error(`The counter answered ${answer.status}`);
  return (await answer.json()) as { people: number; visits: number };
}

/** Opening the site once with ?owner makes this browser the owner's, for good: it is not counted. ?owner=off undoes that. */
const owner = (() => {
  try {
    return isOwner();
  } catch {
    return false;
  }
})();
function isOwner() {
  const url = new URL(location.href);
  const said = url.searchParams.get("owner");
  if (said !== null) {
    if (said === "off") localStorage.removeItem(OWNER);
    else localStorage.setItem(OWNER, "yes");
    url.searchParams.delete("owner");
    history.replaceState(history.state, "", url);
  }
  return localStorage.getItem(OWNER) !== null;
}

async function visit(): Promise<Visitors> {
  // To see the board where there is no server: VITE_VISITORS=128,342 npm run dev
  const [people, visits] = String(import.meta.env.VITE_VISITORS ?? "").split(",").map(Number);
  if (visits) return { people, visits, owner };
  try {
    const last = localStorage.getItem(LAST);
    if (!owner && Date.now() - Number(last) > PAUSE) {
      // Written first: a browser that remembers nothing would be a new person each time, so it is not counted.
      localStorage.setItem(LAST, String(Date.now()));
      try {
        return { ...(await ask(!last)), owner };
      } catch (error) {
        // It was not counted after all.
        if (last) localStorage.setItem(LAST, last);
        else localStorage.removeItem(LAST);
        throw error;
      }
    }
  } catch {
    /* the numbers are shown all the same, if they can be had */
  }
  return { ...(await ask()), owner };
}

let asked: Promise<Visitors> | null = null;

/** Counts this visit once they enter. Null until the number is known, and for good if it cannot be had. */
export function useVisitors(entered: boolean) {
  const [visitors, setVisitors] = useState<Visitors | null>(null);
  useEffect(() => {
    if (!entered) return;
    let gone = false;
    asked ??= visit();
    asked.then(
      (value) => !gone && setVisitors(value),
      () => {},
    );
    return () => void (gone = true);
  }, [entered]);
  return visitors;
}

export const visitorsLine = ({ people, visits, owner }: Visitors) =>
  `${people.toLocaleString("en-IN")} ${people === 1 ? "person has" : "people have"} visited this world, ${visits === 1 ? "once" : `${visits.toLocaleString("en-IN")} times`} in all.${owner ? " Your own visits are not counted." : ""}`;
