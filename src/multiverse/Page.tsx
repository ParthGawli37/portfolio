import { useEffect, useRef, type ReactNode } from "react";
import type { PortfolioData } from "../types/portfolio";
import Logo from "./Logo";
import { whenAndWhere, years, type PageId } from "./pages";

interface Props {
  id: PageId;
  name: string;
  data: PortfolioData;
  /** The stops before and after it on the journey. */
  before: { name: string; go: () => void } | null;
  after: { name: string; go: () => void } | null;
  onGo: (id: PageId) => void;
  onResume: () => void;
  /** Seconds until the words appear, while the visitor walks there. */
  wait: number;
}

const Out = ({ href, solid, children }: { href: string; solid?: boolean; children: ReactNode }) => (
  <a className={solid ? "mv-button mv-solid" : "mv-button"} href={href} {...(/^(mailto|tel):/.test(href) ? {} : { target: "_blank", rel: "noreferrer" })}>
    {children}
  </a>
);

function words(id: PageId, data: PortfolioData, onGo: Props["onGo"], onResume: Props["onResume"]) {
  const { personal, about, experience, education, skills, certifications, contact, socialLinks, futureSections } = data;
  const github = socialLinks.find((s) => s.icon === "github");
  const linkedin = socialLinks.find((s) => s.icon === "linkedin");
  switch (id) {
    case "about":
      return (
        <>
          <p className="mv-lead">{personal.tagline}</p>
          <dl className="mv-facts">
            {about.highlights.map((h) => (
              <div key={h.id}>
                <dt>{h.label}</dt>
                <dd>{h.value}</dd>
              </div>
            ))}
          </dl>
          <p>{about.summary}</p>
          <h3>How I work</h3>
          <p>{about.softSkills.join(", ")}.</p>
          <p>
            {personal.location}. {personal.availability}.
          </p>
          <p className="mv-row">
            <button className="mv-button mv-solid" onClick={onResume}>
              Read the resume
            </button>
          </p>
        </>
      );
    case "experience":
      return experience.map((e) => (
        <article key={e.id}>
          {e.images[0] && <Logo src={e.images[0]} />}
          <h3>
            {e.title}, {e.organization}
          </h3>
          <p>{whenAndWhere(e)}</p>
          {e.description && <p>{e.description}</p>}
          <ul>
            {e.highlights.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
          {e.technologies.length > 0 && (
            <p>
              <strong>Worked with:</strong> {e.technologies.join(", ")}.
            </p>
          )}
        </article>
      ));
    case "education":
      return education.map((e) => (
        <article key={e.id}>
          <h3>{e.degree}</h3>
          <p>
            {e.institution}, {e.location}
          </p>
          <p>
            {years(e.startDate, e.endDate)}
            {e.status === "expected" && " (expected)"}
          </p>
          {e.description && <p>{e.description}</p>}
        </article>
      ));
    case "skills":
      return (
        <dl className="mv-skills">
          {skills.categories.map((c) => (
            <div key={c.id}>
              <dt>{c.name}</dt>
              <dd>{c.items.join(", ")}</dd>
            </div>
          ))}
        </dl>
      );
    case "certificates":
      return (
        <>
          <p className="mv-lead">One frame on the wall for each certificate. Click its name to open the original.</p>
          <ul className="mv-links">
            {certifications.map((c) => (
              <li key={c.id}>
                <a href={c.url} target="_blank" rel="noreferrer">
                  {c.title}
                </a>
                <span>
                  {c.issuer}, {c.year}
                </span>
              </li>
            ))}
          </ul>
        </>
      );
    case "awards":
      return (
        <ul className="mv-links">
          {futureSections.awards.map((a) => (
            <li key={a.id}>
              {a.url ? (
                <a href={a.url} target="_blank" rel="noreferrer">
                  {a.title}
                </a>
              ) : (
                <strong>{a.title}</strong>
              )}
              <span>
                {a.issuer}, {a.year}
              </span>
            </li>
          ))}
        </ul>
      );
    case "linkedin":
      return (
        <>
          <p className="mv-lead">From this desk I send word of what I am doing: posts, training and certificates.</p>
          <dl className="mv-facts">
            <div>
              <dt>Role</dt>
              <dd>{personal.role}</dd>
            </div>
            <div>
              <dt>Where</dt>
              <dd>{personal.location}</dd>
            </div>
            <div>
              <dt>Certificates</dt>
              <dd>{certifications.length}</dd>
            </div>
          </dl>
          <p>{personal.availability}.</p>
          <p className="mv-row">
            {linkedin && (
              <Out href={linkedin.url} solid>
                Open LinkedIn
              </Out>
            )}
            <button className="mv-button" onClick={() => onGo("contact")}>
              Contact
            </button>
          </p>
        </>
      );
    case "contact":
      return (
        <>
          <p className="mv-lead">{contact.message}</p>
          <dl className="mv-facts">
            <div>
              <dt>Email</dt>
              <dd>
                <a href={`mailto:${contact.email}`}>{contact.email}</a>
              </dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>
                <a href={`tel:${contact.phone.replace(/[^+\d]/g, "")}`}>{contact.phone}</a>
              </dd>
            </div>
            <div>
              <dt>Where</dt>
              <dd>{contact.location}</dd>
            </div>
          </dl>
          <p>{personal.availability}.</p>
          <p className="mv-row">
            <Out href={`mailto:${contact.email}`} solid>
              Email me
            </Out>
            <button className="mv-button" onClick={onResume}>
              Read the resume
            </button>
            {github && <Out href={github.url}>GitHub</Out>}
            <button className="mv-button" onClick={() => onGo("linkedin")}>
              LinkedIn
            </button>
          </p>
        </>
      );
    default:
      return null;
  }
}

/** One page of the site, beside its place in the world. */
export default function Page({ id, name, data, before, after, onGo, onResume, wait }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), [id]);
  return (
    <section className="mv-panel mv-page" data-ui aria-labelledby="mv-page" key={id} style={{ animationDelay: `${wait}s` }}>
      <h2 id="mv-page" ref={heading} tabIndex={-1}>
        {name}
      </h2>
      {words(id, data, onGo, onResume)}
      {(id === "linkedin" || id === "contact") && (
        <p className="mv-row">
          <button className="mv-button" onClick={() => onGo("control")}>
            Look around the control room
          </button>
        </p>
      )}
      <nav className="mv-row mv-steps" aria-label="Nearby pages">
        {before && (
          <button className="mv-button" onClick={before.go}>
            <span>Previous</span> {before.name}
          </button>
        )}
        {after && (
          <button className="mv-button" onClick={after.go}>
            <span>Next</span> {after.name}
          </button>
        )}
      </nav>
    </section>
  );
}
