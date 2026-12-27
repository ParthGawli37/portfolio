// Films the 3D scene for the phone version, one frame at a time, and packs it as short silent videos.
// node tools/pocket/film.cjs <out> [scene ...]   (needs: npx vite --config tools/pocket/vite.config.mjs)
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const [, , out, ...wanted] = process.argv;
/** Wider than a phone, so that a finger can look to the sides. */
const [W, H] = [1296, 1152];
const FPS = 30;
/** The crash moves fast, and next to rooms drawn 60 times a second fewer pictures look like stuttering. */
const FAST = 60;
const LOOP = 4 * FPS;
const SEAM = 20;
const ROOMS = ["lobby", "atrium", "cafe", "about", "experience", "education", "skills", "certificates", "control", "linkedin", "contact"];
/** From where one comes into a room. */
const FROM = { lobby: "home", cafe: "atrium", linkedin: "control", contact: "control" };
const frames = (name) => path.join(out, "frames", name);

(async () => {
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on("pageerror", (e) => console.log("error", e.message));
  await page.addInitScript(() => {
    let queue = [];
    let t = 1000;
    performance.now = () => t;
    window.requestAnimationFrame = (f) => queue.push(f);
    window.cancelAnimationFrame = () => {};
    window.step = (n, ms = 1000 / 30) => {
      for (let i = 0; i < n; i++) {
        t += ms;
        const now = queue;
        queue = [];
        now.forEach((f) => f(t));
      }
    };
    window.shot = () => document.getElementById("view").toDataURL("image/jpeg", 0.95).split(",")[1];
    window.skip = (n, ms) => {
      window.film.dry = true;
      window.step(n, ms);
      window.film.dry = false;
    };
  });
  await page.goto("http://localhost:4177/tools/pocket/film.html", { waitUntil: "commit" });
  await page.waitForFunction(() => window.film?.ready, null, { timeout: 400000, polling: 300 });
  console.log("ready");

  /** Films until `count` frames are there or `until` says so. `before` runs in the page ahead of each frame. */
  const film = async (name, count, { ms = 1000 / FPS, before = "", until = "" } = {}) => {
    fs.rmSync(frames(name), { recursive: true, force: true });
    fs.mkdirSync(frames(name), { recursive: true });
    const each = new Function("i", "n", before);
    let i = 0;
    for (; i < count; i++) {
      const [jpeg, done] = await page.evaluate(`(() => { (${each.toString()})(${i}, ${count}); step(1, ${ms}); return [shot(), ${until || "false"}]; })()`);
      fs.writeFileSync(path.join(frames(name), `${String(i).padStart(4, "0")}.jpg`), Buffer.from(jpeg, "base64"));
      if (done) break;
    }
    console.log(name, i, "frames");
  };
  const pack = (name, from, crf = 29, fps = FPS) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", path.join(from, "%04d.jpg"), "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-c:v", "libx264", "-profile:v", "main", "-preset", "slow", "-crf", String(crf), "-g", "60", "-movflags", "+faststart", "-an", path.join(out, `${name}.mp4`)]);
  /** The end of a loop melts into its beginning. */
  const packLoop = (name, crf = 31) => {
    const dir = frames(name);
    execFileSync("python3", ["-c", `
import sys
from PIL import Image
d, n, k = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
for i in range(k):
    a, b = Image.open(f"{d}/{n + i:04d}.jpg"), Image.open(f"{d}/{i:04d}.jpg")
    Image.blend(a, b, (i + 0.5) / k).save(f"{d}/{i:04d}.jpg", quality=95)
import os
for i in range(k): os.remove(f"{d}/{n + i:04d}.jpg")
Image.open(f"{d}/0000.jpg").save(f"{d}/../../{sys.argv[4]}.webp", quality=74, method=6)
`, dir, String(LOOP), String(SEAM), name]);
    pack(name, dir, crf);
  };
  const loop = async (name, options) => {
    await film(name, LOOP + SEAM, options);
    packLoop(name);
  };

  /** Another size of picture for the scenes nobody looks around in. */
  const size = async (width, height, flat = false) => {
    await page.setViewportSize({ width, height });
    await page.evaluate((flat) => ((film.flat = flat), film.resize()), flat);
  };
  /** The countdown is one video, what follows it another. The seconds of its parts belong into SMASH_LINES in Pocket.tsx. */
  const cutCollision = (said) => {
    const at = (what) => Number(said.find((s) => s.endsWith(what)).split(" ")[0]);
    const cut = (name, from, to, still) => {
      const dir = frames(name);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      for (let i = from; i < to; i++) fs.copyFileSync(path.join(frames("all"), `${String(i).padStart(4, "0")}.jpg`), path.join(dir, `${String(i - from).padStart(4, "0")}.jpg`));
      pack(name, dir, 34, FAST);
      execFileSync("python3", ["-c", "import sys; from PIL import Image; Image.open(sys.argv[1]).save(sys.argv[2], quality=74, method=6)", path.join(dir, `${String(still).padStart(4, "0")}.jpg`), path.join(out, `${name}.webp`)]);
    };
    // The first moment is white from the cut.
    cut("collision", 28, at(" smash"), 240);
    cut("smash", at(" smash"), at("battle"), at("fusion 3") - at(" smash") + 120);
  };
  const scenes = {
    async home() {
      await page.evaluate(() => (film.world.setCalm(false), film.world.toDoor(), skip(90), film.set({ flash: 0 })));
      await loop("home");
      await page.evaluate(() => film.world.visitPlace("lobby"));
      await film("in", 260, { until: "!film.state().trip" });
      pack("in", frames("in"));
    },
    async projects() {
      await page.evaluate(() => (film.world.setCalm(true), film.world.visitPlace("control"), step(1), film.world.setCalm(false), (film.bare = true), skip(60), film.set({ flash: 0 }), film.world.enterMap()));
      await film("out", 260, { ms: (1000 / FPS) * 1.6, until: "!film.state().trip" });
      pack("out", frames("out"));
      await page.evaluate(() => skip(90));
      await loop("projects");
      const stars = await page.evaluate(() => film.entries().map((e) => { const p = e.home.clone().project(film.camera); return [e.world.id, +((p.x + 1) / 2).toFixed(4), +((1 - p.y) / 2).toFixed(4)]; }));
      fs.writeFileSync(path.join(out, "stars.json"), JSON.stringify(Object.fromEntries(stars.map(([id, x, y]) => [id, [x, y]]))));
    },
    async dive() {
      await page.evaluate(() => (film.world.setCalm(false), film.world.enterMap(), skip(150), film.world.visit(film.worlds[12].id), skip(58)));
      await page.evaluate(() => (film.pose = () => film.entries().forEach((e) => e.planet && (e.planet.group.visible = false))));
      await film("dive", 150, { until: "film.state().inside && !film.wormhole.busy()" });
      pack("dive", frames("dive"), 30);
      await page.evaluate(() => (film.pose = null));
    },
    /** The space around a project, three different places, without the project itself. */
    async space() {
      for (const [i, w] of [2, 9, 17].entries()) {
        await page.evaluate((w) => {
          film.world.setCalm(true);
          film.world.enterMap();
          step(1);
          film.world.visit(film.worlds[w].id);
          step(1);
          film.world.setCalm(false);
          skip(60);
          film.set({ flash: 0 });
          film.pose = () => film.entries().forEach((e) => (e.planet && (e.planet.group.visible = false), (e.star.mesh.visible = false)));
        }, w);
        await loop(`space-${i + 1}`);
        await page.evaluate(() => film.entries().forEach((e) => (e.star.mesh.visible = true)) ?? (film.pose = null));
      }
    },
    /** Every planet as two flat maps. */
    async planets() {
      const dir = path.join(out, "planets");
      fs.mkdirSync(dir, { recursive: true });
      const list = await page.evaluate(() => film.worlds.map((w) => ({ id: w.id, growth: w.growth, shine: !!w.climate.shine })));
      for (const [i, w] of list.entries()) {
        const maps = await page.evaluate((i) => {
          const made = [];
          const bake = film.baker.bake;
          film.baker.near = 1024;
          film.baker.bake = (...a) => (made.push(bake(...a)), made.at(-1));
          const planet = film.earth(film.entries()[i]);
          made.length = 0;
          planet.sharpen(true);
          film.baker.bake = bake;
          return made.map((target) => {
            const data = new Uint8Array(1024 * 512 * 4);
            film.renderer.readRenderTargetPixels(target, 0, 0, 1024, 512, data);
            let text = "";
            for (let k = 0; k < data.length; k += 0x8000) text += String.fromCharCode(...data.subarray(k, k + 0x8000));
            return btoa(text);
          });
        }, i);
        maps.forEach((m, k) => fs.writeFileSync(path.join(dir, `${k}.raw`), Buffer.from(m, "base64")));
        execFileSync("python3", [path.join(__dirname, "planet.py"), dir, w.id, String(w.growth), w.shine ? "1" : "0"]);
      }
      [0, 1].forEach((k) => fs.rmSync(path.join(dir, `${k}.raw`)));
      console.log(list.length, "planets");
    },
    async battle() {
      await size(1280, 640, true);
      await page.evaluate((h) => (film.world.setCalm(false), film.world.battle(), film.world.fight.bench(h * 0.3), skip(200)), 640);
      await loop("battle");
      await page.evaluate(() => film.world.fight.won());
      await film("won", 100);
      pack("won", frames("won"), 30);
      await size(W, H);
    },
    async collision() {
      await size(720, 1280);
      await page.evaluate(() => (film.world.setCalm(false), film.world.enterMap(), skip(60), film.world.incursion()));
      await film("all", 2800, { ms: 1000 / FAST, before: "film.now = i;", until: "film.said.at(-1)?.endsWith('battle')" });
      const said = await page.evaluate(() => film.said);
      console.log(JSON.stringify(said));
      cutCollision(said);
      await size(W, H);
    },
  };
  for (const id of ROOMS)
    scenes[id] = async () => {
      await page.evaluate(
        ([id, from]) => {
          film.pose = null;
          film.world.setCalm(true);
          film.world.visitPlace(from);
          step(1);
          film.world.visitPlace(id);
          step(1);
          film.world.setCalm(false);
          const [a, b] = [film.hall.get(from), film.hall.get(id)];
          // The last steps into the room, straight at what it shows.
          const way = film.hall.route(a.eye, b.eye);
          const back = b.eye.clone().sub(way.length > 1 ? way.at(-2) : a.eye).setY(0);
          const far = Math.min(2.6, back.length());
          const start = b.eye.clone().addScaledVector(back.normalize(), -far);
          film.k = 0;
          film.pose = (camera) => {
            const k = 1 - (1 - film.k) ** 3;
            camera.position.lerpVectors(start, b.eye, k);
            camera.up.set(0, 1, 0);
            camera.lookAt(b.look);
          };
          skip(45);
          film.set({ flash: 0 });
        },
        [id, FROM[id] ?? ROOMS.filter((r) => r !== "cafe")[ROOMS.filter((r) => r !== "cafe").indexOf(id) - 1]],
      );
      if (id !== "lobby") {
        await film(`to-${id}`, 48, { before: "film.k = (i + 1) / n;" });
        pack(`to-${id}`, frames(`to-${id}`));
      }
      await page.evaluate(() => (film.k = 1));
      await loop(id);
      await page.evaluate(() => (film.pose = null));
    };
  for (const name of wanted.length ? wanted : Object.keys(scenes)) await scenes[name]();
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
