/**
 * The music. One short theme runs through the whole story, played by other
 * instruments in every place: bells in the halls, a choir under the tree,
 * strings while the worlds close in, brass and drums in the fight. In the
 * facility a tune of its own plays, soft and slow, as from a radio in 1974.
 */

export type Mood = "still" | "lounge" | "hall" | "tree" | "city" | "space" | "fusion" | "battle";

interface Scene {
  /** Beats a minute. */
  pace: number;
  /** One chord a bar, in half tones above the low E. */
  chords: number[][];
  pad?: number;
  choir?: number;
  bells?: number;
  strings?: number;
  drums?: number;
  brass?: number;
  bass?: number;
}

const [Em, C, G, D, Am, Bm, F, B] = [[0, 7, 15], [-4, 12, 15], [3, 10, 19], [-2, 14, 17], [5, 12, 20], [7, 14, 22], [1, 8, 17], [7, 11, 18]];
const SCENES: Record<Exclude<Mood, "still" | "lounge">, Scene> = {
  hall: { pace: 66, chords: [Em, C, G, D], pad: 1.2, bells: 0.8, bass: 0.5 },
  tree: { pace: 58, chords: [C, G, Em, D, C, Am, Em, Bm], pad: 1.2, choir: 1.1, bells: 1.1, bass: 0.6 },
  city: { pace: 96, chords: [Em, Em, F, Em, C, Am, F, B], pad: 0.5, strings: 0.75, drums: 0.45, bass: 0.7 },
  space: { pace: 96, chords: [Em, F, Em, B], pad: 0.6, choir: 0.9, strings: 0.6, drums: 0.7, bass: 0.8 },
  fusion: { pace: 108, chords: [Em, C, Am, B], pad: 0.5, choir: 1, strings: 0.8, drums: 1, brass: 0.8, bass: 0.9 },
  battle: { pace: 132, chords: [Em, Em, C, D, Em, G, F, B], pad: 0.35, choir: 0.45, strings: 1, drums: 1, brass: 0.75, bass: 1 },
};
/** The theme: when (in quarters of a bar), how high above the chord's place in the scale, how long. */
const THEME = [
  [0, 24, 1.5], [1.5, 31, 0.5], [2, 32, 1], [3, 31, 1],
  [4, 27, 1.5], [5.5, 26, 0.5], [6, 24, 2],
  [8, 24, 1.5], [9.5, 31, 0.5], [10, 34, 1], [11, 36, 1],
  [12, 35, 1.5], [13.5, 31, 0.5], [14, 30, 2],
];
/** The tune of the facility: 32 bars, with a flute in some and only the electric piano in the others. */
const LOUNGE = {
  pace: 80,
  /** For each bar the bass note, and what the right hand holds. */
  chords: {
    G: [15, 31, 34, 38, 41],
    e: [12, 27, 31, 34, 38],
    a: [17, 27, 32, 36, 43],
    D: [10, 32, 36, 38, 43],
    C: [20, 31, 34, 36, 39],
    b: [19, 29, 34, 38, 41],
  } as Record<string, number[]>,
  bars: "GeaD GeaD CbaD GeaD CbaD CbaD GeaD GeaD".replaceAll(" ", ""),
  /** When (in quarters), which note, how long. */
  first: [[1, 46, 1.5], [2.5, 43, 0.5], [3, 41, 1], [4, 39, 1.5], [5.5, 43, 0.5], [6, 38, 2], [8, 44, 1.5], [9.5, 43, 0.5], [10, 41, 1], [11, 48, 1], [12, 46, 3]],
  second: [[0, 48, 1.5], [1.5, 51, 0.5], [2, 50, 1], [3, 48, 1], [4, 46, 1.5], [5.5, 50, 0.5], [6, 43, 2], [8, 44, 1], [9, 46, 1], [10, 48, 1], [11, 44, 1], [12, 43, 1.5], [13.5, 41, 2.5]],
  /** Which of the two the flute plays in each group of four bars, if any. */
  sung: ["first", null, "second", "first", null, "second", "first", null] as const,
};
const pitch = (step: number) => 41.2 * 2 ** (step / 12);

export function createScore(ctx: BaseAudioContext, dry: AudioNode, wet: AudioNode, hiss: AudioBuffer, small: boolean) {
  let mood: Mood = "still";
  let bar = 0;
  let next = 0;
  let tension = 0;
  const bus = ctx.createGain();
  bus.gain.value = 0;
  /** Behind a closed door only the low notes are heard. */
  const wall = ctx.createBiquadFilter();
  wall.frequency.value = 18000;
  bus.connect(wall).connect(dry);
  const echo = ctx.createGain();
  echo.gain.value = 0.55;
  wall.connect(echo).connect(wet);

  /** One held or struck sound, with its own filter and place between left and right. */
  function voice(at: number, long: number, loud: number, f: number, o: { type?: OscillatorType; rise?: number; fall?: number; bright?: number; dull?: number; pan?: number; wide?: number; hold?: boolean }) {
    const g = ctx.createGain();
    const { rise = 0.01, fall = long, bright = 1200, dull = bright, wide = 0 } = o;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(loud, at + rise);
    const end = at + long + (o.hold ? fall : 0);
    if (o.hold) g.gain.setValueAtTime(loud, Math.max(at + rise, at + long));
    g.gain.exponentialRampToValueAtTime(loud * 0.015, end - 0.01);
    g.gain.linearRampToValueAtTime(0, end);
    const soft = ctx.createBiquadFilter();
    soft.frequency.setValueAtTime(bright, at);
    soft.frequency.exponentialRampToValueAtTime(dull, end);
    const pan = ctx.createStereoPanner();
    pan.pan.value = o.pan ?? 0;
    for (const detune of wide ? [-wide, wide] : [0]) {
      const osc = ctx.createOscillator();
      osc.type = o.type ?? "sine";
      osc.frequency.value = f;
      osc.detune.value = detune;
      osc.connect(soft);
      osc.start(at);
      osc.stop(end + 0.05);
    }
    soft.connect(g).connect(pan).connect(bus);
  }
  function bell(at: number, f: number, loud: number, pan: number) {
    voice(at, 3.2, loud, f, { bright: 6000, pan });
    voice(at, 1.6, loud * 0.4, f * 2.76, { bright: 9000, pan });
    voice(at, 0.5, loud * 0.22, f * 5.4, { bright: 12000, pan });
  }
  /** Voices on "ah": a buzz through the resonances of a mouth. */
  function sing(at: number, long: number, f: number, loud: number, pan: number) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(loud, at + long * 0.35);
    g.gain.linearRampToValueAtTime(0, at + long * 1.3);
    const place = ctx.createStereoPanner();
    place.pan.value = pan;
    const sway = ctx.createOscillator();
    sway.frequency.value = 4.6 + pan;
    const depth = ctx.createGain();
    depth.gain.value = 9;
    sway.connect(depth);
    const mouths = [[680, 1], [1080, 0.55], [2600, 0.16]].map(([at2, much]) => {
      const m = ctx.createBiquadFilter();
      m.type = "bandpass";
      m.frequency.value = at2;
      m.Q.value = 6;
      const share = ctx.createGain();
      share.gain.value = much;
      m.connect(share).connect(g);
      return m;
    });
    for (const detune of small ? [0] : [-9, 8]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.detune.value = detune;
      depth.connect(o.detune);
      for (const m of mouths) o.connect(m);
      o.start(at);
      o.stop(at + long * 1.3);
    }
    sway.start(at);
    sway.stop(at + long * 1.3);
    g.connect(place).connect(bus);
  }
  function drum(at: number, loud: number, low: boolean, pan = 0) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(low ? 105 : 175, at);
    o.frequency.exponentialRampToValueAtTime(low ? 38 : 82, at + 0.16);
    g.gain.setValueAtTime(loud, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + (low ? 0.75 : 0.4));
    o.connect(g).connect(bus);
    o.start(at);
    o.stop(at + 0.8);
    tap(at, loud * 0.45, low ? 420 : 900, low ? 0.09 : 0.06, pan);
  }
  function tap(at: number, loud: number, f: number, long: number, pan: number) {
    const n = ctx.createBufferSource();
    n.buffer = hiss;
    const b = ctx.createBiquadFilter();
    b.type = "bandpass";
    b.frequency.value = f;
    b.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(loud, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    n.connect(b).connect(g).connect(p).connect(bus);
    n.start(at, (bar * 0.37 + f * 0.001) % 1.5, long + 0.02);
  }

  function compose(at: number, scene: Scene) {
    const beat = 60 / scene.pace;
    const long = beat * 4;
    const chord = scene.chords[bar % scene.chords.length];
    const pans = [-0.5, 0.45, 0];
    if (scene.pad)
      chord.forEach((s, i) => voice(at, long * 0.7, 0.036 * scene.pad!, pitch(s + 12), { type: "sawtooth", rise: long * 0.35, fall: long * 0.6, hold: true, bright: 340 + tension * 700, dull: 260, pan: pans[i], wide: 7 }));
    if (scene.bass) voice(at, long * 0.95, 0.11 * scene.bass, pitch(chord[0] + 12), { type: "triangle", rise: 0.04, bright: 520, dull: 160 });
    if (scene.choir) (small ? chord.slice(1) : chord).forEach((s, i) => sing(at, long, pitch(s + 24), 0.075 * scene.choir!, pans[i]));
    if (scene.strings) {
      const steps = scene.pace > 120 && !small ? 16 : 8;
      const run = [0, 0, 7, 0, 12, 0, 7, 3];
      for (let i = 0; i < steps; i++) {
        const strong = i % (steps / 4) === 0;
        const s = chord[0] + 24 + (i % 8 === 7 ? chord[2] - chord[0] - 12 : run[i % 8]);
        const f = pitch(s);
        voice(at + (i * long) / steps, (long / steps) * 0.95, (strong ? 0.085 : 0.052) * scene.strings, f, { type: "sawtooth", rise: 0.012, bright: 1900 + tension * 2600, dull: 600, pan: i % 2 ? 0.35 : -0.35, wide: 6 });
      }
    }
    if (scene.drums) {
      const hits = scene.pace > 120 ? [0, 3, 6, 8, 11, 12, 14] : [0, 3, 6, 8, 14];
      for (const h of hits) drum(at + (h * long) / 16, (h === 0 ? 0.42 : h === 8 ? 0.3 : 0.17) * scene.drums, h % 8 === 0, h % 4 ? 0.3 : -0.2);
      if (scene.pace > 120) for (let i = 2; i < 16; i += 4) tap(at + (i * long) / 16, 0.09, 7000, 0.05, 0.4);
      if (bar % 4 === 3) for (let i = 10; i < 16; i++) drum(at + (i * long) / 16, (0.06 + (i - 10) * 0.035) * scene.drums, false, (i - 13) * 0.15);
    }
    // The theme takes four bars and rests for as long.
    const part = bar % 8;
    if (part < 4 && (scene.brass || scene.bells))
      for (const [when, step, lasts] of THEME) {
        if (Math.floor(when / 4) !== part) continue;
        const t = at + (when % 4) * beat;
        // The theme bends to the chord under it.
        const fits = chord.map((s) => ((s % 12) + 12) % 12);
        const near = [0, -1, 1, -2, 2].find((d) => fits.includes((step + d) % 12)) ?? 0;
        const f = pitch(when % 4 === 0 ? step + near : step);
        if (scene.brass) {
          voice(t, lasts * beat * 0.85, 0.07 * scene.brass, f, { type: "sawtooth", rise: 0.07, fall: 0.25, hold: true, bright: 2400, dull: 1100, wide: 5 });
          voice(t, lasts * beat * 0.85, 0.05 * scene.brass, f / 2, { type: "sawtooth", rise: 0.07, fall: 0.25, hold: true, bright: 900, dull: 500, wide: 8 });
        } else bell(t, f * 2, 0.045 * scene.bells!, when % 2 ? 0.4 : -0.4);
      }
    else if (scene.bells) for (const [i, w] of [0.5, 2, 3.25].entries()) bell(at + w * beat, pitch(chord[(i + bar) % 3] + 36), 0.026 * scene.bells, [0.6, -0.6, 0.2][i]);
  }

  /** An electric piano: a soft hammer on a tine. It shivers a little from left to right. */
  function keys(at: number, long: number, f: number, loud: number, pan: number) {
    const [body, tine, push, tink, g, place] = [ctx.createOscillator(), ctx.createOscillator(), ctx.createGain(), ctx.createGain(), ctx.createGain(), ctx.createStereoPanner()];
    body.frequency.value = tine.frequency.value = f;
    push.gain.setValueAtTime(f * 1.5, at);
    push.gain.exponentialRampToValueAtTime(f * 0.12, at + 0.9);
    tine.connect(push).connect(body.frequency);
    const top = ctx.createOscillator();
    top.frequency.value = f * 7;
    tink.gain.setValueAtTime(0.09, at);
    tink.gain.exponentialRampToValueAtTime(0.0005, at + 0.25);
    top.connect(tink).connect(g);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(loud, at + 0.008);
    g.gain.exponentialRampToValueAtTime(loud * 0.25, at + long);
    g.gain.linearRampToValueAtTime(0, at + long + 0.3);
    for (let i = 0; i < 8; i++) place.pan.linearRampToValueAtTime(pan + (i % 2 ? 0.25 : -0.25), at + (i + 1) * 0.19);
    body.connect(g).connect(place).connect(bus);
    for (const o of [body, tine, top]) {
      o.start(at);
      o.stop(at + long + 0.35);
    }
  }
  /** A flute: nearly one pure tone, some breath, and a tremble that comes late. */
  function flute(at: number, long: number, f: number, loud: number) {
    const [o, over, g, more] = [ctx.createOscillator(), ctx.createOscillator(), ctx.createGain(), ctx.createGain()];
    const [sway, depth] = [ctx.createOscillator(), ctx.createGain()];
    o.type = "triangle";
    o.frequency.value = f;
    over.frequency.value = f * 2;
    more.gain.value = 0.16;
    sway.frequency.value = 5;
    depth.gain.setValueAtTime(0, at);
    depth.gain.linearRampToValueAtTime(f * 0.006, at + Math.min(long, 0.8));
    sway.connect(depth);
    depth.connect(o.frequency);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(loud, at + 0.09);
    g.gain.setValueAtTime(loud * 0.85, at + long * 0.8);
    g.gain.linearRampToValueAtTime(0, at + long + 0.08);
    o.connect(g);
    over.connect(more).connect(g);
    g.connect(bus);
    for (const w of [o, over, sway]) {
      w.start(at);
      w.stop(at + long + 0.12);
    }
    tap(at, loud * 0.35, Math.min(6000, f * 3), 0.12, 0);
  }
  /** One bar of the facility's tune. Off-beats come late, as people play them. */
  function relax(at: number) {
    const beat = 60 / LOUNGE.pace;
    const when = (b: number) => at + (Math.floor(b) + (b % 1 >= 0.5 ? (b % 1) + 0.08 : b % 1)) * beat;
    const n = bar % LOUNGE.bars.length;
    const [low, ...hand] = LOUNGE.chords[LOUNGE.bars[n]];
    const next = LOUNGE.chords[LOUNGE.bars[(n + 1) % LOUNGE.bars.length]][0];
    for (const [b, long, loud] of n % 2 ? [[0, 1.4, 1], [2.5, 1.3, 0.7]] : [[0, 1.8, 1], [1.5, 0.4, 0.45], [2, 1.7, 0.7]])
      hand.forEach((s, i) => keys(when(b) + i * 0.012, long * beat, pitch(s), 0.024 * loud, (i - 1.5) * 0.16));
    // A round bass that leans into the next bar
    for (const [b, s, long, loud] of [[0, low, 1.4, 1], [1.5, low + 7, 0.45, 0.6], [2, low, 1.3, 0.85], [3.5, next + (next > low ? -2 : 2), 0.45, 0.6]]) voice(when(b), long * beat, 0.1 * loud, pitch(s), { type: "triangle", rise: 0.02, bright: 480, dull: 180 });
    // Brushes
    for (let b = 0; b < 4; b += 0.5) tap(when(b), b % 2 === 1 ? 0.022 : b % 1 ? 0.006 : 0.011, b % 2 === 1 ? 3200 : 6500, b % 2 === 1 ? 0.2 : 0.07, 0.3);
    for (const b of [0, 2.5]) voice(when(b), 0.16, 0.05, 62, { bright: 200, dull: 80 });
    // Strings far behind, and in the bars without a flute a few bells
    if (!small) hand.slice(1, 4).forEach((s, i) => voice(at, beat * 3, 0.0065, pitch(s + 12), { type: "sawtooth", rise: beat, fall: beat * 1.6, hold: true, bright: 1500, pan: [-0.6, 0, 0.6][i], wide: 6 }));
    const part = LOUNGE.sung[Math.floor(n / 4)];
    if (part) {
      for (const [b, s, long] of LOUNGE[part]) if (Math.floor(b / 4) === n % 4) flute(when(b % 4), long * beat * 0.94, pitch(s), 0.034);
    } else for (const [i, b] of [1.5, 2.5, 3].entries()) if ((n + i) % 3) bell(when(b), pitch(hand[(n + i) % 4] + 12), 0.011, i % 2 ? 0.5 : -0.5);
  }

  return {
    /** Which place the story is at. It changes with the next bar; from silence it begins at once. */
    play(want: Mood, tight = 0) {
      tension = tight;
      wall.frequency.setTargetAtTime(want === "lounge" ? 380 * 40 ** Math.min(1, tight) : 18000, ctx.currentTime, 0.25);
      if (want === mood) return;
      mood = want;
      bar = 0;
      bus.gain.cancelScheduledValues(ctx.currentTime);
      bus.gain.setTargetAtTime(want === "still" ? 0 : 1, ctx.currentTime, want === "still" ? 0.12 : 0.5);
      if (want !== "still") next = Math.max(ctx.currentTime + 0.05, Math.min(next, ctx.currentTime + 0.9));
    },
    /** Writes the bars that begin before `until`. */
    write(until: number) {
      while (mood !== "still" && next < until) {
        if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
        if (mood === "lounge") {
          relax(next);
          next += 240 / LOUNGE.pace;
          bar++;
          continue;
        }
        const scene = SCENES[mood];
        compose(next, scene);
        next += 240 / scene.pace;
        bar++;
      }
    },
  };
}
