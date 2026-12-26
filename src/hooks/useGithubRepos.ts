import { useEffect, useState } from "react";
import snapshot from "../data/github-snapshot.json";

export interface Repo {
  name: string;
  description: string | null;
  language: string | null;
  created_at: string;
  pushed_at: string;
  html_url: string;
  fork: boolean;
}

/** Pulls a GitHub username out of a profile URL like https://github.com/ParthGawli37 */
export function githubUsernameFromUrl(url: string): string | null {
  try {
    const { pathname } = new URL(url);
    const [username] = pathname.replace(/^\/+/, "").split("/");
    return username || null;
  } catch {
    return null;
  }
}

const RECHECK = 5 * 60_000;

/**
 * The user's public repositories, newest push first, straight from GitHub.
 * GitHub allows 60 anonymous requests an hour per visitor; if that runs out
 * or the request fails, the saved copy is shown with its date.
 */
export function useGithubRepos(username: string | null) {
  const [live, setLive] = useState<Repo[] | null>(null);

  useEffect(() => {
    if (!username) return;
    const abort = new AbortController();
    let asked = 0;
    const ask = () => {
      asked = Date.now();
      fetch(`https://api.github.com/users/${username}/repos?sort=pushed&per_page=100`, { signal: abort.signal })
        .then((res) => (res.ok ? (res.json() as Promise<Repo[]>) : Promise.reject(new Error(String(res.status)))))
        .then(setLive)
        .catch(() => {
          /* keep what is shown */
        });
    };
    ask();
    // A page left open looks again when the visitor comes back to it.
    const onReturn = () => {
      if (!document.hidden && Date.now() - asked > RECHECK) ask();
    };
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      abort.abort();
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [username]);

  return { repos: live ?? (snapshot.repos as Repo[]), takenOn: live ? null : snapshot.takenOn };
}
