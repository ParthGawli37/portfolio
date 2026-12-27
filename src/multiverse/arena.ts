import * as THREE from "three";
import { disposeAll } from "./dispose";
import { createLord } from "./lord";
import { NOISE, NOISE_UNIFORMS } from "./noise";
import type { Universe } from "./universes";

const HAZE = new THREE.Color(0x0a1a2b);

/** Where each project's piece of ground lies in the patchwork, nearest first. */
function plots(total: number) {
  return Array.from({ length: total }, (_, i) => {
    const a = i * 2.39996 + 0.5;
    const r = Math.sqrt((i + 0.6) / total);
    return new THREE.Vector2(Math.cos(a) * r * 125, -78 + Math.sin(a) * r * 92);
  });
}
const drop = (x: number, z: number) => -(x * x + z * z) * 0.0003;

/** One ground stitched out of pieces of every project, and the ruler who did it. */
export function createArena(small: boolean, lite = false) {
  const group = new THREE.Group();
  const uniforms = {
    ...NOISE_UNIFORMS,
    time: { value: 0 },
    haze: { value: HAZE },
    /** 0 while the ruler holds it, 1 once it is free again. */
    freed: { value: 0 },
  };
  const ground = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      attribute vec3 low; attribute vec3 high; attribute vec3 glow; attribute vec2 seam;
      varying vec3 a; varying vec3 b; varying vec3 c; varying vec2 edge; varying vec3 n; varying vec3 spot; varying float down;
      void main() {
        a = low; b = high; c = glow; edge = seam; down = position.y;
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        n = normalize(mat3(instanceMatrix) * normal);
        spot = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      varying vec3 a; varying vec3 b; varying vec3 c; varying vec2 edge; varying vec3 n; varying vec3 spot; varying float down;
      uniform float time; uniform vec3 haze; uniform float freed;
      ${NOISE}
      void main() {
        float far = distance(spot, cameraPosition);
        float top = step(0.5, n.y);
        float grain = ${lite ? "noise(spot * 0.8)" : "noise(spot * 0.55) * 0.6 + noise(spot * 2.3) * 0.4"};
        vec3 base = mix(a, b, smoothstep(0.3, 0.8, grain) * top);
        // Under him the worlds have lost most of their colour.
        base = mix(vec3(dot(base, vec3(0.33))), base, 0.4 + 0.6 * freed) * mix(0.6, 1.0, freed);
        vec3 key = mix(vec3(0.3, 0.45, 0.66), vec3(1.0, 0.85, 0.6) * 1.5, freed);
        vec3 lit = base * (0.07 + key * max(0.0, dot(normalize(n), normalize(vec3(0.15, 0.75, -0.65)))) * 1.1);
        // Where two projects were forced together the seam still burns.
        float pulse = 0.6 + 0.4 * sin(time * 1.3 + spot.x * 0.12 + spot.z * 0.09);
        vec3 burn = mix(vec3(1.0, 0.1, 0.04), c, freed);
        lit += burn * edge.x * (1.0 - top) * smoothstep(-0.16, 0.0, down) * 2.6 * pulse;
        ${lite ? "" : "lit += c * smoothstep(0.72, 0.8, noise(spot * 1.1 + 7.0)) * top * 0.35;"}
        gl_FragColor = vec4(mix(lit, mix(haze, vec3(0.12, 0.14, 0.3), freed), 1.0 - exp(-far * 0.0034)), 1.0);
      }`,
  });
  const tile = new THREE.CylinderGeometry(1, 0.96, 1, 6).translate(0, -0.5, 0);
  // The six corners at the end of the list are the undersides, which nobody sees.
  if (lite) tile.setIndex([...tile.getIndex()!.array].slice(0, -18));
  const spire = new THREE.CylinderGeometry(0.12, 1, 1, 5).translate(0, 0.5, 0);
  let made: THREE.InstancedMesh[] = [];
  let places: { id: string; at: THREE.Vector3 }[] = [];
  let stitched = "";

  function setWorlds(all: Universe[]) {
    const worlds = all.filter((w) => w.born);
    const key = worlds.map((w) => w.id).join();
    if (key === stitched || !worlds.length) return;
    stitched = key;
    for (const m of made) {
      group.remove(m);
      m.geometry.dispose();
    }
    const centres = plots(worlds.length);
    const size = lite ? 5.2 : small ? 4.4 : 3.2;
    const spots: { x: number; z: number; own: number; border: number }[] = [];
    for (let row = -4; row * size * 1.5 < 210; row++)
      for (let col = -Math.ceil(130 / size / 1.732); col * size * 1.732 < 130; col++) {
        const x = (col + (row & 1) / 2) * size * 1.732;
        const z = 8 - row * size * 1.5;
        let [first, second, own] = [Infinity, Infinity, 0];
        centres.forEach((c, i) => {
          const d = Math.hypot(c.x - x, c.y - z);
          if (d < first) [second, first, own] = [first, d, i];
          else if (d < second) second = d;
        });
        spots.push({ x, z, own, border: Math.max(0, 1 - (second - first) / (size * 2.4)) });
      }
    const spires = spots.filter((s, i) => s.border < 0.1 && ((i * 7919) % 100) / 100 < 0.3 && Math.hypot(s.x, s.z) > 46);
    const m4 = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const build = (shape: THREE.BufferGeometry, list: typeof spots, place: (s: (typeof spots)[number], i: number) => THREE.Matrix4) => {
      const g = shape.clone();
      const mesh = new THREE.InstancedMesh(g, ground, list.length);
      const looks = [0, 1, 2].map(() => new Float32Array(list.length * 3));
      const seams = new Float32Array(list.length * 2);
      const colors = worlds.map((w) => [w.colors[1], w.colors[2], w.colors[3]].map((c) => new THREE.Color(c).offsetHSL((w.seed - 0.5) * 0.12, 0, 0)));
      list.forEach((s, i) => {
        mesh.setMatrixAt(i, place(s, i));
        colors[s.own].forEach((c, k) => c.toArray(looks[k], i * 3));
        seams.set([s.border, 0], i * 2);
      });
      ["low", "high", "glow"].forEach((name, k) => g.setAttribute(name, new THREE.InstancedBufferAttribute(looks[k], 3)));
      g.setAttribute("seam", new THREE.InstancedBufferAttribute(seams, 2));
      mesh.frustumCulled = false;
      group.add(mesh);
      return mesh;
    };
    const step = (s: (typeof spots)[number]) => {
      const w = worlds[s.own];
      const near = Math.min(1, Math.hypot(s.x, s.z) / 26);
      return drop(s.x, s.z) + (((w.seed * 53) % 1) * 7 - 3 + Math.sin(s.x * 0.31 + w.seed * 30) * Math.cos(s.z * 0.27) * 1.6 - s.border * 2.2) * near * near;
    };
    made = [
      build(tile, spots, (s) => m4.compose(new THREE.Vector3(s.x, step(s), s.z), turn.identity(), new THREE.Vector3(size * 0.97, 26, size * 0.97))),
      build(spire, spires, (s, i) => {
        const w = worlds[s.own];
        const tall = 2 + ((i * 37) % 11) * (0.4 + w.seed * 1.3);
        turn.setFromEuler(new THREE.Euler(((i % 5) - 2) * 0.12, i, ((i % 7) - 3) * 0.1));
        return m4.compose(new THREE.Vector3(s.x, step(s), s.z), turn, new THREE.Vector3(0.7 + w.seed, tall, 0.7 + w.seed));
      }),
    ];
    places = worlds.map((w, i) => ({ id: w.id, at: new THREE.Vector3(centres[i].x, drop(centres[i].x, centres[i].y) + 5, centres[i].y) }));
  }

  const boss = new THREE.Group();
  boss.position.set(0, -30, -150);
  group.add(boss);
  const lord = createLord(small, lite);
  lord.uniforms.haze = uniforms.haze;
  lord.group.position.y = 45;
  lord.group.scale.setScalar(15);
  boss.add(lord.group);

  // What a test suite looks like when it runs at him.
  const beamUniforms = { ...NOISE_UNIFORMS, time: uniforms.time, run: { value: 0 }, tint: { value: new THREE.Color(0x7fe8ff) } };
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).rotateX(Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: beamUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 at; void main() { at = vec2(uv.x, position.z + 0.5); float wide = mix(0.05, 3.4, 1.0 - at.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy * wide, position.z, 1.0); }`,
      fragmentShader: `varying vec2 at; uniform float time; uniform float run; uniform vec3 tint; ${NOISE}
        void main() {
          float along = 1.0 - at.y;
          float strands = smoothstep(0.45, 0.8, noise(vec3(at.x * 26.0, along * 7.0 - time * 9.0, 1.0)));
          gl_FragColor = vec4(mix(tint * tint, vec3(1.0), 0.06 + 0.3 * strands * strands) * (0.2 + strands * 1.5) * step(along, run * 1.2) * smoothstep(1.05, 0.9, run * 0.5 + 0.5 * step(1.0, run)), 1.0);
        }`,
    }),
  );
  beam.frustumCulled = false;
  group.add(beam);
  /** Where the ray leaves from: the palm of the visitor. */
  const hand = new THREE.Vector3(0.4, 2.6, 7);
  const target = new THREE.Vector3();

  // What he throws: broken light that grows between his hands and then comes straight at the visitor.
  const orbUniforms = { ...NOISE_UNIFORMS, time: uniforms.time, power: { value: 0 }, tint: { value: new THREE.Color(0xff3a1c) } };
  const orb = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: orbUniforms,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 at; void main() { at = position.xy; vec4 v = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); v.xy += position.xy * length(modelViewMatrix[0].xyz); gl_Position = projectionMatrix * v; }`,
      fragmentShader: `varying vec2 at; uniform float time; uniform float power; uniform vec3 tint; ${NOISE}
        void main() {
          float r = length(at);
          if (r > 1.0) discard;
          float a = atan(at.y, at.x);
          float torn = noise(vec3(cos(a) * 2.2, sin(a) * 2.2, r * 3.0 - time * 2.4));
          float ball = smoothstep(0.42 + torn * 0.2, 0.1, r);
          float arcs = smoothstep(0.045, 0.0, abs(noise(vec3(at * 3.4, time * 1.7)) - 0.5)) * smoothstep(1.0, 0.25, r);
          gl_FragColor = vec4((mix(tint, vec3(1.0, 0.86, 0.6), ball * ball) * (ball * 1.5 + arcs) + tint * exp(-r * 4.0) * 0.7) * power * smoothstep(1.0, 0.8, r), 1.0);
        }`,
    }),
  );
  orb.frustumCulled = false;
  orb.renderOrder = 3;
  group.add(orb);
  let lean = 0;
  const spare = new THREE.Vector3();
  const TINTS = { build: 0xff5a26, rollback: 0xc04bff, outage: 0xff1f2e };

  const state = {
    /** What is left of him, 0 to 1. */
    left: 1,
    run: 0,
    running: false,
    seconds: 1,
    hurt: 0,
    side: 1,
    fall: 0,
    fallen: false,
    won: false,
    rise: 0,
    /** How far the attack that he prepares has grown, and how far a thrown one has come. */
    charge: 0,
    thrown: 0,
    burst: 0,
  };

  return {
    group,
    setWorlds,
    places: () => places,
    state,
    hand,
    begin(calm: boolean) {
      lean = 0;
      Object.assign(state, { left: 1, run: 0, running: false, hurt: 0, fall: 0, fallen: false, won: false, rise: calm ? 1 : 0, charge: 0, thrown: 0, burst: 0 });
    },
    /** A ray that takes this long to arrive. */
    fire(tint: string, seconds: number) {
      beamUniforms.tint.value.set(tint);
      Object.assign(state, { running: true, run: 0, seconds });
    },
    /** It arrives: `left` is what remains of him. */
    hit(left: number, hard: number) {
      state.left = left;
      state.hurt = Math.max(state.hurt, hard);
      state.side = -state.side;
    },
    heal: (left: number) => void (state.left = left),
    charge(act: keyof typeof TINTS | null, k: number) {
      if (act) orbUniforms.tint.value.set(TINTS[act]);
      state.charge = act ? k : 0;
    },
    throw: () => void (state.thrown = 1),
    /** The attack goes out before it is ready. */
    burst() {
      state.charge = 0;
      state.burst = 1;
    },
    free: () => void (state.fallen = true),
    /** The visitor falls, and he leans over them. */
    win: () => void (state.won = true),
    update(time: number, dt: number, calm: boolean) {
      uniforms.time.value = time;
      state.rise = Math.min(1, state.rise + dt / 3);
      if (state.running) {
        state.run = calm ? 1 : Math.min(1, state.run + dt / state.seconds);
        if (state.run === 1) state.running = false;
      }
      state.hurt = Math.max(0, state.hurt - dt * 1.4);
      state.thrown = Math.max(0, calm ? 0 : state.thrown - dt / 0.3);
      state.burst = Math.max(0, calm ? 0 : state.burst - dt / 0.5);
      if (state.fallen) state.fall = calm ? 1.2 : Math.min(1.2, state.fall + dt / 3.4);
      uniforms.freed.value = Math.min(1, state.fall);
      const up = 1 - (1 - state.rise) ** 3;
      const breathe = Math.sin(time * 0.7);
      const reach = Math.max(state.charge, state.thrown);
      lean = calm ? Number(state.won) : lean + (Number(state.won) - lean) * (1 - Math.exp(-dt * 1.2));
      boss.position.y = -145 + up * 115 + breathe * 1.2 - state.hurt * 4 - lean * 14;
      boss.position.z = -150 - state.hurt * 10 + lean * 52 + state.thrown * 8;
      boss.rotation.x = lean * 0.16 + state.thrown * 0.06;
      boss.rotation.z = state.hurt * 0.06 * state.side;
      boss.visible = state.fall < 1.2;
      const u = lord.uniforms;
      u.time.value = time % 997;
      u.still.value = Number(calm);
      u.hurt.value = calm ? 0 : state.hurt;
      u.wounds.value = Math.min(1, 1 - state.left);
      u.fall.value = state.fall;
      u.charge.value = reach;
      // His hands close round what he prepares, and open when he lets it go.
      const near = Math.min(1, state.charge * 2.2) * (1 - state.thrown);
      u.pull.value.set(-near * 1.5 + state.thrown * 0.9, breathe * 0.12 + near * 0.5 + state.thrown * 1.2, near * 0.9);
      target.set(0, boss.position.y + 90, boss.position.z + 16);
      const palms = spare.set(0, boss.position.y + 60, boss.position.z + 52);
      orb.visible = state.fall === 0 && (reach > 0.01 || state.burst > 0);
      orbUniforms.power.value = state.burst > 0 ? state.burst : (0.45 + reach * 0.9) * (state.thrown > 0 ? 0.35 + 0.65 * state.thrown : 1);
      if (state.thrown > 0) orb.position.lerpVectors(hand, palms, state.thrown ** 1.6);
      else orb.position.copy(palms);
      orb.scale.setScalar(state.burst > 0 ? 22 + (1 - state.burst) * 46 : state.thrown > 0 ? 3 + 27 * state.thrown : 6 + state.charge * 26 + Math.sin(time * 21) * state.charge);
      beam.visible = state.fall < 0.1 && (state.running || state.hurt > 0.6);
      beamUniforms.run.value = state.run * 0.95;
      beam.position.lerpVectors(hand, target, 0.5);
      beam.scale.set(1, 1, hand.distanceTo(target));
      beam.lookAt(hand);
    },
    dispose() {
      disposeAll(group);
      lord.dispose();
      tile.dispose();
      spire.dispose();
    },
  };
}
