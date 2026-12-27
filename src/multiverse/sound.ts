import { createScore, type Mood } from "./score";

/** Everything you hear is made here, from oscillators and noise. */
const SECONDS_OF_NOISE = 4;
/** How loud the music is next to everything else. */
const MUSIC = 1.7;

function hiss(ctx: BaseAudioContext, dark: boolean) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * SECONDS_OF_NOISE, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let v = 0;
  for (let i = 0; i < data.length; i++) {
    const w = Math.random() * 2 - 1;
    v = (v + 0.03 * w) / 1.03;
    data[i] = dark ? v * 4 : w;
  }
  return buffer;
}
/** The echo of a very large room: noise that dies away, dull towards the end, other on the left than on the right. */
function hollow(ctx: BaseAudioContext, seconds: number) {
  const buffer = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
  for (const side of [0, 1]) {
    const data = buffer.getChannelData(side);
    let v = 0;
    for (let i = 0; i < data.length; i++) {
      const k = i / data.length;
      v += (Math.random() * 2 - 1 - v) * (0.75 - 0.68 * Math.sqrt(k));
      data[i] = v * (1 - k) ** 2 * Math.exp(-3.2 * k) * Math.min(1, i / 500);
    }
  }
  return buffer;
}

/** All the sounds on one audio context, so that a test can also draw them into a file. */
export function createStage(ctx: BaseAudioContext, small: boolean) {
  const out = ctx.createGain();
  out.gain.value = 0;
  // Loud blows are held back softly, never cut off.
  const squash = ctx.createDynamicsCompressor();
  squash.threshold.value = -16;
  squash.ratio.value = 5;
  squash.attack.value = 0.004;
  squash.release.value = 0.22;
  const limit = ctx.createWaveShaper();
  limit.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 1.25) * 0.93);
  out.connect(squash).connect(limit).connect(ctx.destination);
  const room = ctx.createConvolver();
  room.buffer = hollow(ctx, small ? 2 : 3.6);
  const wet = ctx.createGain();
  wet.gain.value = 0.9;
  room.connect(wet).connect(out);
  const effects = ctx.createGain();
  effects.connect(out);
  const music = ctx.createGain();
  music.gain.value = MUSIC;
  music.connect(out);
  // The music's share of the echo is turned down together with it.
  const musicRoom = ctx.createGain();
  musicRoom.gain.value = MUSIC * 0.75;
  musicRoom.connect(room);
  const [white, brown] = [hiss(ctx, false), hiss(ctx, true)];
  const score = createScore(ctx, music, musicRoom, white, small);

  // Wind, wider and higher the closer the worlds are
  const wind = ctx.createBiquadFilter();
  wind.type = "bandpass";
  wind.frequency.value = 180;
  const windGain = ctx.createGain();
  windGain.gain.value = 0.06;
  [-0.7, 0.7].forEach((side, i) => {
    const noise = ctx.createBufferSource();
    noise.buffer = brown;
    noise.loop = true;
    const pan = ctx.createStereoPanner();
    pan.pan.value = side;
    noise.connect(pan).connect(wind);
    noise.start(0, i * 1.7);
  });
  wind.connect(windGain).connect(effects);

  interface Way {
    wait?: number;
    rise?: number;
    pan?: number;
    /** How much goes to the echo. */
    echo?: number;
  }
  function send(node: AudioNode, { pan = 0, echo = 0.25 }: Way) {
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    node.connect(p).connect(effects);
    if (echo) {
      const e = ctx.createGain();
      e.gain.value = echo;
      p.connect(e).connect(room);
    }
  }
  const shape = (at: number, seconds: number, loud: number, rise: number) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, loud), at + rise);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, loud * 0.02), at + seconds * 0.92);
    g.gain.linearRampToValueAtTime(0, at + seconds);
    return g;
  };
  function tone(from: number, to: number, seconds: number, loud: number, type: OscillatorType = "sine", bright = 900, way: Way = {}) {
    const t = ctx.currentTime + (way.wait ?? 0);
    const o = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + seconds);
    f.frequency.setValueAtTime(bright, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(90, bright * 0.15), t + seconds);
    const g = shape(t, seconds, loud, way.rise ?? 0.012);
    o.connect(f).connect(g);
    send(g, way);
    o.start(t);
    o.stop(t + seconds + 0.02);
  }
  function rush(from: number, to: number, seconds: number, loud: number, type: BiquadFilterType, way: Way & { dark?: boolean; q?: number } = {}) {
    const t = ctx.currentTime + (way.wait ?? 0);
    const n = ctx.createBufferSource();
    n.buffer = way.dark ? brown : white;
    n.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = way.q ?? 0.7;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + seconds);
    const g = shape(t, seconds, loud, way.rise ?? 0.004);
    n.connect(f).connect(g);
    send(g, way);
    n.start(t, Math.random() * (SECONDS_OF_NOISE - 1));
    n.stop(t + seconds + 0.02);
  }
  /** Pieces that land one after another, many at first. */
  function debris(count: number, over: number, loud: number, high: number, wait = 0) {
    for (let i = 0; i < count * (small ? 0.5 : 1); i++) {
      const f = high * (0.25 + Math.random() * 1.3);
      rush(f, f * 0.6, 0.05 + Math.random() * 0.16, loud * (0.3 + Math.random() * 0.7), "bandpass", { wait: wait + over * Math.random() ** 1.6, pan: Math.random() * 1.8 - 0.9, q: 2.5, echo: 0.35 });
    }
  }
  const chime = (step: number, seconds: number, loud: number, way: Way = {}) => {
    const f = 164.8 * 2 ** (step / 12);
    tone(f, f, seconds, loud, "sine", 6000, { echo: 0.7, ...way });
    tone(f * 2.76, f * 2.76, seconds * 0.5, loud * 0.35, "sine", 9000, { echo: 0.7, ...way });
  };

  return {
    out,
    score,
    /** A heavy door, or a title: low brass, a blow, and a big room after it. */
    slam() {
      for (const f of [41.2, 41.6, 61.7, 82.9]) tone(f, f * 0.98, 3, 0.12, "sawtooth", 1500, { rise: 0.03, echo: 0.4 });
      tone(95, 28, 1.3, 0.6);
      rush(900, 70, 0.9, 0.35, "lowpass", { echo: 0.6 });
    },
    /** A shoe on stone, left or right. */
    step(left: boolean) {
      const pan = left ? -0.18 : 0.18;
      tone(left ? 118 : 108, 52, 0.11, 0.28, "sine", 900, { pan, echo: 0.3 });
      rush(left ? 2300 : 2000, 700, 0.045, 0.12, "bandpass", { pan, echo: 0.5 });
      rush(900, 500, 0.09, 0.08, "bandpass", { wait: 0.05, pan, echo: 0.4 });
    },
    travel() {
      rush(180, 2600, 1.2, 0.26, "bandpass", { rise: 1, pan: -0.4, echo: 0.5, q: 1.2 });
      rush(2600, 140, 1.7, 0.3, "bandpass", { wait: 1.05, rise: 0.12, pan: 0.4, echo: 0.6, q: 1.2 });
      tone(48, 96, 1.2, 0.2, "sine", 900, { rise: 0.9 });
      tone(110, 34, 1.6, 0.3, "sine", 900, { wait: 1.1 });
    },
    /** Down a wormhole: a deep hum that winds up while the walls rush past. */
    vortex() {
      tone(40, 92, 2.1, 0.24, "sine", 700, { rise: 1.4 });
      tone(61, 138, 2.1, 0.08, "sawtooth", 500, { rise: 1.5, echo: 0.6 });
      rush(240, 1900, 2.2, 0.2, "bandpass", { rise: 1.5, pan: 0.4, echo: 0.6, q: 1.6 });
      rush(900, 300, 2.4, 0.1, "bandpass", { rise: 0.6, pan: -0.5, echo: 0.6, q: 2.4 });
    },
    /** The ray: it gathers for as long as it needs, then goes off. */
    shot(seconds: number) {
      const wait = Math.max(0, seconds - 0.4);
      if (wait > 0.3) {
        tone(70, 420, wait, 0.09, "sawtooth", 1900, { rise: wait * 0.9, echo: 0.3 });
        rush(500, 6000, wait, 0.07, "bandpass", { rise: wait * 0.9, q: 3 });
      }
      tone(1250, 95, 0.4, 0.15, "sawtooth", 6500, { wait, echo: 0.4 });
      tone(1870, 140, 0.28, 0.07, "square", 7000, { wait, pan: 0.3, echo: 0.4 });
      tone(150, 44, 0.45, 0.4, "sine", 900, { wait });
      rush(7000, 900, 0.3, 0.16, "bandpass", { wait, echo: 0.5 });
    },
    arrive() {
      chime(7, 2.6, 0.06);
      chime(12, 3, 0.045, { wait: 0.12, pan: 0.3 });
      rush(300, 1400, 1.2, 0.08, "bandpass", { rise: 0.8, echo: 0.8 });
    },
    born: () => [0, 7, 12, 19, 24].forEach((s, i) => chime(s, 2.6, 0.07, { wait: i * 0.1, pan: i * 0.3 - 0.6 })),
    /** Something closes for good. */
    seal(count: number) {
      chime(3 * count, 2.2, 0.12);
      chime(3 * count + 7, 1.8, 0.06, { wait: 0.07, pan: 0.4 });
      rush(3800, 180, 0.6, 0.2, "bandpass", { rise: 0.2, echo: 0.6 });
      tone(120, 38, 0.8, 0.4);
    },
    beat() {
      tone(66, 36, 0.24, 0.42);
      tone(58, 32, 0.3, 0.3, "sine", 900, { wait: 0.26 });
    },
    end() {
      tone(120, 18, 4.5, 0.8, "sine", 900, { echo: 0.3 });
      rush(6000, 70, 4, 0.5, "lowpass", { echo: 0.7 });
      debris(26, 3, 0.16, 1800, 0.1);
      [0, 7, 12, 16, 19].forEach((s, i) => chime(s, 4, 0.06, { wait: 1.4 + i * 0.12, pan: i * 0.3 - 0.6 }));
    },
    /** A blow: a crack, a deep push, and what falls after it. */
    smash(power: number) {
      tone(115, 26, 0.7 + 1.2 * power, 0.75 * power, "sine", 900, { echo: 0.15 });
      rush(5200, 500, 0.09, 0.4 * power, "highpass", { echo: 0.6 });
      rush(2400, 70, 0.6 + 0.8 * power, 0.7 * power, "lowpass", { echo: 0.45 });
      if (power > 0.3) debris(14 * power, 1.3, 0.2 * power, 2200, 0.08);
    },
    /** Towers that break: stone, then glass, then the long fall. */
    crumble(power: number) {
      const pan = Math.random() * 1.2 - 0.6;
      tone(82, 27, 1.7, 0.6 * power, "sine", 900, { pan: pan * 0.3 });
      for (let i = 0; i < 4; i++) rush(1900 - i * 260, 160, 0.3, 0.42 * power, "bandpass", { wait: i * 0.075 + Math.random() * 0.03, pan, echo: 0.5 });
      rush(700, 80, 2.2, 0.55 * power, "lowpass", { rise: 0.12, pan: -pan, echo: 0.4 });
      debris(18, 1.7, 0.2 * power, 1300, 0.1);
      debris(14, 1.1, 0.06 * power, 7500, 0.16);
      // Steel that bends
      tone(140 + Math.random() * 60, 74, 1.5, 0.05 * power, "sawtooth", 1300, { rise: 0.3, pan, echo: 0.7 });
    },
    /** Two earths. One crack, everything stops for `freeze` seconds, then all of it at once. */
    worlds(freeze: number) {
      const t = ctx.currentTime;
      for (const g of [music.gain, musicRoom.gain, windGain.gain]) {
        g.cancelScheduledValues(t);
        g.setTargetAtTime(0, t, 0.03);
      }
      rush(3000, 300, 0.12, 0.8, "highpass", { echo: 0 });
      tone(2100, 1900, freeze, 0.02, "sine", 4000, { echo: 0 });
      const wait = freeze;
      tone(96, 19, 5, 1, "sine", 900, { wait, echo: 0.1 });
      tone(62, 24, 3.6, 0.6, "triangle", 500, { wait, pan: 0.2, echo: 0.2 });
      rush(9000, 60, 3.4, 1, "lowpass", { wait, echo: 0.6 });
      rush(500, 45, 6.2, 1, "lowpass", { wait: wait + 0.15, rise: 0.5, dark: true, pan: -0.3, echo: 0.5 });
      rush(360, 40, 6.2, 1, "lowpass", { wait: wait + 0.4, rise: 0.9, dark: true, pan: 0.3, echo: 0.5 });
      debris(34, 4.6, 0.24, 1100, wait + 0.25);
      // The crust tears.
      for (const [i, w] of [0.7, 1.3, 2.1, 3].entries()) {
        rush(1500 - i * 230, 110, 0.8, 0.5, "bandpass", { wait: wait + w, rise: 0.03, pan: i % 2 ? 0.5 : -0.5, echo: 0.6 });
        tone(74 - i * 6, 24, 1.2, 0.4, "sine", 900, { wait: wait + w });
      }
      music.gain.setTargetAtTime(MUSIC, t + freeze + 3.4, 0.8);
      musicRoom.gain.setTargetAtTime(MUSIC * 0.75, t + freeze + 3.4, 0.8);
    },
    dread(value: number) {
      const t = ctx.currentTime;
      windGain.gain.setTargetAtTime(0.06 + value * 0.42, t, 0.4);
      wind.frequency.setTargetAtTime(180 + value * 420, t, 0.4);
    },
  };
}

type Stage = ReturnType<typeof createStage>;
/** What can be heard once, as opposed to what is set up. */
type Heard = Exclude<keyof Stage, "out" | "score">;

export function createSound(small: boolean) {
  let on = false;
  let ctx: AudioContext | null = null;
  let stage: Stage | null = null;
  let writing = 0;
  let mood: Mood = "still";
  let tight = 0;
  let dreaded = -1;
  /** Somebody is talking, so everything else steps back. */
  let behind = 0;
  /** Bars are written a little ahead, so that a slow picture never makes the music stumble. */
  function write() {
    if (ctx?.state === "running") stage?.score.write(ctx.currentTime + 0.7);
  }
  function hush() {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend();
    else if (on) void ctx.resume();
  }
  const once =
    <K extends Heard>(name: K) =>
    (...given: Parameters<Stage[K]>) => {
      if (on && stage) (stage[name] as (...a: Parameters<Stage[K]>) => void)(...given);
    };
  return {
    setOn(value: boolean) {
      on = value;
      if (on && !ctx) {
        ctx = new AudioContext({ latencyHint: small ? "balanced" : "interactive" });
        stage = createStage(ctx, small);
        stage.score.play(mood, tight);
        document.addEventListener("visibilitychange", hush);
      }
      if (!ctx || !stage) return;
      if (on) {
        void ctx.resume();
        clearInterval(writing);
        writing = window.setInterval(write, 150);
      }
      stage.out.gain.setTargetAtTime(on ? (behind || 0.85) : 0, ctx.currentTime, 0.05);
      if (!on) {
        clearInterval(writing);
        const quiet = ctx;
        // Nothing is worked out for someone who does not listen.
        window.setTimeout(() => !on && quiet.state === "running" && void quiet.suspend(), 400);
      }
    },
    stepBack(value: boolean, soft = false) {
      behind = value ? (soft ? 0.4 : 0.22) : 0;
      if (on && ctx) stage?.out.gain.setTargetAtTime(behind || 0.85, ctx.currentTime, 0.25);
    },
    /** The music of the place the visitor is in. */
    play(want: Mood, tension = 0) {
      if (want === mood && Math.abs(tension - tight) < 0.05) return;
      mood = want;
      tight = tension;
      stage?.score.play(want, tension);
    },
    slam: once("slam"),
    step: once("step"),
    travel: once("travel"),
    vortex: once("vortex"),
    shot: once("shot"),
    arrive: once("arrive"),
    born: once("born"),
    seal: once("seal"),
    beat: once("beat"),
    end: once("end"),
    smash: once("smash"),
    crumble: once("crumble"),
    worlds: once("worlds"),
    dread(value: number) {
      // This is told every picture; the sound needs it only when something changed.
      if (!stage || Math.abs(value - dreaded) < 0.02) return;
      dreaded = value;
      stage.dread(value);
    },
    stop() {
      clearInterval(writing);
      document.removeEventListener("visibilitychange", hush);
      if (ctx && ctx.state !== "closed") void ctx.close();
    },
  };
}
