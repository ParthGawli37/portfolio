import { useEffect, useState } from "react";

export interface ContributionDay {
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

interface FetchState {
  data: ContributionDay[];
  total: number;
  status: "loading" | "success" | "error";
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

/**
 * Fetches a year of GitHub contribution activity via the public
 * github-contributions-api (a CORS-friendly mirror of GitHub's own
 * calendar data, shaped for calendar-heatmap components). No token, no
 * server needed — safe to call straight from the browser.
 */
export function useGithubContributions(username: string | null) {
  const [state, setState] = useState<FetchState>({ data: [], total: 0, status: "loading" });

  useEffect(() => {
    if (!username) {
      setState({ data: [], total: 0, status: "error" });
      return;
    }

    let cancelled = false;
    setState((s) => ({ ...s, status: "loading" }));

    fetch(`https://github-contributions-api.jogruber.de/v4/${username}?y=last`)
      .then((res) => {
        if (!res.ok) throw new Error(`GitHub contributions request failed (${res.status})`);
        return res.json();
      })
      .then((json: { contributions: ContributionDay[]; total?: Record<string, number> }) => {
        if (cancelled) return;
        const total = json.total
          ? Object.values(json.total).reduce((sum, n) => sum + n, 0)
          : json.contributions.reduce((sum, d) => sum + d.count, 0);
        setState({ data: json.contributions, total, status: "success" });
      })
      .catch(() => {
        if (!cancelled) setState({ data: [], total: 0, status: "error" });
      });

    return () => {
      cancelled = true;
    };
  }, [username]);

  return state;
}
