import { useEffect, useRef, type ReactNode } from "react";
import { STAGES, day, daysOf, stageOf, type Universe } from "./universes";

interface Props {
  world: Universe;
  /** Where it stands in the journey. */
  place: string;
  isNew: boolean;
  /** Its neighbours on the journey. */
  before: Universe;
  after: Universe;
  onVisit: (id: string) => void;
  onBack: () => void;
  /** Said in place of how far its earth has come, by the one project that has none. */
  instead?: ReactNode;
}

/** What there is to know about the world in view. */
export default function WorldPanel({ world, place, isNew, before, after, onVisit, onBack, instead }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), [world.id]);
  const { project } = world;
  const days = Math.floor(daysOf(world));
  const stage = stageOf(daysOf(world));
  const next = STAGES[stage + 1];
  return (
    <section className="mv-panel" data-ui aria-labelledby="mv-world" key={world.id}>
      <button className="mv-button mv-quiet" onClick={onBack}>
        Back to all universes
      </button>
      <h2 id="mv-world" ref={heading} tabIndex={-1}>
        {world.name}
      </h2>
      <p>{place}</p>
      {isNew && <p className="mv-new">New since your last visit</p>}
      <p className="mv-lead">{project?.summary ?? world.about ?? (world.language ? `A project in ${world.language}.` : "A project on GitHub.")}</p>
      {project && (
        <>
          <ul>
            {project.description.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p>{project.technologies.join(", ")}</p>
        </>
      )}
      {instead ?? (
        <div className="mv-stage">
          <p>
            <strong>{STAGES[stage].name}</strong>, stage {stage + 1} of {STAGES.length}
          </p>
          <span aria-hidden="true">
            {STAGES.map((s, i) => (
              <i key={s.name} data-on={i <= stage || undefined} />
            ))}
          </span>
          <p>
            {days < 1 ? "All of its work so far was pushed within a day." : `${days} ${days === 1 ? "day" : "days"} from the first push to the latest.`}
            {next && ` At ${next.days} days: ${next.name.toLowerCase()}.`}
          </p>
        </div>
      )}
      <dl className="mv-facts">
        {project?.stats.map((s) => (
          <div key={s.label}>
            <dt>{s.label}</dt>
            <dd>{s.value.replaceAll(" · ", ", ")}</dd>
          </div>
        ))}
        {world.language && (
          <div>
            <dt>Mostly</dt>
            <dd>{world.language}</dd>
          </div>
        )}
        <div>
          <dt>Began</dt>
          <dd>{day(world.born)}</dd>
        </div>
        {world.changed && (
          <div>
            <dt>Last change</dt>
            <dd>{day(world.changed)}</dd>
          </div>
        )}
      </dl>
      <p className="mv-row">
        <a className="mv-button mv-solid" href={world.url} target="_blank" rel="noreferrer">
          Open on GitHub
        </a>
      </p>
      <nav className="mv-row mv-steps" aria-label="Nearby universes">
        <button className="mv-button" onClick={() => onVisit(before.id)}>
          <span>Previous</span> {before.name}
        </button>
        <button className="mv-button" onClick={() => onVisit(after.id)}>
          <span>Next</span> {after.name}
        </button>
      </nav>
    </section>
  );
}
