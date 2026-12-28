import * as THREE from "three";
import { createArena } from "../multiverse/arena";
import { createArms } from "../multiverse/arms";
import { createDust } from "../multiverse/dust";
import type { ActId } from "../multiverse/fight";
import { CONTROL, createHall, type Counts, type Stop } from "../multiverse/hall";
import type { Reading } from "../multiverse/monitors";
import { createBaker } from "../multiverse/planets";
import type { Papers } from "../multiverse/props";
import { createSky } from "../multiverse/sky";
import type { createSound } from "../multiverse/sound";
import { createStar, type Star } from "../multiverse/star";
import { GROUND, createTree, crownOf } from "../multiverse/tree";
import { createNorns, wayRound } from "../multiverse/norns";
import { JOBS, NORNS, type Awake, type Who } from "../multiverse/norns-who";
import { isKeeper, type Universe } from "../multiverse/universes";
import type { World } from "../multiverse/world";
import { createWormhole } from "../multiverse/wormhole";

const { clamp, lerp } = THREE.MathUtils;
const smooth = (k: number) => k * k * (3 - 2 * k);
const ease = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));
/** Meters a second on foot, and the longest that a walk to the next room may take. */
const PACE = 5;
const LONGEST = 4.6;
/** How far one is taken along a way that would take longer. */
const LAST_STRETCH = 26;

/**
 * There is no pass over the finished picture here, so every shader brings its own light
 * into the range of a screen. The materials of three.js do that by themselves.
 */
function onScreen(root: THREE.Object3D, strength = 1) {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    for (const one of Array.isArray(m) ? m : [m]) {
      if (!(one instanceof THREE.ShaderMaterial) || one.fragmentShader.includes("tonemapping_fragment")) continue;
      const end = one.fragmentShader.lastIndexOf("}");
      one.fragmentShader = `${one.fragmentShader.slice(0, end)}
        gl_FragColor.rgb *= ${strength.toFixed(2)};
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`;
      one.needsUpdate = true;
    }
  });
}

export interface WalkOptions {
  canvas: HTMLCanvasElement;
  /** The names of the stars, and of the way out of the window, are put in here. */
  signs: HTMLElement;
  sound: () => ReturnType<typeof createSound> | null;
  /** Someone walked to another place on their own feet. */
  onRoom: (id: string) => void;
  /** A desk or a doorway was tapped. */
  onDesk: (id: string) => void;
  onStar: (id: string) => void;
  /** One of the three under the tree was tapped. */
  onNorn: (who: Who) => void;
  /** The way that was asked for is over. */
  onArrive: () => void;
  /** Seconds of the fight that have passed. */
  onFight: (seconds: number) => void;
  onFail: () => void;
}
export interface WalkData {
  worlds: Universe[];
  displays: string[];
  counts: Counts;
  readings: Reading[];
  papers: Papers;
}

type Mode = "rooms" | "tree" | "space" | "battle";
interface Hung {
  world: Universe;
  star: Star;
  home: THREE.Vector3;
  growth: number;
  branch: { value: number };
}
interface Trip {
  from: THREE.Vector3;
  look: THREE.Vector3;
  k: number;
  seconds: number;
  path?: THREE.CatmullRomCurve3;
  /** On foot: the eyes are on the way ahead. */
  walk?: boolean;
  into?: Hung;
}

/**
 * The multiverse for phones. The same places as in the big scene, but drawn straight to the
 * screen: no mirrors, no shadows, no glow worked out afterwards, and surfaces that cost a fraction.
 */
export function createWalk(options: WalkOptions) {
  const { canvas } = options;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  let sharp = Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(sharp);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 2000);
  const baker = createBaker(renderer, true);
  const sky = createSky(baker, true);
  sky.uniforms.ground.value = 0;
  sky.uniforms.dark.value = 1;
  const wormhole = createWormhole();
  const hall = createHall(renderer, true, true);
  const tree = createTree(true);
  const dust = createDust(GROUND, true);
  const outside = new THREE.Group();
  const norns = createNorns(true);
  let keeper = false;
  /** The one of them the visitor is with. */
  let beside: Who | null = null;
  outside.add(tree.group, dust.group, norns.group);
  scene.add(sky.group, outside, hall.group, wormhole.mesh);

  let hung: Hung[] = [];
  const whole = { reach: 82, middle: -4, wide: 60 };
  /** Made when the first fight begins. */
  let ring: { arena: ReturnType<typeof createArena>; arms: ReturnType<typeof createArms> } | null = null;

  let mode: Mode = "rooms";
  let calm = false;
  /** The place someone is at or on the way to, and the star they are in. */
  let stop: Stop | null = null;
  let inside: Hung | null = null;
  let trip: Trip | null = null;
  /** Out through the window: the control room is still round the visitor. */
  let leaving = false;
  /** Someone else tells when the visitor has arrived. */
  let due = false;
  /** Words cover the picture, so it may move more slowly. */
  let covered = false;
  const roam = { at: new THREE.Vector3(), yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, goal: [] as THREE.Vector3[], stuck: 0, level: 0, page: "" };
  const stick = { x: 0, y: 0 };
  const orbit = { yaw: 0.2, turn: 0.2, pitch: 0.16, tilt: 0.16, dist: 82, spin: 0 };
  let walking = 0;
  let stride = 0;
  const centre = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const spot = new THREE.Vector3();
  const onward = new THREE.Vector3();
  const ahead = new THREE.Vector3(0, 0, -1);
  const turned = new THREE.Vector3();
  const towards = new THREE.Vector3();
  // The fight. A quick shake of the whole picture looks like stuttering on a phone, so only a hit shakes it, and gently.
  const stance = { guarded: false, marked: false, lost: false, step: 0, side: 1 };
  const move = { shake: 0, push: 0, jolt: 0, down: 0, bench: 0 };

  let wide = 1;
  let high = 1;
  const resize = () => {
    wide = canvas.clientWidth || 1;
    high = canvas.clientHeight || 1;
    renderer.setPixelRatio(mode === "battle" ? Math.min(sharp, 1.25) : sharp);
    renderer.setSize(wide, high, false);
    camera.aspect = wide / high;
    sky.starUniforms.scale.value = sharp * 1.3;
    for (const o of [tree, dust, norns]) o.setHeight(high * sharp);
  };
  const watch = new ResizeObserver(resize);

  function setData(data: WalkData) {
    for (const h of hung) {
      outside.remove(h.star.mesh);
      h.star.dispose();
    }
    // One project has no star: the three Norns stand for it.
    keeper = data.worlds.some(isKeeper);
    norns.show(keeper);
    const worlds = data.worlds.filter((w) => !isKeeper(w));
    const crown = crownOf(worlds.length);
    hung = worlds.map((world, i) => {
      const star = createStar(new THREE.Color(world.colors[3]).lerp(new THREE.Color(0xffffff), 0.15), world.seed);
      star.mesh.position.copy(crown.homes[i]);
      outside.add(star.mesh);
      return { world, star, home: crown.homes[i].clone(), growth: world.growth, branch: { value: 1 } };
    });
    const top = crown.top + 12;
    whole.reach = Math.max(70, (top - GROUND + 8) * 1.42);
    whole.middle = (top + GROUND - 15) / 2;
    whole.wide = crown.wide * 1.6 + 6;
    tree.build(hung);
    hung.forEach((h, i) => tree.fill(i, h.growth));
    const target = new THREE.Vector3(0, whole.middle - 1, 0);
    hall.setReadings(data.readings, data.papers, worlds.map((w) => w.colors[3]));
    hall.build(new THREE.Vector3(0, target.y - 2.7 - hall.size.up, 235 + hall.size.long), data.displays, data.counts, target, true);
    if (stop) stop = hall.get(stop.id);
    if (inside) inside = hung.find((h) => h.world.id === inside?.world.id) ?? null;
    ring?.arena.setWorlds(worlds);
    // Clouds of light add up on the screen itself here, so each has to be fainter.
    onScreen(sky.group, 0.6);
    onScreen(wormhole.mesh, 0.5);
    onScreen(scene);
    resize();
  }

  // Going somewhere
  /** Out of the dark, at another place. */
  const cut = () => void (!calm && canvas.animate({ opacity: [0, 1] }, { duration: 550, easing: "ease-out" }));
  const walkable = () => mode === "rooms" && !!stop && stop.id !== "home" && !trip;
  function face(way: THREE.Vector3) {
    roam.yaw = roam.toYaw = Math.atan2(way.x, -way.z);
    roam.pitch = roam.toPitch = Math.atan2(way.y, Math.hypot(way.x, way.z));
  }
  function settle(to: Stop) {
    roam.at.copy(to.eye);
    face(spot.subVectors(to.look, to.eye));
    const at = hall.stand(roam.at);
    Object.assign(roam, { goal: [], stuck: 0, page: to.id, level: at.level });
  }
  function begin(next: Mode) {
    const other = (mode === "battle") !== (next === "battle");
    mode = next;
    if (other) resize();
    due = true;
    trip = null;
    beside = null;
    leaving = false;
    stick.x = stick.y = 0;
    if (next !== "space") {
      inside = null;
      wormhole.stop();
    }
  }
  /** Only the last stretch of a long way is walked. */
  function footpath(to: Stop) {
    const all = new THREE.CatmullRomCurve3(hall.route(mode === "rooms" ? camera.position : to.eye, to.eye), false, "centripetal");
    const long = all.getLength();
    if (long / 8 <= LONGEST) return all;
    cut();
    const from = 1 - LAST_STRETCH / long;
    const path = new THREE.CatmullRomCurve3(Array.from({ length: 14 }, (_, i) => all.getPointAt(lerp(from, 1, i / 13))), false, "centripetal");
    camera.position.copy(path.points[0]);
    centre.copy(path.points[1]);
    return path;
  }
  function visit(id: string) {
    const to = hall.get(id);
    if (!to) return options.onArrive();
    const before = mode === "rooms" ? stop : null;
    const fly = mode === "tree" && !trip && to.id === "control";
    begin("rooms");
    if (before?.id === "home" && to.id !== "home") options.sound()?.smash(0.35);
    stop = to;
    if (to.id !== "home") settle(to);
    if (calm || to.id === "home" || !(before || fly)) {
      cut();
      camera.position.copy(to.eye);
      centre.copy(to.look);
      return;
    }
    if (fly) {
      orbit.turn = Math.atan2(Math.sin(orbit.turn), Math.cos(orbit.turn));
      if (Math.cos(orbit.yaw) < 0.3) {
        camera.position.set(6, whole.middle + 6, 60);
        cut();
      }
      trip = { from: camera.position.clone(), look: centre.clone(), k: 0, seconds: 3 };
      return;
    }
    const path = footpath(to);
    trip = { from: camera.position.clone(), look: centre.clone(), k: 0, seconds: clamp(path.getLength() / 8, 1.6, LONGEST), path, walk: true };
  }
  function overview() {
    const from = mode === "rooms" ? stop : null;
    const star = inside;
    const indoors = !!from && CONTROL.includes(from.id) && !calm;
    begin("tree");
    stop = null;
    leaving = indoors;
    Object.assign(orbit, { tilt: 0.16, pitch: 0.16, dist: whole.reach, spin: 0 });
    if (star) orbit.yaw = orbit.turn = Math.atan2(star.home.x, star.home.z);
    else orbit.yaw = orbit.turn = 0.15;
    if (!indoors) return cut();
    // Up to the window, out through it, low over the dust to the roots, and up until all of it is in sight.
    orbit.yaw = orbit.turn = -0.3;
    const [x, y, z] = camera.position;
    const at = (yaw: number, out: number, up: number) => new THREE.Vector3(Math.sin(yaw) * out, up, Math.cos(yaw) * out);
    const path = new THREE.CatmullRomCurve3([camera.position.clone(), new THREE.Vector3(x * 0.3, y, z - 6), new THREE.Vector3(0, y - 1, z - 24), at(0.5, 88, GROUND + 13), at(0.42, 50, GROUND + 7), at(-0.25, 55, GROUND + 22), new THREE.Vector3()], false, "centripetal");
    trip = { from: camera.position.clone(), look: centre.clone(), k: 0, seconds: 6.5, path };
  }
  /** Down to one of the Norns: round the tree, and to a place in front of her. */
  function meet(who: Who) {
    const near = mode === "tree" && !leaving;
    begin("tree");
    stop = null;
    beside = who;
    const awake = norns.awake(who);
    const place = norns.name(who, spot).clone();
    const way = Math.atan2(place.x, place.z) + 0.25;
    const far = awake ? 24 : 18;
    Object.assign(orbit, { yaw: way, turn: way, pitch: awake ? 0.1 : 0.22, tilt: awake ? 0.1 : 0.22, dist: far, spin: 0 });
    if (!near) {
      cut();
      camera.position.set(Math.sin(way + 0.9) * 90, whole.middle, Math.cos(way + 0.9) * 90);
      centre.set(0, whole.middle, 0);
    }
    if (calm) return;
    const end = new THREE.Vector3(Math.sin(way), 0, Math.cos(way)).multiplyScalar(far).add(place).setY(place.y - 2);
    trip = { from: camera.position.clone(), look: centre.clone(), k: 0, seconds: 3.2, path: wayRound(camera.position, end) };
  }
  function planet(id: string) {
    const to = hung.find((h) => h.world.id === id);
    if (!to) return options.onArrive();
    const near = mode === "tree" && !trip;
    begin("space");
    stop = null;
    inside = null;
    wormhole.paint(to.world.colors, to.world.seed);
    if (calm) {
      wormhole.stop();
      inside = to;
      return;
    }
    if (near) trip = { from: camera.position.clone(), look: centre.clone(), k: 0, seconds: 2.4, into: to };
    else {
      inside = to;
      wormhole.through();
    }
    options.sound()?.vortex();
  }
  /**
   * Builds the battle and draws every part of it once, very small. Otherwise the picture
   * would stop each time something is seen for the first time: the ray, the shield, his throw.
   */
  function prepare() {
    if (ring) return ring;
    const arena = createArena(true, true);
    const arms = createArms(true);
    arena.setWorlds(hung.map((h) => h.world));
    arena.group.add(arms.group);
    scene.add(arena.group);
    onScreen(arena.group);
    ring = { arena, arms };
    const were = new Map<THREE.Object3D, boolean>();
    for (const o of scene.children) if (o !== arena.group) were.set(o, o.visible);
    were.forEach((_, o) => (o.visible = false));
    arena.group.traverse((o) => (were.set(o, o.visible), (o.visible = true)));
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, 1, 1);
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
    were.forEach((visible, o) => (o.visible = visible));
    arena.group.visible = false;
    return ring;
  }
  function battle() {
    const { arena } = prepare();
    begin("battle");
    stop = null;
    arena.begin(calm);
    Object.assign(stance, { guarded: false, marked: false, lost: false, step: 0 });
    Object.assign(move, { shake: 0, push: 0, jolt: 0, down: 0 });
    cut();
  }

  // Moving about
  function place(at: ReturnType<typeof hall.stand>) {
    roam.level = at.level;
    const close = hall.all().filter((s) => s.room === at.room && s.eye.distanceTo(roam.at) < 3.4);
    const now = close.find((s) => s.id === roam.page) ?? close[0] ?? hall.get(at.page);
    if (!now || roam.page === now.id) return;
    stop = now;
    roam.page = now.id;
    options.onRoom(now.id);
  }
  function wander(dt: number) {
    roam.yaw = ease(roam.yaw, roam.toYaw, 14, dt);
    roam.pitch = ease(roam.pitch, roam.toPitch, 14, dt);
    let pace = 0;
    onward.set(0, 0, 0);
    if (stick.x || stick.y) {
      roam.goal = [];
      onward.set(Math.sin(roam.yaw) * stick.y + Math.cos(roam.yaw) * stick.x, 0, -Math.cos(roam.yaw) * stick.y + Math.sin(roam.yaw) * stick.x);
      pace = Math.min(1, onward.length());
      onward.normalize();
    } else if (roam.goal.length) {
      onward.subVectors(roam.goal[0], roam.at).setY(0);
      const left = onward.length();
      onward.normalize();
      const last = roam.goal.length === 1;
      if (left < (last ? 0.15 : 0.8)) roam.goal.shift();
      else if (roam.stuck > 0.6) roam.goal = [];
      else {
        pace = last ? Math.min(1, left / 0.9) : 1.35;
        // On a longer way the eyes follow it.
        if (!last && !grip) {
          const want = Math.atan2(onward.x, -onward.z);
          roam.toYaw += Math.atan2(Math.sin(want - roam.toYaw), Math.cos(want - roam.toYaw)) * (1 - Math.exp(-2.4 * dt));
          roam.toPitch = ease(roam.toPitch, 0, 2, dt);
        }
      }
    }
    walking = ease(walking, Math.min(1, pace), 9, dt);
    if (pace) {
      const [x, z] = [roam.at.x, roam.at.z];
      // In small steps, so that nobody falls through a stair.
      const far = dt * PACE * Math.max(0.2, walking) * pace;
      const parts = Math.ceil(far / 0.3);
      for (let i = 0; i < parts; i++) {
        roam.at.addScaledVector(onward, far / parts);
        place(hall.stand(roam.at));
      }
      roam.stuck = Math.hypot(roam.at.x - x, roam.at.z - z) < dt * 0.6 ? roam.stuck + dt : 0;
    }
    // The head stays level, which is easier on the eyes on a small screen; on the stairs it follows softly.
    eye.copy(roam.at);
    if (Math.abs(camera.position.y - eye.y) < 2) eye.y = ease(camera.position.y, eye.y, 14, dt);
    look.set(Math.sin(roam.yaw) * Math.cos(roam.pitch), Math.sin(roam.pitch), -Math.cos(roam.yaw) * Math.cos(roam.pitch)).multiplyScalar(12).add(eye);
  }
  function ride() {
    roam.at.copy(hall.lift((roam.level + 1) % 3));
    roam.goal = [];
    roam.yaw = roam.toYaw = Math.PI * 0.75;
    roam.pitch = roam.toPitch = 0;
    camera.position.copy(roam.at);
    place(hall.stand(roam.at));
    cut();
    options.sound()?.seal(1);
  }

  // Fingers
  const ray = new THREE.Raycaster();
  let grip: { id: number; x: number; y: number; moved: number; t: number } | null = null;
  const aim = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / wide) * 2 - 1, 1 - ((e.clientY - box.top) / high) * 2), camera);
    return ray.ray;
  };
  function tapped(e: PointerEvent) {
    const line = aim(e);
    if (mode === "tree" && !trip) {
      // A thumb is wide: the nearest star within its reach.
      let best: Hung | null = null;
      let least = 0.05;
      for (const h of hung) {
        const gap = line.distanceToPoint(h.home) / Math.max(1, h.home.distanceTo(line.origin));
        if (gap < least) [best, least] = [h, gap];
      }
      if (best && !beside) return options.onStar(best.world.id);
      const norn = norns.group.visible && NORNS.find((who) => who !== beside && line.distanceToPoint(norns.middle(who, spot)) < 6.5);
      if (norn) options.onNorn(norn);
    }
    if (!walkable()) return;
    roam.stuck = 0;
    if (stop?.room === "control") {
      for (const d of hall.desks()) if (line.distanceToPoint(spot.copy(d.at).setY(d.at.y - 1.7)) < 1.6) return options.onDesk(d.id);
    } else
      for (const d of hall.doors(roam.level)) {
        const far = spot.subVectors(d.at, line.origin);
        if (far.dot(line.direction) < 0.3 || far.length() > 27 || line.distanceToPoint(d.at) > (d.id === "lift" ? 1.3 : 1.7)) continue;
        return d.id === "lift" ? ride() : options.onDesk(d.id);
      }
    const to = hall.tap(line.origin, line.direction);
    roam.goal = to ? hall.route(roam.at, to).slice(1) : [];
  }
  const onDown = (e: PointerEvent) => {
    if (grip) return;
    grip = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, t: e.timeStamp };
    // A finger that is no longer there cannot be held.
    if (e.isTrusted) canvas.setPointerCapture(e.pointerId);
    orbit.spin = 0;
  };
  const onMove = (e: PointerEvent) => {
    if (grip?.id !== e.pointerId) return;
    const [dx, dy] = [e.clientX - grip.x, e.clientY - grip.y];
    const quick = Math.max(8, e.timeStamp - grip.t);
    grip = { ...grip, x: e.clientX, y: e.clientY, moved: grip.moved + Math.hypot(dx, dy), t: e.timeStamp };
    if (mode === "rooms") {
      const turn = 2.3 / Math.min(wide, high);
      if (stop?.id === "home") return;
      roam.toYaw -= dx * turn;
      roam.toPitch = clamp(roam.toPitch + dy * turn * 0.7, -0.8, 0.8);
    } else if (mode !== "battle") {
      const by = -dx * 0.0075;
      orbit.turn += by;
      orbit.spin = clamp((by / quick) * 1000, -2.5, 2.5);
      if (mode === "tree") orbit.tilt = clamp(orbit.tilt + dy * 0.004, -0.25, 1.1);
    }
  };
  const onUp = (e: PointerEvent) => {
    if (grip?.id !== e.pointerId) return;
    const still = grip.moved < 10;
    if (e.timeStamp - grip.t > 90) orbit.spin = 0;
    grip = null;
    if (still && e.type === "pointerup") tapped(e);
  };
  canvas.style.touchAction = "none";
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);

  // Names on the picture
  const pins = new Map<string, { el: HTMLElement; used: boolean }>();
  const taken: { x: number; y: number }[] = [];
  function sign(id: string, name: string, at: THREE.Vector3, go: () => void, low = 190) {
    spot.copy(at).project(camera);
    const x = ((spot.x + 1) / 2) * wide;
    const y = ((1 - spot.y) / 2) * high;
    const half = Math.min(80, name.length * 4 + 12);
    if (spot.z > 1 || x < half || x > wide - half || y < 150 || y > high - low || taken.some((t) => Math.abs(t.x - x) < half * 2 && Math.abs(t.y - y) < 40)) return;
    taken.push({ x, y });
    let pin = pins.get(id);
    if (!pin) {
      const el = document.createElement("button");
      el.textContent = name;
      el.tabIndex = -1;
      el.addEventListener("click", go);
      options.signs.append(el);
      pins.set(id, (pin = { el, used: true }));
    }
    pin.used = true;
    pin.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
  function nameAll() {
    taken.length = 0;
    for (const p of pins.values()) p.used = false;
    // The desks and doors carry their own signs. The way out through the window does not.
    if (!covered && walkable() && stop?.room === "control") sign("projects", "Fly to the projects", hall.window(), () => options.onDesk("projects"));
    if (!covered && mode === "tree" && !beside && !trip) {
      const near = [...hung].sort((a, b) => a.home.distanceTo(eye) - b.home.distanceTo(eye)).slice(0, 7);
      if (norns.group.visible) for (const who of NORNS) sign(`norn:${who}`, JOBS[who].name, norns.name(who, towards), () => options.onNorn(who), 118);
      for (const h of near) sign(`star:${h.world.id}`, h.world.name, h.home, () => options.onStar(h.world.id));
    }
    for (const p of pins.values()) p.el.hidden = !p.used;
  }

  // Drawing
  function drawPlaces(dt: number, time: number) {
    let rush = 0;
    if (mode === "tree") {
      if (!grip) {
        orbit.spin *= Math.exp(-2.4 * dt);
        orbit.turn += orbit.spin * dt + (calm || beside ? 0 : dt * 0.03);
      }
      if (beside) norns.middle(beside, mid);
      else mid.set(0, whole.middle, 0);
    } else if (mode === "space") {
      orbit.spin *= Math.exp(-2 * dt);
      orbit.turn += orbit.spin * dt * 0.3 + (calm ? 0 : dt * 0.006);
      if (inside) mid.copy(inside.home);
    }
    orbit.yaw = ease(orbit.yaw, orbit.turn, 10, dt);
    orbit.pitch = ease(orbit.pitch, orbit.tilt, 10, dt);
    if (mode === "rooms") {
      if (walkable()) wander(dt);
      else if (stop) {
        eye.copy(stop.eye);
        look.copy(stop.look);
      }
    } else {
      const reach = beside ? orbit.dist : mode === "tree" ? whole.reach * Math.max(camera.aspect < 1 ? 1 : 0.78, whole.wide / (0.85 * camera.aspect * whole.reach)) : 12;
      const round = Math.cos(orbit.pitch) * reach;
      eye.set(Math.sin(orbit.yaw) * round, Math.sin(orbit.pitch) * reach, Math.cos(orbit.yaw) * round).add(mid);
      look.copy(mid);
    }
    const outdoors = camera.position.z > hall.group.position.z - 1;
    if (mode === "rooms" || leaving) hall.update(time, dt, mode === "rooms" && stop?.id === "home" ? 0 : 1, calm, stop, outdoors, camera.position);
    if (trip) {
      // One waits in front of the door until there is room to pass.
      const wait = trip.walk && outdoors && hall.opened() < 0.5;
      if (!wait) trip.k = Math.min(1, trip.k + dt / trip.seconds);
      const k = smooth(trip.k);
      if (trip.into) rush = dive(trip, trip.into);
      else if (trip.path && trip.walk) {
        trip.path.getPointAt(k, eye);
        const long = trip.path.getLength();
        trip.path.getPointAt(Math.min(1, k + 5.5 / long), onward);
        onward.sub(eye);
        const flat = Math.hypot(onward.x, onward.z);
        if (flat > 1.5) ahead.set(onward.x / flat, (onward.y / flat) * 0.6, onward.z / flat);
        onward.copy(eye).addScaledVector(ahead, 12);
        turned.subVectors(trip.look, trip.from).setLength(12).add(eye).lerp(onward, smooth(Math.min(1, trip.k * 5)));
        look.lerpVectors(turned, look, smooth(clamp((k * long - long + 9) / 8, 0, 1)));
        walking = wait ? 0 : 1;
      } else {
        if (trip.path) {
          trip.path.points.at(-1)!.copy(eye);
          trip.path.getPoint(lerp(trip.k, k, 0.6), eye);
          // Light runs up the vines as the visitor comes near.
          tree.uniforms.surge.value = trip.k * 2.1 - 0.75;
        } else eye.lerpVectors(trip.from, eye, k);
        look.lerpVectors(trip.look, look, smooth(Math.min(1, trip.k * 1.5)));
      }
      if (trip.k === 1) {
        if (trip.into) {
          inside = trip.into;
          wormhole.through();
          orbit.yaw = orbit.turn = Math.atan2(inside.home.x, inside.home.z);
        }
        trip = null;
        leaving = false;
      }
    } else if (!walkable()) walking = 0;
    camera.position.copy(eye);
    centre.copy(look);
    camera.lookAt(look);
    if (walking > 0.15) {
      const was = Math.floor(stride);
      stride += dt * 1.75;
      if (Math.floor(stride) !== was) options.sound()?.step(was % 2 === 0);
    }
    return rush;
  }
  /** Round the crown to the star, then straight in. */
  function dive(t: Trip, to: Hung) {
    const k = smooth(Math.min(1, t.k / 0.72));
    const [a, b] = [Math.atan2(t.from.x, t.from.z), Math.atan2(to.home.x, to.home.z)];
    const turn = Math.atan2(Math.sin(b - a), Math.cos(b - a));
    const out = Math.hypot(to.home.x, to.home.z) + 15;
    const r = lerp(Math.hypot(t.from.x, t.from.z), out, k) + Math.sin(k * Math.PI) * 9 * Math.min(1, Math.abs(turn));
    eye.set(Math.sin(a + turn * k) * r, lerp(t.from.y, to.home.y + 1.2, k), Math.cos(a + turn * k) * r);
    const last = clamp((t.k - 0.6) / 0.4, 0, 1) ** 3;
    spot.set(to.home.x, 0, to.home.z).setLength(1.2).add(to.home);
    eye.lerp(spot, last);
    look.lerpVectors(t.look, to.home, smooth(Math.min(1, t.k * 2.2)));
    if (last > 0) wormhole.dive(last ** 0.7);
    return last;
  }
  function drawTree(dt: number, time: number) {
    const crowd = Math.max(0.55, Math.min(1, Math.sqrt(20 / hung.length)));
    // From the rooms only the control room looks out on it.
    const indoors = mode === "rooms" && hall.opened() > 0 && camera.position.z < hall.group.position.z - 1 && stop?.room !== "control" && !(trip && stop && CONTROL.includes(stop.id));
    outside.visible = !indoors && (mode !== "rooms" || hall.opened() > 0);
    sky.group.visible = !indoors;
    norns.update(time, dt, camera.position, outside.visible && !inside, calm);
    if (!outside.visible) return;
    const far = !!inside;
    tree.group.visible = dust.group.visible = !far;
    tree.uniforms.time.value = time;
    dust.update(time, tree.uniforms.fade.value);
    for (const h of hung) {
      h.star.update(time);
      h.star.size(far ? 3 : (2.2 + 1.6 * h.growth) * crowd);
      h.star.bright(inside === h ? 0 : (0.42 + 0.58 * h.growth) * (far ? 0.6 : 0.62));
    }
  }
  function drawArena(dt: number, time: number) {
    const { arena, arms } = ring!;
    const { state } = arena;
    if (!calm && state.rise > 0.75) options.onFight(dt);
    arena.update(time, dt, calm);
    options.sound()?.dread(state.fallen ? 0 : 0.7 + state.charge * 0.3);
    move.shake = ease(move.shake, state.hurt * 0.4, 5, dt);
    const j = (n: number) => Math.sin(time * 31 * n + n * 9) * Math.sin(time * 17 * n) * move.shake * (calm ? 0 : 0.1);
    move.push = ease(move.push, state.running ? 1 : 0, 1.6, dt);
    move.jolt = Math.max(0, move.jolt - dt * 2.4);
    stance.step = Math.max(0, stance.step - dt / 0.62);
    const aside = calm ? 0 : Math.sin(stance.step ** 0.7 * Math.PI) * stance.side;
    move.down = calm ? Number(stance.lost) : ease(move.down, stance.lost ? 1 : 0, 2, dt);
    camera.position.set(j(1) + aside * 6.5, 3.1 + j(1.3) - Math.abs(aside) * 0.7 - move.down * 2.1 - move.jolt * 0.3, 8.6 - move.push * 0.8 + move.jolt * 0.9);
    camera.lookAt(look.set(aside * 5, 43 + move.down * 16 + move.jolt * 9, -150));
    camera.rotation.z += j(0.7) * 0.05 - aside * 0.09 + move.down * 0.16 + move.jolt * 0.05 * stance.side;
    camera.updateMatrixWorld();
    arms.update(camera, dt, time, { firing: state.running ? state.run + 0.01 : 0, guarded: stance.guarded, marked: stance.marked, lost: stance.lost, freed: Math.min(1, state.fall), lift: move.bench ? 0.1 : 0, calm });
    arms.group.visible = state.rise > 0.3;
    arena.hand.copy(arms.muzzle);
    sky.uniforms.doom.value = 0.9 * (1 - Math.min(1, state.fall));
  }

  let time = 0;
  let last = 0;
  let took: number[] = [];
  let skip = 20;
  /** Trades sharpness for speed when pictures come slowly. */
  function keepUp(ms: number) {
    if (skip-- > 0 || covered) return;
    took.push(ms);
    if (took.length < 40) return;
    const each = took.sort((a, b) => a - b)[20];
    took = [];
    if (each < 24 || sharp <= 0.75) return;
    sharp = Math.max(0.75, sharp - 0.25);
    skip = 10;
    resize();
  }
  let warp = 0;
  function frame(now: number) {
    const ms = last ? now - last : 16;
    // Behind words a phone may rest.
    if (covered && !trip && !wormhole.busy() && ms < 45) return;
    last = now;
    const dt = Math.min(0.1, ms / 1000);
    if (!calm) time += dt;
    const fighting = mode === "battle";
    if (ring) ring.arena.group.visible = fighting;
    hall.group.visible = mode === "rooms" || leaving;
    outside.visible = !fighting;
    sky.uniforms.crash.value = sky.uniforms.ground.value = Number(fighting);
    sky.uniforms.dark.value = Number(!fighting);
    if (fighting) {
      sky.group.visible = true;
      warp = 0;
      drawArena(dt, time);
    } else {
      sky.uniforms.doom.value = 0;
      warp = ease(warp, drawPlaces(dt, time), 9, dt);
      drawTree(dt, time);
    }
    // A star stands above the words, and so do the ends of the roots.
    const low = mode === "space" ? 0.06 : keeper && mode === "tree" && camera.aspect < 1 ? (beside ? 0.04 : 0.055) : 0;
    camera.fov = (camera.aspect < 1 ? 62 : 46) + warp * 30;
    camera.setViewOffset(wide, high, 0, low * high, wide, high);
    camera.updateMatrixWorld();
    const landed = wormhole.update(time, dt, wide / high, 0, low * 2);
    sky.uniforms.lamp.value.set(0, whole.middle, 0).sub(camera.position).normalize();
    sky.update(time, dt, 0, camera, !fighting);
    if (wormhole.covers()) camera.layers.set(1);
    renderer.render(scene, camera);
    camera.layers.set(0);
    nameAll();
    if (due && !trip && (mode !== "space" || landed || !wormhole.inside())) {
      due = false;
      options.onArrive();
    }
    keepUp(ms);
  }

  let failed = false;
  let ready = false;
  let paused = true;
  const loop = (t: number) => {
    try {
      frame(t);
    } catch (error) {
      fail(error);
    }
  };
  function fail(reason: unknown) {
    if (failed) return;
    failed = true;
    console.error("The 3D scene stopped:", reason);
    renderer.setAnimationLoop(null);
    options.onFail();
  }
  const onLost = (e: Event) => {
    e.preventDefault();
    fail("the graphics context was lost");
  };
  canvas.addEventListener("webglcontextlost", onLost);
  const run = () => {
    last = 0;
    took = [];
    skip = 20;
    renderer.setAnimationLoop(paused || !ready || failed ? null : loop);
  };

  /** What the fight tells the eye and the ear. */
  const fight: World["fight"] = {
    bench: (pixels) => void (move.bench = pixels),
    fire(tint, seconds) {
      ring?.arms.tint(tint);
      ring?.arena.fire(tint, seconds);
      options.sound()?.shot(seconds);
    },
    hit(left, damage) {
      ring?.arena.hit(left, clamp(damage / 260, 0.25, 1));
      if (damage > 80) ring?.arms.kick();
      options.sound()?.smash(clamp(damage / 420, 0.12, 0.8));
    },
    tool(tint) {
      ring?.arms.tint(tint);
      ring?.arms.flourish();
      options.sound()?.seal(2);
    },
    stance: (guarded, marked) => void Object.assign(stance, { guarded, marked }),
    charge: (act: ActId | null, k) => ring?.arena.charge(act, k),
    stopped() {
      ring?.arena.burst();
      options.sound()?.seal(4);
    },
    dodge() {
      stance.side = -stance.side;
      stance.step = 1;
      options.sound()?.step(stance.side > 0);
    },
    throw: () => ring?.arena.throw(),
    heal: (left) => ring?.arena.heal(left),
    blocked() {
      ring?.arms.crack();
      move.jolt = calm ? 0 : 0.35;
      options.sound()?.seal(0);
    },
    struck(damage) {
      move.jolt = calm ? 0 : clamp(damage / 40, 0.3, 1);
      options.sound()?.smash(clamp(damage / 50, 0.25, 1));
    },
    won() {
      ring?.arena.free();
      options.sound()?.end();
    },
    lost() {
      ring?.arena.win();
      stance.lost = true;
      options.sound()?.slam();
    },
  };

  return {
    fight,
    setData,
    /** Builds what the first picture needs. The rest follows while the visitor looks at the door. */
    async start() {
      watch.observe(canvas);
      resize();
      await renderer.compileAsync(scene, camera);
      if (failed) return;
      ready = true;
      run();
      // While the visitor still looks at the door, nobody sees that the picture stops for a moment.
      setTimeout(() => {
        try {
          if (failed) return;
          prepare();
          norns
            .load((made) => {
              // Clouds of light add up on the screen itself here.
              onScreen(made, 0.85);
              return renderer.compileAsync(made, camera, scene);
            })
            .catch((error) => console.warn("The Norns stay away:", error));
        } catch (error) {
          fail(error);
        }
      }, 900);
    },
    setVisitors: hall.setVisitors,
    visit,
    overview,
    planet,
    meet,
    /** Who of them works. A visitor who is with one flies along. */
    setNorns(awake: Awake) {
      const moved = beside && norns.awake(beside) !== awake[beside] ? beside : null;
      norns.set(awake, calm);
      if (moved) meet(moved);
    },
    battle,
    setStick: (x: number, y: number) => void Object.assign(stick, { x, y }),
    setCalm: (value: boolean) => void (calm = value),
    setCovered: (value: boolean) => void (covered = value),
    pause(value: boolean) {
      paused = value;
      run();
    },
    /** For checks: what one picture costs. */
    info: () => ({ mode, sharp, ...renderer.info.render, programs: renderer.info.programs?.length, stop: stop?.id, at: roam.at.toArray().map((v) => +v.toFixed(1)) }),
    dispose() {
      failed = true;
      renderer.setAnimationLoop(null);
      watch.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      options.signs.replaceChildren();
      for (const h of hung) h.star.dispose();
      for (const o of [tree, norns, dust, hall, sky, wormhole, baker]) o.dispose();
      ring?.arena.dispose();
      renderer.dispose();
    },
  };
}
export type Walk = ReturnType<typeof createWalk>;
