import * as THREE from "three";
import type { createBaker } from "../planets";
import { createEarth, type Earth } from "./earths";
import { ROOF, createRoof } from "./roof";
import { FREEZE, MEET, createSpace } from "./space";
import { createStreet } from "./street";

const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** The three views of one collision, in the order in which the visitor sees them. */
export const VIEWS = ["street", "roof", "space"] as const;
/** The countdown, and the tests that have passed, each open the next view. */
const BY_TIME = [0.45];
const BY_TESTS = [2, 4];
/** Seconds from one view to the next. */
const PULL = 1.9;
/** The crash of the two cities, and how long both earths fall towards each other after it. */
const CRASH = 4.4;
const FALL = 1.1;
/** Seconds of the smash before everything turns white, and how long that takes. */
export const WHITE = { from: 4.9, full: 5.9, over: 6.3 };

interface Shot {
  at: [number, number, number];
  look: [number, number, number];
  fov: number;
  roll: number;
}
const SHOTS: Record<"wide" | "tall", Shot[]> = {
  wide: [
    { at: [0.7, 1.62, 1.5], look: [0.9, 32.5, -98.5], fov: 74, roll: 0.02 },
    { at: [0, ROOF, 1.6], look: [-6, ROOF + 25, -98], fov: 78, roll: 0.03 },
    { at: [-78, 2, 142], look: [4, -6, -10], fov: 66, roll: 0.1 },
  ],
  tall: [
    { at: [0.7, 1.62, 1.5], look: [0.9, 36, -98.5], fov: 84, roll: 0.01 },
    { at: [0, ROOF, 1.6], look: [-4, ROOF + 20, -98], fov: 88, roll: 0.02 },
    { at: [-62, 8, 205], look: [4, -8, -10], fov: 74, roll: 0.35 },
  ],
};
/** Where each opening tears up, across and up the picture, clear of the words. */
const TEARS = {
  wide: [[-0.5, 0.42], [-0.16, 0.66], [0.27, 0.48], [0.7, 0.24], [0.46, -0.04]],
  tall: [[-0.42, 0.58], [0.42, 0.5], [-0.36, 0.28], [0.4, 0.14], [-0.12, 0]],
} as const;

export function createCollision(baker: ReturnType<typeof createBaker>, small: boolean) {
  const group = new THREE.Group();
  const power = { value: 1 };
  const earths: [Earth, Earth] = [createEarth(baker, 12.4, small), createEarth(baker, 3.7, small)];
  const street = createStreet(earths[1], power, small);
  const roof = createRoof(power, small);
  const space = createSpace(earths, small);
  const views = [street.group, roof.group, space.group];
  group.add(...views, ...earths.map((e) => e.group));

  let view = 0;
  let goal = 0;
  /** From 0 to 1 on the way to the next view. */
  let pull = 1;
  let strength = 0;
  /** Where the end began: in the city, whose towers break first, or in space. */
  let lead = 0;
  let hit = -1;
  const look = new THREE.Vector3();
  const up = new THREE.Vector3();

  return {
    group,
    views,
    power,
    impacts: space.impacts,
    axis: space.axis,
    meet: MEET,
    get view() {
      return view;
    },
    /** True when the visitor stands where the two worlds can be seen to hit each other. */
    get ready() {
      return view > 0 && pull === 1;
    },
    begin(first = 0) {
      view = goal = first;
      pull = 1;
      strength = 0;
      hit = -1;
    },
    /** Time is up. */
    end() {
      lead = view === 2 ? 0.2 : CRASH;
      hit = -lead - FALL;
    },
    /** Seconds since the two earths touched; negative before. */
    get hit() {
      return hit;
    },
    /** Seconds into the crash of the two cities, or -1. */
    get crash() {
      return view === 1 && lead === CRASH && hit > -CRASH - FALL ? hit + CRASH + FALL : -1;
    },
    /** Shows the lightning that the visitor hears. */
    strike: () => void (view === 1 && roof.strike()),
    /**
     * One moment. Returns how hard the visitor is pulled along, from 0 to 1.
     * `held` is false once the worlds let go of each other.
     */
    update(s: { time: number; dt: number; near: number; passed: number; held: boolean; blowing: number; calm: boolean; tall: boolean; lean: { x: number; y: number }; launch: number; shake: number }, camera: THREE.PerspectiveCamera) {
      const { time, dt, near, calm } = s;
      const ending = s.blowing > 0;
      if (ending) hit = s.blowing - lead - FALL;
      if (s.held) {
        const next = Math.max(calm ? 0 : BY_TIME.filter((t) => near >= t).length, BY_TESTS.filter((t) => s.passed >= t).length, ending && hit > -FALL - PULL * 0.5 ? 2 : 0);
        if (next > goal && pull === 1) {
          goal = next;
          pull = 0;
        }
      }
      if (pull < 1) {
        pull = calm ? 1 : Math.min(1, pull + dt / PULL);
        if (pull > 0.5) view = goal;
      }
      strength = calm ? Number(s.held) : lerp(strength, s.held ? 1 : 0, 1 - Math.exp(-dt * (s.held ? 1.4 : 0.9)));
      views.forEach((v, i) => (v.visible = i === view));
      earths[0].group.visible = view === 2;
      earths[1].group.visible = view !== 1;

      const shots = SHOTS[s.tall ? "tall" : "wide"];
      const shot = shots[view];
      // Away from one view faster and faster, and into the next slower and slower
      const leave = pull < 0.5 ? smoothstep(pull, 0.05, 0.5) ** 2 : 0;
      const arrive = pull >= 0.5 ? (1 - smoothstep(pull, 0.5, 1)) ** 2 : 0;
      const away = leave - arrive;
      const j = (n: number) => Math.sin(time * 31 * n + n * 9) * Math.sin(time * 17 * n) * s.shake * (view === 2 ? 1.1 : 0.12);
      const scale = view === 2 ? 9 : view === 1 ? 1.3 : 0.5;
      const rise = [70, 60, 0][view];
      const drift = calm ? 0 : time;
      camera.position.set(
        shot.at[0] + s.lean.x * scale + j(1) + (view === 0 ? Math.sin(drift * 0.4) * 0.12 : 0),
        shot.at[1] + s.lean.y * scale * 0.4 + j(1.3) + Math.max(0, away) * rise + Math.min(0, away) * (view === 1 ? 120 : 0) + Math.sin(drift * 0.7) * (view ? 0.1 : 0.03),
        shot.at[2] - (view === 0 ? smoothstep(near, 0, 0.4) * 2.2 : view === 1 ? Math.sqrt(arrive) * 32 : 0),
      );
      look.set(...shot.look);
      // Out of the sky backwards, until both earths are in the picture
      if (view === 2) {
        const back = hit > 0 ? 430 * smoothstep(hit, 0, 5) ** 0.85 : 0;
        camera.position.addScaledVector(up.subVectors(camera.position, MEET).normalize(), arrive * -95 - smoothstep(near, 0.7, 1) * 14 + 30 * smoothstep(hit, -FALL, 0) + back);
        if (hit > FREEZE) camera.position.applyAxisAngle(THREE.Object3D.DEFAULT_UP, (hit - FREEZE) * 0.035);
      }
      look.y += Math.max(0, away) * 260 + s.launch ** 3 * 900;
      camera.position.y += s.launch ** 3 * 160;
      camera.up.set(0, 1, 0);
      camera.lookAt(look);
      camera.rotateZ(shot.roll * (view === 2 ? 1 + arrive * 5 : 1) + j(0.7) * 0.01);

      power.value = s.blowing > 0 ? 0.3 : s.held ? 0.6 + 0.4 * Math.max(0, Math.sin(time * 1.7)) * (1 - near) : lerp(1, power.value, Math.exp(-dt * 2));
      if (view === 0) street.update(time, near, strength);
      else if (view === 1) roof.update(time, near, strength, ending ? hit + CRASH + FALL : -1);
      else {
        // They wait at a distance until the clock runs out, then fall.
        const open = lerp(62, 26, clamp((near - 0.3) / 0.7, 0, 1)) + (1 - strength) * 60;
        const fall = clamp((hit + FALL) / FALL, 0, 1);
        space.update(time, ending ? open * (1 - fall * fall) : open, ending ? hit : -1, strength, camera);
      }
      return Math.max(leave, arrive);
    },
    fov: (tall: boolean) => SHOTS[tall ? "tall" : "wide"][view].fov,
    /** Where opening `i` stands, `far` in front of the visitor. It stays there when they lean. */
    tear(i: number, far: number, tall: boolean, camera: THREE.PerspectiveCamera, to: THREE.Vector3) {
      const [x, y] = TEARS[tall ? "tall" : "wide"][i];
      const high = Math.tan((camera.fov * Math.PI) / 360) * far;
      return to.set(x * high * camera.aspect, y * high, -far).applyQuaternion(camera.quaternion).add(camera.position);
    },
    /** Sizes that depend on the height of the picture in pixels. */
    resize(high: number) {
      street.haloUniforms.high.value = high / 2;
      space.resize(high);
    },
    dispose() {
      street.dispose();
      roof.dispose();
      space.dispose();
      earths.forEach((e) => e.dispose());
    },
  };
}

export { FREEZE } from "./space";
