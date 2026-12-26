const clips = import.meta.glob<string>("./voice/*.mp3", { eager: true, query: "?url", import: "default" });

/** Plays the recorded answers and tells how loud the voice is at this moment, so that a mouth can follow it. */
export function createSpeech() {
  let ctx: AudioContext | null = null;
  let ear: AnalyserNode | null = null;
  let now: AudioBufferSourceNode | null = null;
  let turn = 0;
  const heard = new Float32Array(512);
  const known = new Map<string, Promise<AudioBuffer>>();
  const load = (id: string) => {
    let clip = known.get(id);
    if (!clip) {
      const url = clips[`./voice/${id}.mp3`];
      clip = fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`No recording of ${id}`))))
        .then((data) => ctx!.decodeAudioData(data));
      clip.catch(() => known.delete(id));
      known.set(id, clip);
    }
    return clip;
  };
  const stop = () => {
    turn++;
    now?.stop();
    now = null;
  };
  return {
    /** Has to be called from a tap: browsers keep a page silent until then. */
    wake() {
      ctx ??= new AudioContext();
      if (!ear) {
        ear = ctx.createAnalyser();
        ear.fftSize = 512;
        ear.connect(ctx.destination);
      }
      void ctx.resume();
    },
    /** Settles when the words are over: true if they were heard to the end. */
    async say(id: string) {
      stop();
      const mine = turn;
      if (!ctx || !ear) return false;
      const clip = await load(id);
      if (mine !== turn) return false;
      const source = ctx.createBufferSource();
      source.buffer = clip;
      source.connect(ear);
      now = source;
      return new Promise<boolean>((done) => {
        source.onended = () => {
          if (now === source) now = null;
          done(mine === turn);
        };
        source.start();
      });
    },
    level() {
      if (!now || !ear) return 0;
      ear.getFloatTimeDomainData(heard);
      return Math.min(1, Math.sqrt(heard.reduce((sum, x) => sum + x * x, 0) / heard.length) * 5);
    },
    stop,
    close() {
      stop();
      void ctx?.close();
      ctx = null;
    },
  };
}
export type Speech = ReturnType<typeof createSpeech>;
