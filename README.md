# Parth Gawli — Portfolio

A data-driven portfolio built with React, TypeScript, Vite, Tailwind CSS, and
React Three Fiber. Every piece of content — personal info, about, experience,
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

Open `src/data/portfolio-data.json` in VS Code and edit any section:

- **experience[]** — each entry becomes a node in the Experience pipeline
  timeline (both the 3D and 2D views). Add a new object with a unique `id`
  and it appears automatically, positioned and spaced for you.
- **projects[]** — each entry becomes a card in the Projects grid.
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

## The Experience timeline

`src/components/ExperienceSection.tsx` renders:

- A **3D pipeline view** (`Experience3DScene.tsx`, React Three Fiber) —
  glowing nodes connected in sequence, draggable/zoomable camera, click a
  node to open the detail panel. Lazy-loaded so the three.js chunk is only
  fetched when this view is actually shown.
- A **2D fallback** (`ExperienceTimeline2D.tsx`) — a fully keyboard- and
  screen-reader-accessible vertical timeline with the same data and the same
  detail panel. This is used automatically when WebGL isn't available, on
  low-power/mobile devices, or when the user prefers reduced motion — and is
  always reachable via the "2D list" toggle.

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
- `public/resume/Parth_Gawli.pdf` is the resume served by the "resume.pdf ↓"
  download link in the nav — replace this file to update the download.
