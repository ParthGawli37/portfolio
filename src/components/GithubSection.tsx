import { ActivityCalendar } from "react-activity-calendar";
import SectionHeading from "./SectionHeading";
import { usePortfolioData } from "../hooks/usePortfolioData";
import { githubUsernameFromUrl, useGithubContributions } from "../hooks/useGithubContributions";

const CALENDAR_THEME = {
  light: ["#1a1f2c", "#14361f", "#1c6b3a", "#2ea653", "#4ade80"],
  dark: ["#1a1f2c", "#14361f", "#1c6b3a", "#2ea653", "#4ade80"],
};

export default function GithubSection() {
  const { socialLinks } = usePortfolioData();
  const githubLink = socialLinks.find((s) => s.icon === "github");
  const username = githubLink ? githubUsernameFromUrl(githubLink.url) : null;
  const { data, total, status } = useGithubContributions(username);

  return (
    <section
      id="github"
      className="mx-auto max-w-6xl px-5 md:px-8 xl:max-w-7xl 2xl:max-w-[92rem] 2xl:px-16 py-20 md:py-28"
    >
      <SectionHeading
        index="07"
        dataKey="socialLinks.github"
        title="GitHub Activity"
        description={
          username
            ? `Commit history from the last year, pulled live from github.com/${username}.`
            : "Add a GitHub entry to portfolio.socialLinks[] to show activity here."
        }
      />

      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 md:p-8 overflow-x-auto">
        {status === "loading" && (
          <p className="font-mono text-xs text-[var(--color-text-muted)]">loading contribution history…</p>
        )}

        {status === "error" && (
          <p className="font-mono text-xs text-[var(--color-text-muted)]">
            couldn't load GitHub activity right now — check back later, or view the profile directly on{" "}
            {githubLink && (
              <a href={githubLink.url} target="_blank" rel="noreferrer" className="text-[var(--color-pass)] hover:underline">
                GitHub ↗
              </a>
            )}
            .
          </p>
        )}

        {status === "success" && (
          <div className="min-w-[640px]">
            <ActivityCalendar
              data={data}
              theme={CALENDAR_THEME}
              colorScheme="dark"
              blockSize={12}
              blockMargin={4}
              blockRadius={3}
              fontSize={12}
              showTotalCount={false}
              labels={{
                legend: { less: "less", more: "more" },
                totalCount: `${total} contributions in the last year`,
              }}
            />
            <p className="mt-4 font-mono text-xs text-[var(--color-pass)]">
              {total} contributions in the last year
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
