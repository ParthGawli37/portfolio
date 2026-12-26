import { useEffect, useMemo, useRef, useState } from "react";
import { STAGES, daysOf, growthAt, stageOf, type Universe } from "./universes";

const DAY = 864e5;
/** Seconds the tree takes from its first branch to today. */
const SECONDS = 16;
/** How far the slider looks past today. */
const AHEAD = [120, 240, 365];

interface Props {
  worlds: Universe[];
  time: number;
  today: number;
  calm: boolean;
  onTime: (time: number) => void;
  onClose: () => void;
}

const month = (time: number) => new Date(time).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** A slider through the life of the tree. Each new repository is one step, so quiet years pass quickly. */
export default function Growth({ worlds, time, today, calm, onTime, onClose }: Props) {
  const stops = useMemo(() => [...worlds.map((w) => Date.parse(w.born)), today, ...AHEAD.map((d) => today + d * DAY)], [worlds, today]);
  const now = stops.length - 1 - AHEAD.length;
  const [at, setAt] = useState(() => (calm ? now : 0));
  const [playing, setPlaying] = useState(!calm);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const show = (value: number) => {
    setAt(value);
    const i = Math.min(Math.floor(value), stops.length - 2);
    onTime(stops[i] + (stops[i + 1] - stops[i]) * (value - i));
  };
  const step = useRef(show);
  step.current = show;
  const place = useRef(at);
  place.current = at;
  useEffect(() => {
    if (!playing) return;
    const every = 100;
    const timer = setInterval(() => {
      const next = Math.min(now, place.current + (now / SECONDS) * (every / 1000));
      step.current(next);
      if (next === now) setPlaying(false);
    }, every);
    return () => clearInterval(timer);
  }, [playing, now]);

  const alive = worlds.filter((w) => growthAt(w, time, today) !== null);
  const ahead = Math.max(0, time - today) / DAY;
  const daysThen = (w: Universe) => (ahead ? daysOf(w) + ahead : Math.min(daysOf(w), (time - Date.parse(w.born)) / DAY));
  const tally = STAGES.map((s, i) => ({ name: s.name.toLowerCase(), n: alive.filter((w) => stageOf(daysThen(w)) === i).length })).filter((s) => s.n);

  return (
    <section className="mv-bar mv-growth" data-ui aria-labelledby="mv-growth">
      <h2 id="mv-growth" ref={heading} tabIndex={-1}>
        {Math.abs(time - today) < DAY ? "Today" : month(time)}
      </h2>
      <p>
        {ahead >= 1 && <strong>Imagined: what a year of steady work on every project would do. </strong>}
        {alive.length} {alive.length === 1 ? "universe" : "universes"}: {tally.map((s) => `${s.name} ${s.n}`).join(", ")}.
      </p>
      <label>
        <span className="mv-hidden">Moment in time</span>
        <input
          type="range"
          min={0}
          max={stops.length - 1}
          step={0.05}
          value={at}
          aria-valuetext={month(time)}
          onChange={(e) => {
            setPlaying(false);
            show(+e.target.value);
          }}
        />
        <span className="mv-today" style={{ left: `${(now / (stops.length - 1)) * 100}%` }} aria-hidden="true">
          Today
        </span>
      </label>
      <p className="mv-row">
        <button
          className="mv-button"
          onClick={() => {
            if (!playing && at >= now) show(0);
            setPlaying(!playing);
          }}
        >
          {playing ? "Pause" : at >= now ? "Play from the start" : "Play"}
        </button>
        <button
          className="mv-button"
          onClick={() => {
            setPlaying(false);
            show(stops.length - 1);
          }}
        >
          Imagine a year ahead
        </button>
        <button className="mv-button mv-solid" onClick={onClose}>
          Done
        </button>
      </p>
    </section>
  );
}
