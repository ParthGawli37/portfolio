import { fileURLToPath } from "node:url";

/** The scene as it is on the site, with a few handles for the camera crew. Nothing in src is changed by this. */
const CUTS = [
  // Always the tall layout but for the fight, however wide the picture is, so that a wide still has the same middle as the clip before it.
  ["tall = wide < high;", "tall = !film.flat;"],
  // Grain and dark corners cost a video dearly. The page adds its own corners.
  ["- 0.5) * 0.035;", "- 0.5) * 0.0;"],
  ["dot(from, from) * 0.85", "0.0"],
  ["function keepUp(t: number) {", "function keepUp(t: number) { if (t > 0) return;"],
  ["const SECONDS_TO_IMPACT = 50;", "const SECONDS_TO_IMPACT = 16;"],
  ["    composer.render(dt);", "    if (!film.dry) composer.render(dt);"],
  ["    camera.fov = (collision.group.visible", "    film.pose?.(camera, dt, time);\n    camera.fov = (collision.group.visible"],
  // On a phone the words lie over the picture, so nothing has to move up for them.
  ["beside && tall && walk?.id !== \"home\" ? 0.2 : 0", "0"],
  // The whole tree fits a narrow screen, and it stands still: the page puts the stars on it.
  ["(0.85 * camera.aspect * whole.reach)", "(0.85 * 0.5 * whole.reach)"],
  ["orbit.turn += dt * 0.022;", ";"],
  ["e.star.bright(sealed() ||", "e.star.bright(film.bare || sealed() ||"],
  ["r.mesh.visible = r.uniforms.open.value > 0.01;", "r.mesh.visible = false;"],
  ["  return {\n    warm,", "  Object.assign(film, { hall, baker, tree, orbit, whole, camera, renderer, entries: () => entries, earth, arena, collision, wormhole, resize, sky, scene, state: () => ({ phase, walk, trip, inside, falling, flash }), pin, set: (o: { flash?: number; lean?: boolean }) => { if (o.flash !== undefined) flash = o.flash; } });\n  return {\n    warm,"],
  ["export function createWorld(", "const film = ((window as unknown as { film: Record<string, any> }).film ??= {});\nexport function createWorld("],
];
const handles = {
  name: "handles",
  enforce: "pre",
  transform(code, id) {
    if (!id.endsWith("/multiverse/world.ts")) return;
    for (const [from, to] of CUTS) {
      if (!code.includes(from)) throw new Error(`world.ts no longer has: ${from}`);
      code = code.replace(from, () => to);
    }
    return code;
  },
};

const root = fileURLToPath(new URL("../..", import.meta.url));
export default { root, configFile: false, plugins: [handles], cacheDir: "/tmp/pocket-vite", server: { port: 4177, strictPort: true, hmr: false, watch: null } };
