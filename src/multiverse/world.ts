import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { Visitors } from "../lib/visitors";
import { createArena } from "./arena";
import { createArms } from "./arms";
import type { ActId } from "./fight";
import { VIEWS, FREEZE, WHITE, createCollision } from "./collision";
import { FUSION_PARTS, FUSION_SECONDS, FUSION_STILL, createFusion } from "./fusion";
import { CONTROL, createHall, type Counts, type Stop } from "./hall";
import { createImpacts } from "./impacts";
import { createDust } from "./dust";
import { createVeil } from "./veil";
import { createWormhole } from "./wormhole";
import type { Reading } from "./monitors";
import { createBaker, createPlanet, type Planet } from "./planets";
import type { Papers } from "./props";
import { createSky } from "./sky";
import { createSound } from "./sound";
import { createStar, type Star } from "./star";
import { ROOMS, type PageId } from "./pages";
import { GROUND, createTree, crownOf } from "./tree";
import { createRift } from "./rift";
import { createNorns, wayRound } from "./norns";
import { NORNS, type Awake, type Who } from "./norns-who";
import { RIFTS, isKeeper, sizeOf, type Universe } from "./universes";

/** How long the two worlds take to meet if nobody does anything. */
const SECONDS_TO_IMPACT = 50;
export interface WorldOptions {
  canvas: HTMLCanvasElement;
  /** The words that follow a world, or a rift, around the screen. */
  label: (id: string) => HTMLElement | null;
  riftLabel: (i: number) => HTMLElement | null;
  onPick: (id: string) => void;
  /** One of the three under the tree was clicked. */
  onNorn: (who: Who) => void;
  /** A desk in the control room was clicked, or the window. */
  onDesk: (id: string) => void;
  /** Someone on foot came into a room, or up to what it shows, or stepped back from it. */
  onRoom: (id: string, near: boolean) => void;
  onClock: (seconds: number) => void;
  /** Time is up: the worlds hit each other. */
  onSmash: () => void;
  /** The collision is seen from another place now. */
  onView: (view: string) => void;
  /** All worlds fall together; `part` counts the parts of the cut scene. */
  onFusion: (part: number) => void;
  onBattle: () => void;
  /** Time that passes in the fight. */
  onFight: (seconds: number) => void;
  /** The scene can no longer be drawn. */
  onFail: () => void;
}

/** Seconds into the crash of the two cities at which towers give way. */
const CRASHES = [0.75, 1.5, 2.2, 2.9, 3.5];

const { lerp, clamp } = THREE.MathUtils;
const ease = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));
const smooth = (k: number) => k * k * k * (k * (k * 6 - 15) + 10);


const LAST_PASS = {
  uniforms: {
    tDiffuse: { value: null },
    warp: { value: 0 },
    flash: { value: 0 },
    split: { value: 0 },
    time: { value: 0 },
    grade: { value: new THREE.Color(1, 1, 1) },
    flashTint: { value: new THREE.Color(1, 1, 1) },
    noir: { value: 0 },
  },
  vertexShader: `varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    varying vec2 at; uniform sampler2D tDiffuse; uniform float warp; uniform float flash; uniform float split; uniform float time; uniform vec3 grade; uniform vec3 flashTint; uniform float noir;
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 from = at - 0.5;
      // When realities slip, the picture tears in bands.
      float band = floor(at.y * 22.0);
      vec2 uv = at + vec2((h(vec2(band, floor(time * 20.0))) - 0.5) * split * 0.09 * step(0.55, h(vec2(band, 3.0 + floor(time * 14.0)))), 0.0);
      vec2 pull = from * (dot(from, from) * 0.012 + warp * 0.018) + vec2(split * 0.012, 0.0);
      vec3 c = vec3(texture2D(tDiffuse, uv + pull).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - pull).b);
      // Film noir: cold black shadows, amber lights, and only a trace of every other colour.
      float light = dot(c, vec3(0.32, 0.54, 0.14));
      vec3 amber = mix(vec3(0.004, 0.009, 0.013), vec3(0.055, 0.06, 0.06), smoothstep(0.0, 0.16, light));
      amber = mix(amber, vec3(0.72, 0.36, 0.12), smoothstep(0.1, 0.55, light));
      amber = mix(amber, vec3(1.0, 0.88, 0.66), smoothstep(0.5, 1.0, light));
      c = mix(c, amber, noir);
      c *= grade;
      c *= 1.0 - dot(from, from) * 0.85;
      c += (h(at + fract(time)) - 0.5) * 0.035;
      gl_FragColor = vec4(mix(c, flashTint, flash), 1.0);
    }`,
};

type Phase = "city" | "map" | "world" | "incursion" | "smash" | "fusion" | "battle";

export function createWorld(options: WorldOptions) {
  const { canvas } = options;
  const small = window.matchMedia("(max-width: 700px), (pointer: coarse)").matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.25 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 2000);
  const baker = createBaker(renderer, small);
  const sound = createSound(small);
  const sky = createSky(baker, small);
  const wormhole = createWormhole();
  scene.add(sky.group, sky.streaks, wormhole.mesh);
  const collision = createCollision(baker, small);
  const map = new THREE.Group();
  map.visible = false;
  const arena = createArena(small);
  const arms = createArms(small);
  arena.group.add(arms.group);
  arena.group.visible = false;
  scene.add(collision.group, map, arena.group);

  // The worlds on the map
  interface Entry {
    world: Universe;
    /** Made when someone first goes there. */
    planet: Planet | null;
    /** What it is from outside. */
    star: Star;
    home: THREE.Vector3;
    /** Where it is now, on its way home. */
    at: THREE.Vector3;
    /** How far its earth has come out of the light. */
    open: number;
    /** Every world is lit from outside the crown, over one shoulder. */
    sun: THREE.Vector3;
    grown: number;
    /** Its light: half hidden by dust, or full under the mouse. */
    glow: number;
    shown: number;
    /** How grown it is now, and how grown it should be: null while it does not exist yet. */
    growth: number;
    want: number | null;
    branch: { value: number };
  }
  let entries: Entry[] = [];
  let doomed: [string, string] | null = null;

  const hall = createHall(renderer, small);
  const tree = createTree(small);
  const dust = createDust(GROUND, small);
  const veil = createVeil(small);
  let counts: Counts = {};
  /** The pages that have a display in one of the rooms, in order. */
  let displays: string[] = [];
  let readings: Reading[] = [];
  let papers: Papers | null = null;
  let built = "";
  map.add(tree.group, dust.group, veil.mesh, hall.group);
  /** The project that has no star, the three who stand for it, and the one of them the visitor is with. */
  let keeper: Universe | null = null;
  const norns = createNorns(small);
  map.add(norns.group);
  let beside: Who | null = null;

  function setUniverses(everything: Universe[]) {
    keeper = everything.find(isKeeper) ?? null;
    norns.show(!!keeper);
    const worlds = everything.filter((w) => !isKeeper(w));
    const known = new Map(entries.map((e) => [e.world.id, e]));
    const first = entries.length === 0;
    const crown = crownOf(worlds.length);
    entries = worlds.map((world, i) => {
      const old = known.get(world.id);
      known.delete(world.id);
      const home = crown.homes[i];
      const side = Math.atan2(home.x, home.z) + 0.6;
      const sun = new THREE.Vector3(Math.sin(side), 0.42, Math.cos(side)).normalize();
      if (old) {
        old.world = world;
        old.want = world.growth;
        old.home.copy(home);
        old.sun.copy(sun);
        return old;
      }
      const star = createStar(new THREE.Color(world.colors[3]).lerp(new THREE.Color(0xffffff), 0.15), world.seed);
      map.add(star.mesh);
      return { world, planet: null, star, home, at: home.clone(), open: 0, sun, grown: first ? 1 : 0, glow: 0.5, shown: 0, growth: world.growth, want: world.growth, branch: { value: first ? 1 : 0 } };
    });
    for (const gone of known.values()) {
      map.remove(gone.star.mesh);
      if (gone.planet) map.remove(gone.planet.group);
      gone.star.dispose();
      gone.planet?.dispose();
    }
    // Far enough away to see all of it, from the roots to the light at the top.
    const top = crown.top + (tall ? 12 : 9);
    whole.reach = Math.max(70, (top - GROUND + 8) * 1.42);
    whole.middle = (top + GROUND - 15) / 2;
    const target = new THREE.Vector3(0, whole.middle - 1, 0);
    if (keeper && !tall) {
      // A little lower and further off, so that the ends of the roots are in sight too.
      whole.middle -= 12;
      whole.reach *= 1.24;
    }
    whole.wide = crown.wide * 1.6 + 6;
    veil.spread(crown.wide, GROUND + 2, crown.top);
    if (!focused) orbit.reach = whole.reach;
    tree.build(entries);
    const key = JSON.stringify([displays, counts, readings, tall, Math.round(target.y)]);
    if (key !== built) {
      built = key;
      // The window looks straight at the middle of the tree, from far off.
      hall.setReadings(readings, papers, worlds.map((w) => w.colors[3]));
      hall.build(new THREE.Vector3(0, target.y - 2.7 - hall.size.up, (tall ? 235 : 175) + hall.size.long), displays, counts, target, tall);
      if (walk) walk = hall.get(walk.id);
    }
    arena.setWorlds(worlds);
    if (!first) sound.born();
  }
  /** The earth inside a star. */
  function earth(e: Entry) {
    if (!e.planet) {
      e.planet = createPlanet(e.world, baker, e.sun);
      e.planet.group.visible = false;
      map.add(e.planet.group);
    }
    return e.planet;
  }

  /** The two that meet. */
  function setPair(a: Universe, b: Universe) {
    doomed = [a.id, b.id];
  }

  const rifts = Array.from({ length: RIFTS }, (_, i) => {
    const rift = createRift(i * 1.7 + 0.6);
    rift.mesh.visible = false;
    collision.group.add(rift.mesh);
    return { ...rift, open: 0, closed: false, closing: 0 };
  });

  const spaceImpacts = createImpacts(small);
  const fusion = createFusion(spaceImpacts, small);
  fusion.group.add(spaceImpacts.group);
  fusion.group.visible = false;
  map.add(fusion.group);

  // Picture
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: small ? 0 : 4 }));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.7, 0.72);
  const last_ = new ShaderPass(LAST_PASS);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.addPass(last_);

  let tall = false;
  let wide = 1;
  let high = 1;
  const resize = () => {
    wide = canvas.clientWidth || window.innerWidth || 1;
    high = canvas.clientHeight || window.innerHeight || 1;
    const was = tall;
    tall = wide < high;
    renderer.setSize(wide, high, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(wide, high);
    // On a phone the glow is worked out at half the size: it is soft anyway.
    if (small) bloom.setSize((wide * renderer.getPixelRatio()) / 2, (high * renderer.getPixelRatio()) / 2);
    collision.resize(high * renderer.getPixelRatio());
    camera.aspect = wide / high;
    camera.updateProjectionMatrix();
    sky.starUniforms.scale.value = renderer.getPixelRatio() * (high > 900 ? 1.25 : 1);
    // A phone turned on its side: everything is laid out again.
    if (was !== tall && entries.length) setUniverses([...entries.map((e) => e.world), ...(keeper ? [keeper] : [])]);
  };
  resize();
  window.addEventListener("resize", resize);

  // State
  let phase: Phase = "city";
  let calm = false;
  let focused: Entry | null = null;
  /** The universe the visitor is in: there the tree is out of sight. */
  let inside: Entry | null = null;
  /** Where the visitor stands while indoors. */
  let walk: Stop | null = null;
  /** On the way out through the window. */
  let leaving = false;
  /** Someone who walks about the facility: where they stand, which way they look, and where they are going, point by point. */
  const roam = { at: new THREE.Vector3(), yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, goal: [] as THREE.Vector3[], stuck: 0, level: 0, page: "", near: true };
  /** The stick on a touch screen: aside and ahead. */
  const stick = { x: 0, y: 0 };
  const keys = new Set<string>();
  const orbit = { yaw: 0.35, pitch: 0.16, dist: 82, turn: 0.35, tilt: 0.16, reach: 82 };
  const centre = new THREE.Vector3();
  const whole = { reach: 82, middle: -4, wide: 60 };
  let trip: { from: THREE.Vector3; look: THREE.Vector3; k: number; seconds: number; slow?: boolean; into?: Entry; path?: THREE.CatmullRomCurve3; walk?: THREE.CatmullRomCurve3 } | null = null;
  /** The steps of whoever walks: how far into one, and how much walking there is. */
  let stride = 0;
  let walking = 0;
  let launch = 0;
  let then: (() => void) | null = null;
  let warp = 0;
  let noir = 0.3;
  let flash = 0;
  /** In the fight: a blow that was taken, how far the visitor has gone down, and how much of the picture the moves take up at the bottom. */
  let jolt = 0;
  let down = 0;
  let bench = 0;
  let split = 0;
  let doom = 0;
  let near = 0;
  let running = false;
  let won = false;
  let clock = -1;
  let shake = 0;
  /** Seconds into the collision, and into the cut scene after it. */
  let blowing = 0;
  let blows = 0;
  let struck = false;
  let falling = 0;
  let part = -1;
  /** The visitor is looking at another year. */
  let replaying = false;
  let push = 0;
  /** How wide the lens is in the collision. */
  let lens = 0;
  let nextStrike = 2;
  const grade = new THREE.Color(1, 1, 1);
  const wantGrade = new THREE.Color(1, 1, 1);
  const shift = { x: 0, y: 0 };

  /** A point outside a star, away from the trunk. */
  function outward(e: Entry, far: number, to: THREE.Vector3) {
    return to.set(e.home.x, 0, e.home.z).normalize().multiplyScalar(far).add(e.home);
  }
  /** Through the star, and down the wormhole that begins there. */
  function enter(e: Entry) {
    trip = null;
    inside = e;
    e.open = calm ? 1 : 0;
    orbit.dist = calm ? orbit.reach : orbit.reach * 2.7;
    orbit.yaw = calm ? orbit.turn : orbit.turn - 0.8;
    orbit.pitch = orbit.tilt;
    if (calm) return sound.arrive();
    wormhole.through();
    sound.vortex();
  }
  /** Around the crown to the star, then straight in. */
  function dive(t: NonNullable<typeof trip>, e: Entry) {
    const k = smooth(Math.min(1, t.k / 0.72));
    const [a, b] = [Math.atan2(t.from.x, t.from.z), Math.atan2(e.home.x, e.home.z)];
    const turn = Math.atan2(Math.sin(b - a), Math.cos(b - a));
    const out = Math.hypot(e.home.x, e.home.z) + 15;
    const r = lerp(Math.hypot(t.from.x, t.from.z), out, k) + Math.sin(k * Math.PI) * 9 * Math.min(1, Math.abs(turn));
    eye.set(Math.sin(a + turn * k) * r, lerp(t.from.y, e.home.y + 1.2, k), Math.cos(a + turn * k) * r);
    const last = clamp((t.k - 0.6) / 0.4, 0, 1) ** 3;
    eye.lerp(outward(e, 1.2, spot), last);
    look.lerpVectors(t.look, e.at, smooth(Math.min(1, t.k * 2.2)));
    if (last > 0) wormhole.dive(last ** 0.7);
    return last;
  }

  function goTo(next: Entry | null, page: string | null = null) {
    if (!map.visible) return;
    focused?.planet?.sharpen(false);
    beside = null;
    const from = inside;
    // Whatever is in sight goes down a wormhole, and the next place is at its other end.
    if (!calm && (from || wormhole.busy())) wormhole.leave(renderer, scene, camera);
    inside = null;
    if (from) {
      // Out of the star again: the tree is back around the visitor.
      if (from.planet) from.planet.group.visible = false;
      outward(from, 3, camera.position);
      centre.copy(from.at);
    }
    const stop = page ? hall.get(page) : null;
    const before = walk;
    if (stop) {
      // Between the tree and the control room one flies through the window; from anywhere else, a cut.
      const fly = !before && stop.id === "control" && Math.cos(orbit.yaw) > 0.3 && !trip;
      const path = before && !calm ? new THREE.CatmullRomCurve3(hall.route(camera.position, stop.eye), false, "centripetal") : undefined;
      // A brisk walk, but no one has to wait long for a room that is far away.
      trip = calm || !(before || fly) ? null : { from: camera.position.clone(), look: centre.clone(), k: 0, seconds: path ? clamp(path.getLength() / 8, 2.6, 9) : 3.4, slow: true, walk: path };
      if (!before && !fly && !calm && !wormhole.busy()) flash = 0.9;
      if (before?.id === "home") sound.smash(0.35);
      walk = stop;
      focused = null;
      leaving = false;
      phase = "map";
      if (stop.id !== "home") settle(stop);
      return;
    }
    walk = null;
    trip = { from: camera.position.clone(), look: centre.clone(), k: calm ? 1 : 0, seconds: next && focused ? 1.6 : 1.8 };
    focused = next;
    phase = next ? "world" : "map";
    if (next) {
      earth(next).sharpen(true);
      wormhole.paint(next.world.colors, next.world.seed);
      next.open = 0;
      // Arrive with the sun over one shoulder, or further round where there are towns to see at night.
      orbit.turn = Math.atan2(next.sun.x, next.sun.z) - (next.world.growth > 0.6 ? 1.3 : 0.75);
      while (orbit.turn - orbit.yaw > Math.PI) orbit.turn -= Math.PI * 2;
      while (orbit.turn - orbit.yaw < -Math.PI) orbit.turn += Math.PI * 2;
      orbit.tilt = 0.2;
      orbit.reach = next.world.size * (next.world.ringed ? 6 : 4.4);
    } else {
      orbit.tilt = 0.16;
      orbit.reach = whole.reach;
      if (from) orbit.yaw = orbit.turn = Math.atan2(from.home.x, from.home.z);
    }
    leaving = !!before && CONTROL.includes(before.id);
    if (before) {
      Object.assign(orbit, { yaw: orbit.turn, pitch: orbit.tilt, dist: orbit.reach });
      if (leaving && !next) orbit.yaw = orbit.turn = 0.15;
      if (leaving && trip) {
        Object.assign(trip, { seconds: 3.6, slow: true });
        if (!next && !calm) {
          // Up to the window, out through it, low over the dust to the roots, and up round the vines until all of it is in sight.
          orbit.yaw = -0.42;
          orbit.turn = -0.3;
          const [x, y, z] = camera.position;
          const at = (yaw: number, out: number, up: number) => new THREE.Vector3(Math.sin(yaw) * out, up, Math.cos(yaw) * out);
          const wide = tall ? 1.25 : 1;
          trip.path = new THREE.CatmullRomCurve3(
            [camera.position.clone(), new THREE.Vector3(x * 0.3, y, z - 6), new THREE.Vector3(0, y - 1, z - 24), at(0.5, 88, GROUND + 13), at(0.42, 40 * wide, GROUND + 7), at(-0.25, 44 * wide, GROUND + 22), new THREE.Vector3()],
            false,
            "centripetal",
          );
          trip.seconds = 9;
        }
      }
      if (!leaving) {
        trip = null;
        flash = calm ? 0 : 0.9;
      }
    }
    if (next) {
      // Up to the star and into it. Coming from indoors, one first sees the tree.
      if (calm) enter(next);
      else {
        if (before) {
          camera.position.set(0.35, 0.2, 1).setLength(whole.reach);
          centre.set(0, whole.middle, 0);
        }
        trip = { from: camera.position.clone(), look: centre.clone(), k: 0, seconds: from ? 3.3 : 2.9, into: next };
      }
    }
    if (calm) Object.assign(orbit, { yaw: orbit.turn, pitch: orbit.tilt, dist: orbit.reach });
    sound.travel();
  }
  /** Someone who comes into a room stands still at first, and looks at what is there to see. */
  function settle(stop: Stop) {
    const way = towards.subVectors(stop.look, stop.eye);
    roam.at.copy(stop.eye);
    roam.yaw = roam.toYaw = Math.atan2(way.x, -way.z);
    roam.pitch = roam.toPitch = Math.atan2(way.y, Math.hypot(way.x, way.z));
    Object.assign(roam, { goal: [], page: stop.id, near: true, level: Math.round((stop.eye.y - 2.3 - hall.group.position.y) / 6.4) });
    keys.clear();
  }
  /** Down to one of the Norns: round the tree, and to a place in front of her. */
  function meet(who: Who) {
    const indoors = !!walk;
    goTo(null);
    beside = who;
    const awake = norns.awake(who);
    norns.middle(who, spot);
    const place = norns.name(who, towards);
    const way = Math.atan2(place.x, place.z) + 0.25;
    orbit.turn = way;
    orbit.tilt = awake ? 0.1 : 0.2;
    orbit.reach = awake ? 17 : 13;
    leaving = false;
    if (indoors) {
      camera.position.set(0.35, 0.2, 1).setLength(whole.reach);
      centre.set(0, whole.middle, 0);
      flash = calm ? 0 : 0.9;
    }
    Object.assign(orbit, { yaw: way, pitch: orbit.tilt, dist: orbit.reach });
    if (calm) return void (trip = null);
    const end = new THREE.Vector3(Math.sin(way), 0, Math.cos(way)).multiplyScalar(orbit.reach).add(place).setY(place.y - 3);
    trip = { from: camera.position.clone(), look: centre.clone(), k: 0, seconds: 3.6, path: wayRound(camera.position, end) };
  }
  const roaming = () => !!walk && walk.id !== "home" && !trip && map.visible && phase === "map";
  /** On foot through the facility, by key, by stick, or towards the spot that was clicked. */
  function wander(dt: number) {
    roam.yaw = calm ? roam.toYaw : ease(roam.yaw, roam.toYaw, 9, dt);
    roam.pitch = calm ? roam.toPitch : ease(roam.pitch, roam.toPitch, 9, dt);
    const on = (...codes: string[]) => (codes.some((c) => keys.has(c)) ? 1 : 0);
    const ahead = on("KeyW", "ArrowUp") - on("KeyS", "ArrowDown") + stick.y;
    const aside = on("KeyD") - on("KeyA") + stick.x;
    let pace = 0;
    onward.set(0, 0, 0);
    if (ahead || aside) {
      roam.goal = [];
      onward.set(Math.sin(roam.yaw) * ahead + Math.cos(roam.yaw) * aside, 0, -Math.cos(roam.yaw) * ahead + Math.sin(roam.yaw) * aside);
      pace = Math.min(1, onward.length()) * (on("ShiftLeft", "ShiftRight") ? 1.7 : 1);
      onward.normalize();
    } else if (roam.goal.length) {
      const next = roam.goal[0];
      onward.subVectors(next, roam.at).setY(0);
      const left = onward.length();
      onward.normalize();
      if (calm) {
        roam.at.copy(roam.goal.at(-1)!);
        hall.stand(roam.at);
        roam.goal = [];
      } else if (left < (roam.goal.length > 1 ? 0.8 : 0.15)) roam.goal.shift();
      else if (roam.stuck > 0.6) roam.goal = [];
      else {
        const last = roam.goal.length === 1;
        pace = last ? Math.min(1, left / 0.9) : 1.35;
        // On a longer way the eyes follow it.
        if (!last && !grip) {
          const want = Math.atan2(onward.x, -onward.z);
          roam.toYaw += Math.atan2(Math.sin(want - roam.toYaw), Math.cos(want - roam.toYaw)) * (1 - Math.exp(-2.4 * dt));
          roam.toPitch = ease(roam.toPitch, 0, 2, dt);
        }
      }
    }
    walking = ease(walking, Math.min(1, pace), 7, dt);
    if (pace) {
      const [x, z] = [roam.at.x, roam.at.z];
      // In small steps, so that nobody falls through a stair.
      const far = dt * 5 * (calm ? 1 : Math.max(0.15, walking)) * pace;
      const parts = Math.ceil(far / 0.3);
      for (let i = 0; i < parts; i++) {
        roam.at.addScaledVector(onward, far / parts);
        place(hall.stand(roam.at));
      }
      roam.stuck = Math.hypot(roam.at.x - x, roam.at.z - z) < dt * 0.6 ? roam.stuck + dt : 0;
    }
    // On the stairs the head follows the feet softly.
    eye.copy(roam.at);
    if (!calm && Math.abs(camera.position.y - eye.y) < 2) eye.y = ease(camera.position.y, eye.y, 14, dt);
    look.set(Math.sin(roam.yaw) * Math.cos(roam.pitch), Math.sin(roam.pitch), -Math.cos(roam.yaw) * Math.cos(roam.pitch)).multiplyScalar(12).add(eye);
  }
  /** Tells the page where the visitor is: in which room, and whether what it shows is close enough to read about. */
  function place(at: ReturnType<typeof hall.stand>) {
    roam.level = at.level;
    const close = hall.all().filter((s) => s.room === at.room && s.eye.distanceTo(roam.at) < 3.4);
    const stop = close.find((s) => s.id === roam.page) ?? close[0] ?? hall.get(at.page);
    const near = close.length > 0;
    if (!stop || (roam.page === stop.id && roam.near === near)) return;
    walk = stop;
    Object.assign(roam, { page: stop.id, near });
    options.onRoom(stop.id, near);
  }
  const byId = (id: string) => entries.find((e) => e.world.id === id) ?? null;

  // Input
  const pointer = new THREE.Vector2();
  /** The star under the mouse: it brightens and the dust parts round it. */
  let pointed: Entry | null = null;
  const lean = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  let grip: { x: number; y: number; moved: number; id: number } | null = null;
  const onUi = (e: Event) => e.target instanceof Element && !!e.target.closest("a, button, input, select, dialog, [data-ui]");
  const pick = (e: PointerEvent) => {
    pointer.set((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
    ray.setFromCamera(pointer, camera);
    let best: Entry | null = null;
    let least = Infinity;
    for (const entry of entries) {
      if (entry.want === null) continue;
      const gap = ray.ray.distanceToPoint(entry.at) / 2.6;
      if (gap < 1 && gap < least) [best, least] = [entry, gap];
    }
    return best;
  };
  /** The Norn under the pointer. Call it after `pick`. */
  const pickNorn = () =>
    norns.group.visible ? NORNS.find((who) => ray.ray.distanceToPoint(norns.middle(who, spot)) < 4.6 && who !== beside) ?? null : null;
  /** The desk or the doorway under the pointer. */
  const aimed = (e: PointerEvent) => {
    pointer.set((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
    ray.setFromCamera(pointer, camera);
    if (walk?.room !== "control") {
      for (const d of hall.doors(roam.level)) if (spot.subVectors(d.at, ray.ray.origin).dot(ray.ray.direction) > 0.3 && ray.ray.distanceToPoint(d.at) < (d.id === "lift" ? 1.4 : 1.9) && spot.length() < 27) return d.id;
      return null;
    }
    for (const d of hall.desks()) if (ray.ray.distanceToPoint(spot.copy(d.at).setY(d.at.y - 1.7)) < 1.9) return d.id;
    return null;
  };
  /** The way to where the pointer is on a floor, on this one or on another. */
  const wayTo = () => {
    const to = hall.tap(ray.ray.origin, ray.ray.direction);
    return to ? hall.route(roam.at, to).slice(1) : [];
  };
  /** Up one floor, or from the top down to the first. */
  function ride() {
    roam.at.copy(hall.lift((roam.level + 1) % 3));
    roam.goal = [];
    // Out of the lift, with the atrium ahead
    roam.yaw = roam.toYaw = Math.PI * 0.75;
    roam.pitch = roam.toPitch = 0;
    camera.position.copy(roam.at);
    place(hall.stand(roam.at));
    flash = calm ? 0 : 0.8;
    sound.seal(1);
  }
  const KEYS = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ShiftLeft", "ShiftRight"];
  const onKey = (e: KeyboardEvent) => {
    if (e.type === "keyup") return void keys.delete(e.code);
    if (!roaming() || !KEYS.includes(e.code) || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
    keys.add(e.code);
    e.preventDefault();
  };
  const letGo = () => keys.clear();
  const onDown = (e: PointerEvent) => {
    if (onUi(e) || !map.visible || (walk && !roaming()) || phase === "fusion") return;
    grip = { x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId };
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === "mouse") pointer.set((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
    if (!grip || grip.id !== e.pointerId) {
      if (map.visible && !walk && phase !== "fusion" && e.pointerType === "mouse") {
        pointed = onUi(e) ? null : pick(e);
        canvas.style.cursor = pointed || (!onUi(e) && pickNorn()) ? "pointer" : "grab";
      } else if (roaming()) canvas.style.cursor = onUi(e) ? "" : aimed(e) ? "pointer" : "grab";
      return;
    }
    const [dx, dy] = [e.clientX - grip.x, e.clientY - grip.y];
    grip = { ...grip, x: e.clientX, y: e.clientY, moved: grip.moved + Math.abs(dx) + Math.abs(dy) };
    if (walk) {
      // The room moves with the hand.
      roam.toYaw -= (dx / high) * 1.7;
      if (e.pointerType !== "touch") roam.toPitch = clamp(roam.toPitch + (dy / high) * 1.3, -0.75, 0.75);
      return;
    }
    orbit.turn -= dx * 0.0055;
    // A finger moving up or down is a swipe to the next world.
    if (e.pointerType !== "touch") orbit.tilt = clamp(orbit.tilt + dy * 0.004, -1.2, 1.35);
  };
  const onUp = (e: PointerEvent) => {
    if (!grip || grip.id !== e.pointerId) return;
    const still = grip.moved < 8;
    grip = null;
    if (!still || e.type === "pointercancel") return;
    if (walk) {
      if (!roaming()) return;
      const desk = aimed(e);
      if (desk === "lift") ride();
      else if (desk) options.onDesk(desk);
      else roam.goal = wayTo();
      roam.stuck = 0;
      return;
    }
    const entry = pick(e);
    const norn = entry ? null : pickNorn();
    if (norn) options.onNorn(norn);
    else if (entry && entry !== focused) options.onPick(entry.world.id);
  };
  canvas.style.touchAction = "none";
  window.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKey);
  window.addEventListener("blur", letGo);

  const spot = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const towards = new THREE.Vector3();
  function pin(el: HTMLElement | null, at: THREE.Vector3, show: boolean, keepIn = false) {
    if (!el) return;
    spot.copy(at).project(camera);
    if (keepIn) {
      // Always within reach, below the header and clear of the edges.
      spot.x = clamp(spot.x, 190 / wide - 1, 1 - 190 / wide);
      spot.y = clamp(spot.y, tall ? -0.05 : -0.6, 1 - (tall ? 270 : 200) / high);
    }
    const on = show && spot.z < 1 && Math.abs(spot.x) < 1.05 && Math.abs(spot.y) < 1.05;
    el.style.visibility = on ? "visible" : "hidden";
    if (on) el.style.transform = `translate(${((spot.x + 1) / 2) * wide}px, ${((1 - spot.y) / 2) * high}px)`;
  }

  const taken: { x: number; y: number }[] = [];
  const onward = new THREE.Vector3();
  const turned = new THREE.Vector3();
  /** The last way someone went, for eyes that look ahead. */
  const ahead = new THREE.Vector3(0, 0, -1);
  /** Puts a name next to its place if there is room for it, clear of the other names and of the words of a page. */
  function sign(id: string, at: THREE.Vector3, wanted: boolean, beside: boolean) {
    let show = wanted;
    if (show) {
      spot.copy(at).project(camera);
      const x = ((spot.x + 1) / 2) * wide;
      const y = ((1 - spot.y) / 2) * high;
      const free = beside ? (tall ? y < high * 0.4 && x > 78 && x < wide - 78 : x > wide * 0.5 && x < wide - 90 && y < high - 50) : y < high - (wide < 900 ? 190 : 100);
      show = spot.z < 1 && free && y > 70 && !taken.some((t) => Math.abs(t.x - x) < (tall || beside ? 105 : 150) && Math.abs(t.y - y) < (beside ? 52 : tall ? 62 : 38));
      if (show) taken.push({ x, y });
    }
    pin(options.label(id), at, show);
  }
  /** Nothing can be seen past the closed door. */
  const sealed = () => !!walk && hall.opened() === 0;
  function drawMap(dt: number, time: number) {
    // The more projects there are, the finer their stars: a sky full of them, never a tree hung with lamps.
    const crowd = Math.max(0.55, Math.min(1, Math.sqrt(20 / entries.length)));
    for (const [i, e] of entries.entries()) {
      const here = e.want !== null;
      // A new branch grows out first; the star lights up at the end of it.
      if (calm) e.branch.value = e.grown = here ? 1 : 0;
      else if (here) {
        e.branch.value = Math.min(1, e.branch.value + dt / (replaying ? 0.9 : 4));
        if (e.branch.value === 1) e.grown = Math.min(1, e.grown + dt / (replaying ? 0.8 : 1.6));
      } else {
        e.grown = Math.max(0, e.grown - dt / 0.5);
        if (e.grown === 0) e.branch.value = Math.max(0, e.branch.value - dt / 0.7);
      }
      e.growth = calm ? (e.want ?? 0) : ease(e.growth, e.want ?? 0, 2.5, dt);
      tree.fill(i, e.growth);
      e.at.lerp(e.home, 1 - Math.exp(-3 * dt));
      const pop = e.grown < 1 ? 1 - (1 - e.grown) ** 3 * Math.cos(e.grown * 9) : 1;
      e.shown = ease(e.shown, focused === e ? 0.75 : 1, 3, dt);
      const doomedNow = !won && !!doomed?.includes(e.world.id);
      // On the tree a star shines as brightly as its earth has grown. From inside one, the others are far away.
      e.star.update(time);
      e.star.mesh.position.copy(e.at);
      e.star.doom(doomedNow ? 1 : 0);
      e.star.size(inside ? 3 : (2 + 1.5 * e.growth) * crowd * Math.max(0.01, pop));
      e.glow = ease(e.glow, pointed === e || inside ? 1 : 0.5, 5, dt);
      e.star.bright(sealed() || inside === e ? 0 : e.glow * (0.42 + 0.58 * e.growth) * (inside ? 0.7 : Math.min(1, e.grown * 1.5)));
      const p = e.planet;
      if (!p) continue;
      p.group.visible = !sealed() && inside === e;
      if (!p.group.visible) continue;
      if (inside === e && !wormhole.inside()) e.open = Math.min(1, e.open + dt / 1.5);
      p.grow(e.growth);
      p.group.position.copy(e.at);
      p.group.scale.setScalar(Math.max(0.001, sizeOf(e.growth) * smooth(e.open)));
      p.update(time + e.world.seed * 100);
      p.skin(e.shown * e.open);
      if (doomedNow && doomed) {
        const twin = byId(doomed[0] === e.world.id ? doomed[1] : doomed[0]);
        if (twin) p.strain(0.3 + (calm ? 0 : Math.sin(time * 2.4) * 0.1), towards.subVectors(twin.home, e.home).normalize());
      } else p.strain(0, towards);
    }
    tree.uniforms.time.value = veil.uniforms.time.value = time;
    veil.uniforms.thick.value = ease(veil.uniforms.thick.value, focused || phase === "fusion" ? 0 : 1, 2.5, dt);
    const gap = veil.uniforms.gap.value;
    if (pointed) gap.set(pointed.at.x, pointed.at.y, pointed.at.z, gap.w);
    gap.w = ease(gap.w, pointed ? 0.9 : 0, 5, dt);
    dust.setHeight(high * renderer.getPixelRatio());
    tree.setHeight(high * renderer.getPixelRatio());
    norns.setHeight(high * renderer.getPixelRatio());
    dust.update(time, tree.uniforms.fade.value);

    if (beside) norns.middle(beside, mid);
    else mid.copy(focused ? focused.at : mid.set(0, whole.middle, 0));
    if (!grip && !focused && !beside && !calm) orbit.turn += dt * 0.022;
    orbit.yaw = ease(orbit.yaw, orbit.turn, 5, dt);
    orbit.pitch = ease(orbit.pitch, orbit.tilt, 5, dt);
    // Nobody is near an earth before the wormhole has let them out.
    if (!wormhole.inside()) orbit.dist = ease(orbit.dist, orbit.reach, inside ? 2.2 : 4, dt);
    const reach = orbit.dist * (tall ? (focused || beside ? 1.45 : Math.max(1, whole.wide / (0.85 * camera.aspect * whole.reach))) : 1);
    const round = Math.cos(orbit.pitch) * reach;
    eye.set(Math.sin(orbit.yaw) * round, Math.sin(orbit.pitch) * reach, Math.cos(orbit.yaw) * round).add(mid);
    look.copy(mid);
    if (roaming()) wander(dt);
    else if (walk) {
      eye.copy(walk.eye);
      look.copy(walk.look);
    }
    const outdoors = camera.position.z > hall.group.position.z - 1;
    hall.update(time, dt, !walk || walk.id !== "home" || (trip && !outdoors) ? 1 : 0, calm, walk, outdoors, camera.position);
    let rush = 0;
    if (trip) {
      // One waits in front of the door until there is room to pass.
      const wait = walk && walk.id !== "home" && outdoors && hall.opened() < 0.55;
      const before = trip.k;
      if (!wait) trip.k = Math.min(1, trip.k + dt / trip.seconds);
      const k = smooth(trip.k);
      if (trip.into) {
        rush = dive(trip, trip.into);
      } else if (trip.path) {
        trip.path.points.at(-1)!.copy(eye);
        trip.path.getPoint(lerp(trip.k, k, 0.6), eye);
        // Light runs up the vines as the visitor comes near.
        tree.uniforms.surge.value = trip.k * 2.1 - 0.75;
      } else if (trip.walk) trip.walk.getPointAt(Math.min(1, k), eye);
      else eye.lerpVectors(trip.from, eye, k);
      if (trip.slow) {
        // On foot: a step for each stretch of floor, and never faster than a brisk walk.
        const pace = clamp(((trip.walk?.getLength() ?? trip.from.distanceTo(walk?.eye ?? eye)) * (k - smooth(before))) / Math.max(dt, 0.001) / 3, 0, 1);
        walking = ease(walking, pace, 5, dt);
      }
      if (trip.into) {
        // The way is its own.
      } else if (trip.walk) {
        // Eyes on the way ahead, then on what the room is about.
        const long = trip.walk.getLength();
        trip.walk.getPointAt(Math.min(1, k + 5.5 / long), onward);
        onward.sub(eye);
        const flat = Math.hypot(onward.x, onward.z);
        if (flat > 1.5) ahead.set(onward.x / flat, (onward.y / flat) * 0.6, onward.z / flat);
        onward.copy(eye).addScaledVector(ahead, 12);
        turned.lerpVectors(towards.subVectors(trip.look, trip.from).setLength(12).add(eye), onward, smooth(Math.min(1, trip.k * 5)));
        look.lerpVectors(turned, look, smooth(clamp((k * long - long + 9) / 8, 0, 1)));
      } else look.lerpVectors(trip.look, look, smooth(Math.min(1, trip.k * 1.5)));
      if (!trip.into) rush = trip.slow ? 0 : Math.sin(trip.k * Math.PI) ** 2;
      if (trip.k === 1 && trip.into) {
        enter(trip.into);
        eye.copy(outward(inside!, orbit.dist, spot));
        look.copy(inside!.at);
        tree.group.visible = dust.group.visible = veil.mesh.visible = false;
      } else if (trip.k === 1) {
        trip = null;
        leaving = false;
        if (focused) sound.arrive();
        if (walk && walk.id !== "home") camera.position.copy(eye);
      }
    }
    else if (wormhole.inside()) rush = 0.7;
    else if (!roaming()) walking = ease(walking, 0, 5, dt);
    warp = ease(warp, rush, 9, dt);
    camera.position.copy(eye);
    centre.copy(look);
    camera.lookAt(look);
    if (walk && !calm) {
      // Someone's own eyes: they rise and fall with each step, and with each breath when standing.
      const was = Math.floor(stride);
      stride += dt * 1.75 * Math.min(1, walking * 2.2);
      if (Math.floor(stride) !== was && walking > 0.15) sound.step(was % 2 === 0);
      const amount = Math.min(1, walking * 1.6);
      camera.position.y += (Math.abs(Math.sin(stride * Math.PI)) - 0.5) * 0.085 * amount + Math.sin(time * 1.15) * 0.011;
      camera.translateX(Math.sin(stride * Math.PI) * 0.035 * amount);
      camera.rotateZ(-Math.sin(stride * Math.PI) * 0.0035 * amount);
    }
    lean.x = ease(lean.x, calm ? 0 : pointer.x, 2, dt);
    lean.y = ease(lean.y, calm ? 0 : pointer.y, 2, dt);
    if (walk) {
      // The pointer turns the head.
      camera.rotateY(-lean.x * (walk.id === "home" ? 0.1 : 0.2));
      camera.rotateX(lean.y * 0.1);
    }

    taken.length = 0;
    // The names of the pages first, then of the worlds, nearest first, as far as there is room.
    const about = roaming() && walk?.room === "control";
    for (const d of hall.desks()) sign(`@${d.id}`, d.at, about, false);
    sign("@projects", hall.window(), about, false);
    for (const stop of hall.all()) stop.marks.forEach((at, i) => sign(`@${stop.id}/${i}`, at, walk === stop && !trip && roam.near, true));
    const near = [...entries].sort((a, b) => a.at.distanceTo(eye) - b.at.distanceTo(eye));
    for (const e of near) {
      sign(e.world.id, e.at, e.want !== null && !focused && !beside && !walk && !trip, false);
    }
    for (const who of NORNS) sign(`norn:${who}`, norns.name(who, towards), norns.group.visible && !focused && !beside && !walk && !trip, false);
  }

  function drawCollision(dt: number, time: number) {
    if (running && !calm) {
      // They cannot touch before both of them are in sight.
      near = Math.min(collision.ready ? 1 : 0.995, near + dt / SECONDS_TO_IMPACT);
      const left = Math.ceil((1 - near) * SECONDS_TO_IMPACT);
      if (left !== clock) {
        clock = left;
        options.onClock(left);
        if (left < 15) sound.beat();
      }
      if (near >= 1) {
        running = false;
        phase = "smash";
        blowing = 0;
        blows = 0;
        struck = false;
        collision.end();
        collision.impacts.clear();
        options.onSmash();
      }
    }
    const smashing = phase === "smash";
    const held = (phase === "incursion" && !won) || smashing;
    if (smashing) {
      blowing += dt;
      const { hit, crash } = collision;
      flash = Math.max(flash, clamp((hit - WHITE.from) / (WHITE.full - WHITE.from), 0, 1) ** 1.4);
      if (hit > WHITE.over) {
        startFusion();
        return;
      }
      if (crash > 0 && blows < CRASHES.length && crash >= CRASHES[blows]) {
        blows++;
        shake = 1.1;
        split = 0.2;
        sound.crumble(0.6 + blows * 0.08);
      }
      if (hit >= 0 && !struck) {
        struck = true;
        collision.impacts.hit(time, collision.meet, 260, 1, collision.axis, 0.2);
        split = 0.5;
        shake = 2.4;
        sound.worlds(FREEZE);
      }
      // What is left of the shaking runs on while they tear each other up.
      if (struck) shake = Math.max(shake, 0.9 * Math.exp(-hit * 0.35));
    }
    doom = ease(doom, held ? 0.55 + near * 0.45 : 0, held ? 1.1 : 0.8, dt);
    sound.dread(held ? doom : 0);
    sky.uniforms.doom.value = 0;
    if (held && !calm && !smashing && time > nextStrike) {
      nextStrike = time + 1.2 + Math.random() * 2.8 * (1.2 - near);
      collision.strike();
    }
    shake = ease(shake, held && !calm ? 0.1 + near * 0.35 : 0, 1.5, dt);
    launch = then ? Math.min(1, launch + dt / 1.5) : 0;
    lean.x = ease(lean.x, calm ? 0 : pointer.x, 2, dt);
    lean.y = ease(lean.y, calm ? 0 : pointer.y, 2, dt);
    const from = collision.view;
    const pulled = collision.update({ time, dt, near, passed: rifts.filter((r) => r.closed).length, held, blowing: smashing ? blowing : 0, calm, tall, lean, launch, shake }, camera);
    if (collision.view !== from) {
      options.onView(VIEWS[collision.view]);
      if (!calm) flash = Math.max(flash, 0.5);
      sound.travel();
    }
    lens = collision.fov(tall);
    warp = Math.max(ease(warp, launch, 6, dt), pulled * 0.8);

    rifts.forEach((r, i) => {
      collision.tear(i, 60, tall, camera, r.mesh.position);
      r.mesh.quaternion.copy(camera.quaternion);
      r.mesh.scale.setScalar((tall ? 17 : 23) * (1 + near * 0.35));
      r.closing = r.closed ? Math.min(1, r.closing + dt / 0.9) : 0;
      r.open = ease(r.open, held && !smashing && !r.closed ? 1 : 0, r.closed ? 4 : 1.6, dt);
      r.uniforms.open.value = (r.open + (r.closing > 0 && r.closing < 1 ? Math.sin(r.closing * Math.PI) * 0.8 : 0)) * (1 - pulled);
      r.uniforms.shut.value = r.closed ? 1 : 0;
      r.uniforms.time.value = time;
      r.mesh.visible = r.uniforms.open.value > 0.01;
    });

    if (launch === 1 && then) {
      const go = then;
      then = null;
      launch = 0;
      flash = 1.3;
      go();
    }
  }
  /** The words of the openings, once the camera stands where it will stand in this frame. */
  function nameRifts() {
    const open = phase === "incursion" && !won;
    rifts.forEach((r, i) => pin(options.riftLabel(i), r.mesh.position, open && !r.closed && !map.visible, true));
  }

  /** Openings tear up all over the sky, and the earth of every star comes through and falls in on the others. */
  function startFusion() {
    toCity("fusion");
    map.visible = true;
    falling = calm ? FUSION_STILL : 0;
    part = -1;
    doom = 0;
    spaceImpacts.clear();
    const all = entries.map((e) => ({ world: e.world, planet: earth(e) }));
    for (const e of all) e.planet.grow(e.world.growth);
    for (const e of entries) {
      if (e.planet) e.planet.group.visible = false;
      e.star?.bright(0);
    }
    fusion.begin(all);
    flash = calm ? 0 : 1.2;
    warp = 0;
    wantGrade.set(0xffffff);
    grade.set(0xffffff);
  }
  function drawFusion(dt: number, time: number) {
    if (!calm) falling += dt;
    const blow = fusion.update(falling, time, camera, tall);
    if (blow) {
      shake = blow;
      sound.smash(blow * 0.55);
    }
    shake = ease(shake, 0.12, 2.5, dt);
    if (!calm) camera.position.addScaledVector(eye.set(Math.sin(time * 41), Math.sin(time * 53 + 2), Math.sin(time * 37 + 4)), shake * 0.5);
    spaceImpacts.update(time, camera);
    sky.uniforms.doom.value = clamp((falling - 3.2) / 6, 0, 0.85);
    sound.dread(Math.min(1, falling / 8));
    warp = ease(warp, clamp((falling - FUSION_SECONDS + 1.6) / 1.4, 0, 1), 5, dt);
    const now = FUSION_PARTS.findLastIndex((from) => falling >= from);
    if (now !== part) {
      part = now;
      options.onFusion(now);
    }
    if (falling >= FUSION_SECONDS) options.onBattle();
  }

  /** What the fight tells the scene, besides single blows. */
  const stance = { guarded: false, marked: false, lost: false, step: 0, side: 1 };
  function drawArena(dt: number, time: number) {
    // The fight goes on only while someone is there to fight it, and once he has risen.
    if (!calm && arena.state.rise > 0.75) options.onFight(dt);
    arena.update(time, dt, calm);
    const { state } = arena;
    sky.uniforms.doom.value = 0.9 * (1 - Math.min(1, state.fall));
    sound.dread(state.fallen ? 0 : 0.7 + state.charge * 0.3);
    lean.x = ease(lean.x, calm ? 0 : pointer.x, 2, dt);
    lean.y = ease(lean.y, calm ? 0 : pointer.y, 2, dt);
    shake = ease(shake, state.running ? 0.3 : state.hurt * 0.6 + (1 - state.rise) * 0.3 + state.charge * 0.12, 3, dt);
    const j = (n: number) => Math.sin(time * 31 * n + n * 9) * Math.sin(time * 17 * n) * shake * (calm ? 0 : 0.16);
    push = ease(push, state.running ? 1 : 0, 1.6, dt);
    jolt = Math.max(0, jolt - dt * 2.4);
    stance.step = Math.max(0, stance.step - dt / 0.62);
    // A step to the side and back, low at its widest.
    const aside = calm ? 0 : Math.sin(stance.step ** 0.7 * Math.PI) * stance.side;
    down = calm ? Number(stance.lost) : ease(down, stance.lost ? 1 : 0, 2, dt);
    camera.position.set(lean.x * 1.2 + j(1) + aside * 6.5, 3.1 + lean.y * 0.4 + j(1.3) - Math.abs(aside) * 0.7 - down * 2.1 - jolt * 0.3, 8.6 - push * 0.8 + jolt * 0.9);
    look.set(lean.x * 9 + aside * 5, (tall ? 37 : 43) + lean.y * 3 + down * 16 + jolt * 9, -150);
    camera.lookAt(look);
    camera.rotation.z += j(0.7) * 0.05 - aside * 0.09 + down * 0.16 + jolt * 0.05 * stance.side;
    camera.updateMatrixWorld();
    arms.update(camera, dt, time, { firing: state.running ? state.run + 0.01 : 0, guarded: stance.guarded, marked: stance.marked, lost: stance.lost, freed: Math.min(1, state.fall), lift: bench / high, calm });
    arms.group.visible = state.rise > 0.3;
    arena.hand.copy(arms.muzzle);
    warp = ease(warp, 0, 5, dt);
    const near = arena.places().map((p) => ({ ...p, d: p.at.distanceTo(camera.position) })).sort((a, b) => a.d - b.d);
    taken.length = 0;
    for (const p of near) {
      spot.copy(p.at).project(camera);
      const x = ((spot.x + 1) / 2) * wide;
      const y = ((1 - spot.y) / 2) * high;
      const middle = high < 540 || tall || y < 150 || y > high - bench - 40 || Math.abs(x / wide - 0.5) < 0.24;
      const clear = spot.z < 1 && !middle && !taken.some((t) => Math.abs(t.x - x) < 170 && Math.abs(t.y - y) < 34);
      const show = clear && taken.length < 5 && !stance.lost;
      if (show) taken.push({ x, y });
      pin(options.label(p.id), p.at, show);
    }
  }

  let time = 0;
  let last = performance.now();
  /** How long the latest frames took. The first ones after a pause do not count. */
  let took: number[] = [];
  let since = last;
  let skip = 20;
  let was = Infinity;
  let vain = 0;
  /** Trades sharpness for speed when frames come slowly. */
  function keepUp(t: number) {
    if (skip-- > 0) return void (since = t);
    took.push(t - since);
    since = t;
    // A slow device should not wait long for each step down.
    if (took.length < 45 && (took.length < 10 || took.reduce((a, b) => a + b) < 1200)) return;
    // The middle one, so that a single long wait does not count.
    const each = took.sort((a, b) => a - b)[took.length >> 1];
    took = [];
    // Some phones hold every page at 30 pictures a second. Giving up more would not help there.
    if (each > was * 0.93) vain++;
    was = each;
    if (each < (small ? 21 : 28) || vain > 2 || document.hidden) return;
    if (renderer.getPixelRatio() > 1) renderer.setPixelRatio(1);
    else if (!small && hall.simplify()) return;
    else if (renderer.getPixelRatio() > 0.75) renderer.setPixelRatio(0.75);
    else if (bloom.enabled) bloom.enabled = false;
    else if (renderer.getPixelRatio() > 0.55) renderer.setPixelRatio(0.55);
    else return;
    skip = 4;
    resize();
  }

  function frame(t: number) {
    // The first frame can carry a time from before the scene was built.
    const dt = clamp((t - last) / 1000, 0, 0.1);
    last = t;
    if (!calm) time += dt;
    const outside = map.visible;
    arena.group.visible = phase === "battle";
    sky.uniforms.crash.value = Number(phase === "battle");
    const colliding = !outside && phase !== "battle";
    collision.group.visible = colliding;
    const inSpace = colliding && collision.view === 2;
    sky.uniforms.ground.value = outside || inSpace ? 0 : 1;
    const fusing = phase === "fusion";
    fusion.group.visible = fusing;
    const shown = !fusing && !sealed() && !inside;
    tree.group.visible = shown;
    dust.group.visible = veil.mesh.visible = shown;
    // Seen from indoors, the dust stays outside the walls.
    veil.mesh.material.depthTest = !!walk || leaving;
    hall.group.visible = !fusing && (!!walk || leaving);
    norns.update(time, dt, camera.position, shown && outside, calm);
    // The music knows where the visitor is.
    if (fusing) sound.play("fusion", clamp(falling / FUSION_SECONDS, 0, 1));
    else if (phase === "battle") sound.play(arena.state.fallen ? "tree" : "battle", arena.state.charge);
    else if (outside && !walk && !leaving) sound.play("tree");
    // A soft tune of the seventies plays from behind the door to the control room.
    else if (outside && walk && walk.room !== "control") sound.play("lounge", hall.opened());
    else if (outside || phase === "city") sound.play("hall");
    else sound.play(won ? "tree" : inSpace ? "space" : "city", near);
    if (fusing) drawFusion(dt, time);
    else if (outside) {
      sky.uniforms.doom.value = 0;
      drawMap(dt, time);
    } else if (phase === "battle") drawArena(dt, time);
    else drawCollision(dt, time);

    // Words stand on the left, so a world stands to the right of them; on a phone, above.
    const words = focused || beside || (walk && (walk.id === "home" || (roam.near && !ROOMS.includes(walk.id as PageId))));
    shift.x = ease(shift.x, words && !tall ? 0.17 : 0, 2.5, dt);
    shift.y = ease(shift.y, words && tall && walk?.id !== "home" ? 0.2 : keeper && outside && !words && !walk && !fusing ? 0.05 : 0, 2.5, dt);
    camera.fov = (collision.group.visible ? lens : tall ? 62 : 46) + warp * 34;
    if (wormhole.update(time, dt, wide / high, shift.x * 2, shift.y * 2)) sound.arrive();
    camera.setViewOffset(wide, high, -shift.x * wide, shift.y * high, wide, high);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    if (collision.group.visible) nameRifts();
    const alone = outside || fusing || inSpace;
    sky.uniforms.dark.value = calm ? Number(alone) : ease(sky.uniforms.dark.value, alone ? 1 : 0, 4, dt);
    sky.uniforms.lamp.value.set(0, whole.middle, 0).sub(camera.position).normalize();
    // In the cut scene nothing round may be mistaken for one of the portals.
    sky.update(time, dt, warp, camera, !fusing && !inSpace);
    // Between the two cities there is no sky.
    sky.group.visible = !colliding || collision.view !== 1;

    flash = Math.max(0, flash - dt * 0.9);
    split = Math.max(0, split - dt * 1.9);
    grade.lerp(wantGrade, 1 - Math.exp(-5 * dt));
    const u = last_.uniforms;
    // Inside a wormhole the picture stays sharp, so its fine threads can be seen.
    u.warp.value = warp * (wormhole.mesh.visible ? 0.2 : 1);
    // Black and amber at the door and in the battle. The rooms and the open sky keep their own colours.
    const mood = walk ? (walk.id === "home" ? 0.3 : CONTROL.includes(walk.id) ? 0.06 : 0.05) : phase === "battle" ? 0.04 : outside ? 0.05 : 0.14;
    noir = calm ? mood : ease(noir, mood, 2, dt);
    u.noir.value = noir;
    u.flash.value = Math.min(1, flash) ** 1.5;
    u.split.value = split;
    u.time.value = time % 97;
    u.grade.value.copy(grade);
    // The windows and fires of the collision are bright enough to need far less glow.
    bloom.strength = inSpace ? 0.08 : colliding ? 0.13 : fusing ? 0.16 : walk && walk.id !== "home" ? 0.24 : 0.55;
    bloom.threshold = colliding || fusing ? 1.1 : 0.72;
    // Deep in the wormhole the rest of space is hidden, so it is not drawn.
    if (wormhole.covers()) camera.layers.set(1);
    composer.render(dt);
    camera.layers.set(0);
    keepUp(t);
  }

  let failed = false;
  function fail(reason: unknown) {
    if (failed) return;
    failed = true;
    console.error("The 3D scene stopped:", reason);
    renderer.setAnimationLoop(null);
    options.onFail();
  }
  const onLost = () => fail("the graphics context was lost");
  canvas.addEventListener("webglcontextlost", onLost);
  const loop = (t: number) => {
    try {
      frame(t);
    } catch (error) {
      fail(error);
    }
  };

  let warming = true;
  /**
   * Draws a little of everything before the visitor comes in. Otherwise the shaders
   * of the cut scene and the fight are built when those start, and the picture freezes.
   */
  async function warm() {
    const next = () => new Promise((done) => setTimeout(done));
    // The lamp needs its first shadow before anything can be lit by it.
    hall.update(0, 0, 0, calm, hall.get("home"), true, camera.position);
    renderer.setRenderTarget(composer.readBuffer);
    const built = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    await built;
    // The cut scene shows every earth at once, so all of them are painted now.
    for (const e of entries) {
      await next();
      if (failed) return;
      earth(e);
    }
    const corner = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType });
    const parts: THREE.Object3D[] = [sky.group, wormhole.mesh, ...collision.views, arena.group, fusion.group, tree.group, dust.group, veil.mesh, hall.group];
    for (const part of parts) {
      await next();
      if (failed) break;
      const seen = new Map<THREE.Object3D, [boolean, boolean]>();
      const show = (o: THREE.Object3D, visible: boolean) => {
        if (!seen.has(o)) seen.set(o, [o.visible, o.frustumCulled]);
        o.visible = visible;
        o.frustumCulled = false;
      };
      for (const o of [...scene.children, ...map.children]) if (!(o instanceof THREE.Light)) show(o, false);
      part.traverse((o) => show(o, !("getRenderTarget" in o)));
      part.traverseAncestors((o) => o !== scene && show(o, true));
      renderer.setRenderTarget(corner);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      seen.forEach(([visible, culled], o) => Object.assign(o, { visible, frustumCulled: culled }));
    }
    corner.dispose();
    warming = false;
    // They come a little later: nobody has to wait for them at the door.
    norns.load((made) => renderer.compileAsync(made, camera, scene)).catch((error) => console.warn("The Norns stay away:", error));
  }

  function toMap() {
    for (const e of entries) {
      e.at.copy(e.home);
      if (!e.planet) continue;
      e.planet.group.position.copy(e.home);
      e.planet.group.visible = false;
      e.planet.strain(0, towards);
    }
    map.visible = true;
    phase = "map";
    focused = null;
    beside = null;
    inside = null;
    walk = null;
    leaving = false;
    then = null;
    doom = 0;
    trip = null;
    wormhole.stop();
    sound.dread(0);
    Object.assign(orbit, { yaw: -0.1, turn: 0.2, pitch: 0.5, tilt: 0.16, dist: calm ? whole.reach : 210, reach: whole.reach });
  }
  function toCity(next: Phase) {
    trip = null;
    wormhole.stop();
    then = null;
    focused?.planet?.sharpen(false);
    focused = null;
    inside = null;
    walk = null;
    leaving = false;
    map.visible = false;
    for (const e of entries) pin(options.label(e.world.id), e.home, false);
    for (const who of NORNS) pin(options.label(`norn:${who}`), camera.position, false);
    beside = null;
    taken.length = 0;
    phase = next;
    canvas.style.cursor = "";
  }

  /** Up from the collision through the clouds; from anywhere else, at once. */
  function leaveFor(go: () => void) {
    if (!calm && (phase === "city" || phase === "incursion")) {
      then = go;
      sound.travel();
      return;
    }
    grade.set(0xffffff);
    flash = calm ? 0 : 1;
    go();
  }

  return {
    warm,
    setUniverses,
    setPair,
    /** Out to all the worlds. */
    enterMap() {
      wantGrade.set(0xffffff);
      if (map.visible && phase !== "fusion") return focused || walk ? goTo(null) : undefined;
      leaveFor(toMap);
    },
    /** To a page: a room of the facility, the control room, or a desk in it. */
    visitPlace(id: string) {
      wantGrade.set(0xffffff);
      if (map.visible && phase !== "fusion") return goTo(null, id);
      leaveFor(() => {
        toMap();
        goTo(null, id);
      });
    },
    /** The displays in the rooms, how many lights each carries, and what the monitors show. Set it before the universes. */
    setDisplays(pages: string[], value: Counts, figures: Reading[], written: Papers) {
      papers = written;
      readings = figures;
      displays = pages;
      counts = value;
    },
    setVisitors: (value: Visitors | null) => hall.setVisitors(value),
    visit(id: string) {
      const entry = byId(id);
      if (!entry) return;
      if (!map.visible || phase === "fusion") toMap();
      goTo(entry);
    },
    overview: () => goTo(null),
    /** To one of the Norns. */
    meet(who: Who) {
      if (!map.visible || phase === "fusion") toMap();
      meet(who);
    },
    /** Who of them works. A visitor who is with one flies along. */
    setNorns(awake: Awake) {
      const moved = beside && norns.awake(beside) !== awake[beside] ? beside : null;
      norns.set(awake, calm);
      if (moved) meet(moved);
    },
    /** Shows the tree at another moment: how grown each world was, or null where it did not exist. Without a function, today. */
    replay(at: ((w: Universe) => number | null) | null) {
      replaying = !!at;
      for (const e of entries) e.want = at ? at(e.world) : e.world.growth;
      norns.show(!!keeper && (!at || at(keeper) !== null));
    },
    /** In front of the door. */
    toDoor() {
      won = false;
      wantGrade.set(0xffffff);
      if (map.visible && phase !== "fusion") return walk?.id === "home" ? undefined : goTo(null, "home");
      const first = time === 0;
      toCity("city");
      toMap();
      goTo(null, "home");
      if (first) flash = 0;
    },
    incursion() {
      toCity("incursion");
      won = false;
      near = calm ? 0.45 : 0;
      collision.begin();
      clock = -1;
      running = true;
      nextStrike = time + 2;
      for (const r of rifts) Object.assign(r, { closed: false, closing: 0, open: 0 });
      flash = calm ? 0 : 1;
      split = calm ? 0 : 0.7;
      sound.slam();
    },
    /** Nobody stops it. */
    collide() {
      if (calm) startFusion();
      else near = Math.max(near, 0.95);
    },
    /** One check passes: its rift closes and the worlds give a little. */
    seal(i: number) {
      if (rifts[i].closed) return;
      rifts[i].closed = true;
      near = Math.max(0, near - 0.16);
      if (!calm) shake = 0.8;
      sound.seal(rifts.filter((r) => r.closed).length);
      if (rifts.every((r) => r.closed)) {
        running = false;
        won = true;
        flash = calm ? 0 : 0.9;
      }
    },
    /** The ground made of every project, where the ruler waits. */
    battle() {
      toCity("battle");
      wantGrade.set(0xffffff);
      arena.begin(calm);
      Object.assign(stance, { guarded: false, marked: false, lost: false, step: 0 });
      push = jolt = down = 0;
      flash = calm ? 0 : 1.2;
      sound.slam();
    },
    /** Everything that can happen in the fight, for the eye and the ear. */
    fight: {
      /** How many pixels at the bottom are taken by the moves, so that the hands stay above them. */
      bench: (pixels: number) => void (bench = pixels),
      fire(tint: string, seconds: number) {
        arms.tint(tint);
        arena.fire(tint, seconds);
        sound.shot(seconds);
      },
      hit(left: number, damage: number) {
        arena.hit(left, clamp(damage / 260, 0.25, 1));
        if (damage > 80) arms.kick();
        sound.smash(clamp(damage / 420, 0.12, 0.8));
        if (calm) return;
        flash = Math.max(flash, damage > 300 ? 0.34 : damage > 150 ? 0.24 : 0);
        split = Math.max(split, damage > 150 ? 0.3 : 0);
      },
      tool(tint: string) {
        arms.tint(tint);
        arms.flourish();
        sound.seal(2);
      },
      stance: (guarded: boolean, marked: boolean) => void Object.assign(stance, { guarded, marked }),
      charge: (act: ActId | null, k: number) => arena.charge(act, k),
      stopped() {
        arena.burst();
        sound.seal(4);
      },
      dodge() {
        stance.side = -stance.side;
        stance.step = 1;
        sound.step(stance.side > 0);
      },
      throw: () => arena.throw(),
      heal: (left: number) => arena.heal(left),
      blocked() {
        arms.crack();
        jolt = calm ? 0 : 0.35;
        sound.seal(0);
      },
      struck(damage: number) {
        jolt = calm ? 0 : clamp(damage / 40, 0.3, 1);
        split = calm ? 0 : clamp(damage / 45, 0.2, 0.9);
        sound.smash(clamp(damage / 50, 0.25, 1));
      },
      won() {
        arena.free();
        sound.end();
        flash = calm ? 0 : 0.8;
        split = calm ? 0 : 0.8;
      },
      lost() {
        arena.win();
        stance.lost = true;
        sound.slam();
      },
    },
    /** From between the roots, looking up, back to the whole tree. */
    plantAgain() {
      toMap();
      wantGrade.set(0xffffff);
      flash = calm ? 0 : 1;
      if (calm) return;
      Object.assign(orbit, { yaw: -0.35, turn: 0.5, pitch: 0.05, tilt: 0.24 });
      trip = { from: new THREE.Vector3(tall ? 3 : 9, GROUND + 4, tall ? 26 : 21), look: new THREE.Vector3(0, GROUND + 19, 0), k: 0, seconds: 7, slow: true };
      sound.born();
    },
    /** Calm: nothing moves until the visitor moves it. */
    setCalm: (value: boolean) => void (calm = value),
    setSound: sound.setOn,
    /** The stick of a touch screen, from -1 to 1 either way. */
    setStick: (x: number, y: number) => void Object.assign(stick, { x, y }),
    stepBack: sound.stepBack,
    pause(value: boolean) {
      if (failed) return;
      last = performance.now();
      took = [];
      skip = 20;
      renderer.setAnimationLoop(value || warming ? null : loop);
    },
    dispose() {
      failed = true;
      renderer.setAnimationLoop(null);
      canvas.removeEventListener("webglcontextlost", onLost);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", letGo);
      sound.stop();
      for (const e of entries) {
        e.planet?.dispose();
        e.star.dispose();
      }
      tree.dispose();
      norns.dispose();
      dust.dispose();
      veil.dispose();
      hall.dispose();
      arena.dispose();
      collision.dispose();
      spaceImpacts.dispose();
      fusion.dispose();
      sky.dispose();
      wormhole.dispose();
      baker.dispose();
      composer.dispose();
      bloom.dispose();
      renderer.dispose();
    },
  };
}

export type World = ReturnType<typeof createWorld>;
