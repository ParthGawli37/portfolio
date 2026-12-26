import * as THREE from "three";
import { disposeAll } from "./dispose";
import { NOISE, NOISE_UNIFORMS } from "./noise";
import type { Universe } from "./universes";

const HAZE = new THREE.Color(0x2b0710);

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
export function createArena(small: boolean) {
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
        float grain = noise(spot * 0.55) * 0.6 + noise(spot * 2.3) * 0.4;
        vec3 base = mix(a, b, smoothstep(0.3, 0.8, grain) * top);
        vec3 key = mix(vec3(1.0, 0.42, 0.3), vec3(1.0, 0.85, 0.6), freed) * 1.5;
        vec3 lit = base * (0.07 + key * max(0.0, dot(normalize(n), normalize(vec3(0.15, 0.75, -0.65)))) * 1.1);
        // Where two projects were forced together the seam still burns.
        float pulse = 0.6 + 0.4 * sin(time * 1.3 + spot.x * 0.12 + spot.z * 0.09);
        vec3 burn = mix(vec3(1.0, 0.1, 0.04), c, freed);
        lit += burn * edge.x * (1.0 - top) * smoothstep(-0.16, 0.0, down) * 2.6 * pulse;
        lit += c * smoothstep(0.72, 0.8, noise(spot * 1.1 + 7.0)) * top * 0.35;
        gl_FragColor = vec4(mix(lit, mix(haze, vec3(0.12, 0.14, 0.3), freed), 1.0 - exp(-far * 0.0034)), 1.0);
      }`,
  });
  const tile = new THREE.CylinderGeometry(1, 0.96, 1, 6).translate(0, -0.5, 0);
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
    const size = small ? 4.4 : 3.2;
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

  // The ruler: a blank split mask, a broken crown, and armour that floats around nothing.
  const boss = new THREE.Group();
  boss.position.set(0, -30, -150);
  group.add(boss);
  const parts: THREE.ShaderMaterial[] = [];
  const armour = (kind: number, half = 0) => {
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { ...NOISE_UNIFORMS, time: uniforms.time, fall: { value: 0 }, hurt: { value: 0 }, kind: { value: kind }, half_: { value: half }, haze: uniforms.haze, cracks: { value: 0 } },
      vertexShader: `varying vec3 p; varying vec3 spot; void main() { p = position; vec4 w = modelMatrix * vec4(position, 1.0); spot = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        varying vec3 p; varying vec3 spot; uniform float time; uniform float fall; uniform float hurt; uniform float kind; uniform float half_; uniform float cracks; uniform vec3 haze;
        ${NOISE}
        void main() {
          if (half_ != 0.0 && p.x * half_ < -0.012) discard;
          float eaten = noise(spot * 0.16) * 0.7 + noise(spot * 0.7) * 0.3;
          if (eaten < fall * 1.1 - 0.05) discard;
          vec3 n = normalize(cross(dFdx(spot), dFdy(spot)));
          vec3 view = normalize(cameraPosition - spot);
          if (dot(n, view) < 0.0) n = -n;
          float edge = pow(1.0 - max(0.0, dot(n, view)), 2.0);
          vec3 base = kind > 0.5 ? vec3(0.3, 0.27, 0.3) : vec3(0.05, 0.045, 0.06);
          float below = max(0.0, dot(n, normalize(vec3(0.35, -0.5, 0.75))));
          float side = max(0.0, dot(n, normalize(vec3(-0.85, 0.35, 0.2))));
          vec3 c = base * (0.06 + below * vec3(1.0, 0.2, 0.1) * 0.55 + side * vec3(0.75, 0.6, 1.0) * 0.75) + vec3(0.9, 0.12, 0.08) * edge * 0.35;
          if (kind > 0.5) {
            // One slit from brow to chin, and no eyes.
            float slit = smoothstep(0.075, 0.03, abs(p.x) - 0.03 * sin(p.y * 5.0)) * smoothstep(-0.8, -0.55, p.y) * smoothstep(0.75, 0.4, p.y);
            float split = (1.0 - smoothstep(0.0, 0.035, abs(noise(p * 3.1 + 2.0) - 0.5))) * smoothstep(0.0, 1.0, cracks * 1.6 - noise(p * 1.4));
            c += vec3(1.0, 0.13, 0.05) * (slit * (3.0 + sin(time * 3.0)) + split * 2.5);
          } else c += vec3(1.0, 0.12, 0.04) * smoothstep(0.03, 0.0, abs(noise(spot * 0.11) - 0.5)) * (0.25 + cracks);
          c += vec3(1.0, 0.75, 0.45) * hurt * (0.3 + edge) + vec3(1.0, 0.5, 0.2) * 3.0 * smoothstep(0.08, 0.0, eaten - fall * 1.1 + 0.05) * step(0.01, fall);
          gl_FragColor = vec4(mix(c, haze, 0.3 * (1.0 - smoothstep(-10.0, 60.0, spot.y)) + 0.08), 1.0);
        }`,
    });
    parts.push(m);
    return m;
  };
  const plate = armour(0);
  const robe = new THREE.Mesh(
    new THREE.LatheGeometry([[52, -20], [40, 4], [22, 34], [17, 44], [25, 58], [30, 68], [21, 74], [7, 80]].map(([r, y]) => new THREE.Vector2(r, y)), 11),
    plate,
  );
  robe.scale.z = 0.6;
  boss.add(robe);
  const shard = new THREE.OctahedronGeometry(1, 0);
  const piece = (x: number, y: number, z: number, w: number, h: number, lean: number, parent: THREE.Object3D = boss) => {
    const m = new THREE.Mesh(shard, plate);
    m.position.set(x, y, z);
    m.scale.set(w, h, w * 0.7);
    m.rotation.z = lean;
    parent.add(m);
    return m;
  };
  for (const side of [-1, 1])
    for (let i = 0; i < 6; i++) piece(side * (24 + i * 4.2), 73 + i * 1.2 - i * i * 0.5, 2 - i, 4.4 - i * 0.2, 17 - i * 1.6, -side * (0.35 + i * 0.27));
  const crown = new THREE.Group();
  crown.position.y = 106;
  boss.add(crown);
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * Math.PI * 2;
    // Two pieces are missing: it was broken before.
    if (i === 4 || i === 9) continue;
    const spike = piece(Math.cos(a) * 15, (i % 3) * 1.6, Math.sin(a) * 15, 1.9, 8 + (i % 4) * 2.4, 0, crown);
    spike.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3);
  }
  const mask = new THREE.LatheGeometry([[0, -1.12], [0.3, -0.9], [0.66, -0.42], [0.92, 0.12], [1, 0.42], [0.84, 0.52], [0.8, 0.86], [0.42, 1.02], [0, 1.04]].map(([r, y]) => new THREE.Vector2(r, y)), 8, Math.PI / 8);
  for (const side of [-1, 1]) {
    piece(side * 11.5, 84, 5, 3, 15, side * 0.32);
    piece(side * 15, 92, 1, 2.6, 17, -side * 0.28);
  }
  const halves = [-1, 1].map((side) => {
    const m = new THREE.Mesh(mask, armour(1, side));
    m.position.set(0, 92, 8);
    m.scale.set(12, 16.5, 9.5);
    boss.add(m);
    return m;
  });
  const hands = [-1, 1].map((side) => {
    const hand = new THREE.Group();
    piece(0, 0, 0, 5.5, 7, 0.2, hand);
    for (let f = 0; f < 4; f++) piece(side * (f * 3.3 - 5), -11 - (f === 1 || f === 2 ? 2 : 0), 3, 1.5, 6.5, side * (f - 1.5) * 0.14, hand);
    piece(-side * 8.5, -4, 3, 1.5, 5.5, -side * 0.9, hand);
    boss.add(hand);
    return hand;
  });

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
      const wounds = (1 - state.left) * 3;
      const up = 1 - (1 - state.rise) ** 3;
      const breathe = Math.sin(time * 0.7);
      const reach = Math.max(state.charge, state.thrown);
      lean = calm ? Number(state.won) : lean + (Number(state.won) - lean) * (1 - Math.exp(-dt * 1.2));
      boss.position.y = -145 + up * 115 + breathe * 1.2 - state.hurt * 4 - lean * 14;
      boss.position.z = -150 - state.hurt * 10 + lean * 52 + state.thrown * 8;
      boss.rotation.x = lean * 0.16 + state.thrown * 0.06;
      boss.rotation.z = state.hurt * 0.06 * state.side;
      boss.visible = state.fall < 1.15;
      crown.rotation.y = time * (0.16 + reach * 0.01);
      crown.visible = state.fall < 0.8;
      crown.position.y = 106 + breathe + wounds * 3;
      crown.scale.setScalar(1 + Math.min(wounds, 2.4) * 0.14);
      const apart = Math.max(0, wounds - 1.2) * 0.8;
      halves.forEach((m, i) => {
        const side = i ? 1 : -1;
        m.position.set(side * (apart + state.fall * 26), 92 + breathe * 0.6 - state.fall * 20, 8);
        m.rotation.z = -side * (apart * 0.05 + state.fall * 0.9);
      });
      // His hands close round what he prepares, and open when he lets it go.
      hands.forEach((h, i) => {
        const side = i ? 1 : -1;
        const near = Math.min(1, state.charge * 2.2) * (1 - state.thrown);
        h.position.set(side * (60 + Math.sin(time * 0.5 + i) * 3 - near * 34 + state.thrown * 14), 54 + Math.cos(time * 0.6 + i * 2) * 4 + near * 12 + state.thrown * 20, 34 + near * 14);
        h.rotation.z = side * (0.25 + 0.1 * Math.sin(time * 0.4 + i) - near * 0.9);
      });
      for (const m of parts) {
        m.uniforms.fall.value = Math.min(1.1, state.fall);
        m.uniforms.hurt.value = state.hurt;
        m.uniforms.cracks.value = Math.min(1, 1 - state.left);
      }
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
      tile.dispose();
      spire.dispose();
    },
  };
}
