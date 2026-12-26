import { useRef, useState } from "react";
import portraitUrl from "../assets/portrait.webp";
import type { PortfolioData } from "../types/portfolio";
import { month, years } from "./pages";
import { day, type Universe } from "./universes";

interface Props {
  data: PortfolioData;
  /** Every public project on GitHub, oldest first. */
  worlds: Universe[];
  takenOn: string | null;
  onEnter: () => void;
  onResume: () => void;
}

const away = { target: "_blank", rel: "noreferrer" };

/** The first page: who this is in ten seconds, then everything else below it, without any 3D. */
export default function Simple({ data, worlds, takenOn, onEnter, onResume }: Props) {
  const { personal, about, experience, education, projects, skills, certifications, contact, socialLinks, futureSections } = data;
  const link = (icon: string) => socialLinks.find((s) => s.icon === icon);
  const [github, linkedin] = [link("github"), link("linkedin")];
  const enter = useRef<HTMLButtonElement>(null);
  /** The way into the multiverse is out of view, so a second one is shown at the bottom. */
  const [passed, setPassed] = useState(false);
  return (
    <div className="sp" tabIndex={-1} onScroll={() => setPassed((enter.current?.getBoundingClientRect().bottom ?? 1) < 0)}>
      <section className="sp-first">
        <img src={portraitUrl} alt={`${personal.name} in a dark blue suit and glasses`} width={800} height={1000} />
        <div>
          <h1>{personal.name}</h1>
          <p className="sp-role">
            {personal.role}, {personal.location.split(",")[0]}
          </p>
          <p>{personal.availability}.</p>
          <ul className="sp-best" aria-label="Best projects">
            {projects.slice(0, 3).map((p) => (
              <li key={p.id}>
                <a href={p.links[0]?.url} {...away}>
                  {p.title}
                </a>
                <span>
                  {p.stats.map((s) => `${s.label}: ${s.value.replaceAll(" · ", ", ")}`).join(". ")}
                </span>
              </li>
            ))}
          </ul>
          <p className="sp-ways">
            <button ref={enter} className="sp-enter" onClick={onEnter}>
              Enter the multiverse
              <small>My work as a place you walk through</small>
            </button>
          </p>
          <p className="sp-links">
            <button onClick={onResume}>Resume</button>
            {github && (
              <a href={github.url} {...away}>
                GitHub
              </a>
            )}
            {linkedin && (
              <a id="sp-linkedin" href={linkedin.url} {...away}>
                LinkedIn
              </a>
            )}
            <a href={`mailto:${contact.email}`}>{contact.email}</a>
          </p>
        </div>
      </section>

      <div className="sp-rest">
        <section id="sp-about">
          <h2>About</h2>
          <div>
            <p className="sp-lead">{about.summary}</p>
            <dl className="sp-facts">
              {about.highlights.map((h) => (
                <div key={h.id}>
                  <dt>{h.label}</dt>
                  <dd>{h.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
        <section id="sp-projects">
          <h2>Projects</h2>
          <div>
            {projects.map((p) => (
              <article key={p.id} id={`sp-${p.id}`}>
                <h3>
                  <a href={p.links[0]?.url} {...away}>
                    {p.title}
                  </a>
                </h3>
                <p>{p.summary}</p>
                <p className="sp-small">{p.technologies.join(", ")}</p>
              </article>
            ))}
            <h3>Everything on GitHub</h3>
            <p className="sp-small">
              {worlds.length} projects, newest first, {takenOn ? `as GitHub had them on ${day(takenOn)}` : "live from GitHub"}.
            </p>
            <ul className="sp-all">
              {[...worlds].reverse().map((w) => (
                <li key={w.id}>
                  <a href={w.url} {...away}>
                    {w.name}
                  </a>
                  <span>{[w.language, w.born.slice(0, 4)].filter(Boolean).join(", ")}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <section id="sp-experience">
          <h2>Experience</h2>
          <div>
            {experience.map((e) => (
              <article key={e.id}>
                <h3>
                  {e.title}, {e.organization}
                </h3>
                <p className="sp-small">
                  {month(e.startDate)} to {e.current ? "today" : month(e.endDate)}, {e.location}
                </p>
                <ul className="sp-points">
                  {e.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>
        <section id="sp-skills">
          <h2>Skills</h2>
          <dl className="sp-skills">
            {skills.categories.map((c) => (
              <div key={c.id}>
                <dt>{c.name}</dt>
                <dd>{c.items.join(", ")}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section id="sp-education">
          <h2>Education</h2>
          <div>
            {education.map((e) => (
              <article key={e.id}>
                <h3>{e.degree}</h3>
                <p className="sp-small">
                  {e.institution}, {years(e.startDate, e.endDate)}
                  {e.status === "expected" && " (expected)"}
                </p>
              </article>
            ))}
          </div>
        </section>
        <section id="sp-certificates">
          <h2>Certificates</h2>
          <ul className="sp-all">
            {certifications.map((c) => (
              <li key={c.id}>
                <a href={c.url} {...away}>
                  {c.title}
                </a>
                <span>
                  {c.issuer}, {c.year}
                </span>
              </li>
            ))}
          </ul>
        </section>
        {futureSections.awards.length > 0 && (
          <section id="sp-awards">
            <h2>Awards</h2>
            <ul className="sp-all">
              {futureSections.awards.map((a) => (
                <li key={a.title}>
                  <span>{a.title}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section id="sp-contact">
          <h2>Contact</h2>
          <div>
            <p className="sp-lead">{contact.message}</p>
            <p className="sp-links">
              <a href={`mailto:${contact.email}`}>{contact.email}</a>
              <a href={`tel:${contact.phone.replace(/[^+\d]/g, "")}`}>{contact.phone}</a>
            </p>
            <p className="sp-ways">
              <button className="sp-enter" onClick={onEnter}>
                Enter the multiverse
                <small>My work as a place you walk through</small>
              </button>
            </p>
          </div>
        </section>
      </div>
      {passed && (
        <button className="sp-enter sp-again" onClick={onEnter}>
          Enter the multiverse
        </button>
      )}
    </div>
  );
}
