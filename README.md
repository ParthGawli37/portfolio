# Parth Gawli — Portfolio

A data-driven portfolio built with React, TypeScript, Vite, and Tailwind CSS. Every piece of content — personal info, about, experience,
education, projects, skills, certifications, resume, social links, contact,
theme, SEO, and stats — lives in **one file**:

```
src/data/portfolio-data.json
```

You should never need to touch a component to add or change content. Edit
that JSON file, save, and the site updates.

## Getting started

```bash
npm install
npm run dev       # local dev server
npm run build     # production build → dist/
npm run preview   # preview the production build
```

## Editing content

The guide speaks recorded answers, so facts she mentions also stand in
`src/multiverse/guide/answers.json`. See `tools/guide/README.md` for a new recording.

Open `src/data/portfolio-data.json` in VS Code and edit any section:

- **experience[]**: each entry appears in the Experience section, newest first.
- **projects[]**: the projects described in detail. Every public GitHub repository
  joins the tree by itself.
- **futureSections.awards[]**: the Awards page appears with the first entry.
- **education[]**, **certifications[]**, **skills.categories[]** — same
  pattern: add/remove/reorder objects and the UI follows.
- **socialLinks[]** — powers the Contact section's link list.
- **theme.colors / theme.fonts** — the design tokens. If you change these,
  also update the matching values in `src/index.css` (`@theme` block) since
  Tailwind's utility classes read from CSS variables defined there.
- **seo** — page `<title>`, meta description, keywords, and OG image are
  synced at runtime from this object (see `src/hooks/useSeo.ts`).

The shape of the JSON is documented in `src/types/portfolio.ts` — every field
is typed, so TypeScript will flag a typo'd key at build time.

## The visitor counter

A board in the control room says how many people have entered the multiverse, and how often. `api/visitors.ts`
runs on Vercel and keeps the count with [Abacus](https://v2.jasoncameron.dev/abacus), a free public counter
that needs no account and no key. When Abacus does not answer, the site leaves the board out.

Abacus is run by one volunteer, and anybody who finds the counter's name in this code can add to it. For
a count of your own, open **Storage** in the Vercel project, create an **Upstash for Redis** database,
connect it to the project and redeploy. The function then uses that instead, starting from zero.

- Only the two totals are kept, and nothing about any visitor. Each browser remembers by itself
  that it has been counted, and counts as one person.
- Coming back after half an hour or more is a new visit. A reload is not.
- Open the site once with `?owner` at the end of the address, in each browser of your own. It is
  then never counted. Visits from before that stay in the totals. `?owner=off` undoes that.
- `VITE_VISITORS=128,342 npm run dev` shows the board with made-up numbers.

## The three Norns

`repo-caretaker` has no star on the tree. It is the three figures under it: Urd, Verdandi and Skuld, one for
each of its workflows. A Norn stands at the end of her root while her workflow runs and sleeps under the tree
when it does not. `src/lib/norns.ts` asks GitHub for the public list of runs every four minutes, and if there is
no answer all three sleep and nothing is said about their work. `VITE_NORNS=example` shows them working by turns
with made-up states. `isKeeper` in `src/multiverse/universes.ts` says which repository they stand for.

## The look

The four fills are the browser inspector's box-model colours: margin, border,
padding and content. They are defined in `src/index.css`.

The panel in the hero runs real checks on the live page and outlines each
element as it goes. The checks are in `src/lib/selfCheck.ts`; a check that fails
shows as failed, so keep them true when you change the page.

## The journey

The site opens on a 3D journey (`src/film/`): scrolling, or Play, flies the camera
through one level per project and ends in a city with one building per public
GitHub repository. `world.ts` holds the camera, light and input, `levels.ts` the
scenes, and `Film.tsx` the words and controls. Visitors without WebGL, or who
prefer reduced motion, get the page instead, and so do links to a section such
as `/#projects`.

## Exploring the page

`src/components/Explorer.tsx` adds two modes, both closed with Escape:

- **Inspect this page** outlines any element and writes a Selenium check for it
  (`src/lib/locator.ts`).
- **Find 5 bugs** breaks five things until the visitor reports them. The bugs are
  listed in `src/lib/bugHunt.ts`; a component plants one with `useBug(id)`.

## GitHub

Public repositories load from GitHub on each visit, so new ones appear without a
redeploy: each is a block in the growth chart (`src/components/RepoGrowth.tsx`),
and the latest six are listed. If GitHub can't be reached, `src/data/github-snapshot.json` is shown
with its date. Repositories already linked from `projects[]` are left out.

## Adding future content

The JSON already has placeholders for things you'll likely add later:
`futureSections.blogs`, `.publications`, `.openSourceContributions`,
`.speakingEngagements`, `.awards`. Wire up a new section component the same
way the existing ones read from `usePortfolioData()` whenever you're ready to
surface one of these.

## Deploying

This is a static Vite build — `npm run build` outputs `dist/`, which can be
deployed as-is to Vercel, Netlify, GitHub Pages, or any static host.

## Notes on this handoff

- Project links in `portfolio-data.json` currently point at the GitHub
  profile (`github.com/ParthGawli37`) because the source resume only listed
  "GitHub: Link" without specific repo URLs — swap in the real repo links
  per project when you have them.
- LinkedIn's public profile page couldn't be fetched programmatically (it's
  behind bot-protection), so this portfolio was built from the resume PDF
  only. Anything LinkedIn has that the resume doesn't (a longer bio,
  recommendations, extra projects) can be added straight into the JSON.
- `public/resume/Parth_Gawli.pdf` is the resume served by the "Download resume"
  button in the hero, so replace this file to update the download.
