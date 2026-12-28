import { useEffect, useState } from "react";

/** Set once this browser has been counted. It stays in the browser. */
const COUNTED = "portfolio:visited";
const OWNER = "portfolio:owner";
/** How many people have opened the site, and whether this browser is the owner's, which never counts. */
export interface Visitors {
  people: number;
  owner: boolean;
}

async function ask(first = false) {
  const answer = await fetch("/api/visitors", first ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ first }) } : {});
  if (!answer.ok) throw new Error(`The counter answered ${answer.status}`);
  return (await answer.json()) as { people: number };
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

/** Programs that open pages by themselves are nobody. */
const robot = navigator.webdriver || /bot|crawl|spider|headless|lighthouse/i.test(navigator.userAgent);
const counted = () => localStorage.getItem(COUNTED) !== null;

async function visit(): Promise<Visitors> {
  // To see the board where there is no server: VITE_VISITORS=128 npm run dev
  const people = Number(import.meta.env.VITE_VISITORS);
  if (people) return { people, owner };
  try {
    if (!owner && !robot && !counted()) {
      // Written first: a browser that remembers nothing would be a new person each time, so it is not counted.
      localStorage.setItem(COUNTED, String(Date.now()));
      try {
        return { ...(await ask(true)), owner };
      } catch (error) {
        // It was not counted after all.
        localStorage.removeItem(COUNTED);
        throw error;
      }
    }
  } catch {
    /* the number is shown all the same, if it can be had */
  }
  return { ...(await ask()), owner };
}

let asked: Promise<Visitors> | null = null;

/** Counts whoever opens the site in this browser for the first time, on the simple page as well. */
export function arrive() {
  try {
    if (owner || robot || counted()) return;
  } catch {
    return;
  }
  asked = visit();
  asked.catch(() => {});
}

/** The number, asked for once they enter. Null until the number is known, and for good if it cannot be had. */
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

export const visitorsLine = ({ people, owner }: Visitors) =>
  `${people.toLocaleString("en-IN")} ${people === 1 ? "person has" : "people have"} visited this site.${owner ? " You are not counted." : ""}`;
