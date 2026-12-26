import * as THREE from "three";
import { NOISE, NOISE_UNIFORMS } from "./noise";
import { clamp01, melt, rod, surface, type P } from "./shape";

/** Fingers of an open right hand seen from its back, the palm turned away: where each starts, leans, how long and thick it is, and how far it curls. */
const FINGERS = [
  { x: -0.31, y: 0.93, lean: -0.2, long: 0.8, thick: 0.108, curl: 0.2 },
  { x: -0.1, y: 1.0, lean: -0.05, long: 0.92, thick: 0.112, curl: 0.13 },
  { x: 0.11, y: 0.97, lean: 0.08, long: 0.85, thick: 0.106, curl: 0.2 },
  { x: 0.3, y: 0.87, lean: 0.24, long: 0.65, thick: 0.092, curl: 0.32 },
].map((f) => {
  const joints: P[] = [[f.x, f.y - 0.1, 0]];
  let bend = 0.04;
  for (const part of [0.46, 0.3, 0.24]) {
    bend += f.curl;
    const [x, y, z] = joints[joints.length - 1];
    const reach = f.long * part * Math.cos(bend);
    joints.push([x + Math.sin(f.lean) * reach, y + Math.cos(f.lean) * reach, z - Math.sin(bend) * f.long * part]);
  }
  return { ...f, joints };
});

function handShape(x: number, y: number, z: number) {
  // The palm: a flat rounded block, narrower at the wrist.
  const wide = 0.27 + 0.1 * clamp01((y - 0.1) / 0.6);
  const [qx, qy, qz] = [Math.abs(x) - wide, Math.abs(y - 0.5) - 0.33, Math.abs(z + 0.02 - x * x * 0.25) - 0.045];
  let d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - 0.105;
  d = melt(d, rod(x, y, z, [0, 0.25, 0], [0, -0.75, 0.05], 0.2, 0.235), 0.3);
  // The thumb and the ball of it.
  d = melt(d, rod(x, y, z, [-0.2, 0.22, -0.07], [-0.47, 0.5, -0.14], 0.15, 0.125), 0.16);
  d = melt(d, rod(x, y, z, [-0.47, 0.5, -0.14], [-0.63, 0.75, -0.17], 0.122, 0.108), 0.05);
  d = melt(d, rod(x, y, z, [-0.63, 0.75, -0.17], [-0.7, 0.98, -0.15], 0.108, 0.078), 0.05);
  let out = d;
  for (const f of FINGERS) {
    const [a, b, c, e] = f.joints;
    let g = rod(x, y, z, a, b, f.thick * 1.06, f.thick);
    g = melt(g, rod(x, y, z, b, c, f.thick * 1.03, f.thick * 0.9), 0.035);
    g = melt(g, rod(x, y, z, c, e, f.thick * 0.92, f.thick * 0.72), 0.035);
    // The knuckle, and the sinew that runs back from it.
    g = melt(g, Math.hypot(x - f.x, y - f.y + 0.06, z - 0.05) - 0.085, 0.07);
    out = Math.min(out, melt(d, g, 0.09));
    out = melt(out, rod(x, y, z, [f.x, f.y - 0.08, 0.075], [f.x * 0.35, 0.25, 0.09], 0.03, 0.02), 0.07);
  }
  return out;
}

/** What the visitor sees of themselves: two arms in dark sleeves and leather gloves. The right one fires, the left one holds up the shield. */
export function createArms(small: boolean) {
  const group = new THREE.Group();
  const shared = { ...NOISE_UNIFORMS, time: { value: 0 }, tint: { value: new THREE.Color(0x7fe8ff) }, freed: { value: 0 } };
  const cloth = (kind: number, glow: THREE.IUniform<number>) =>
    new THREE.ShaderMaterial({
      uniforms: { ...shared, glow, kind: { value: kind } },
      vertexShader: `varying vec3 p; varying vec3 n; varying vec3 v; varying vec3 m;
        void main() { p = position; m = normal; n = normalMatrix * normal; vec4 w = modelViewMatrix * vec4(position, 1.0); v = w.xyz; gl_Position = projectionMatrix * w; }`,
      fragmentShader: `
        varying vec3 p; varying vec3 n; varying vec3 v; varying vec3 m; uniform float kind; uniform float glow; uniform vec3 tint; uniform float freed;
        ${NOISE}
        void main() {
          vec3 s = normalize(n);
          vec3 eye = normalize(-v);
          vec3 base; float shine; float gloss;
          if (kind < 0.5) {
            // Leather: fine pores, soft creases at the joints, three stitched lines down the back.
            float pores = noise(p * 95.0);
            float crease = noise(vec3(p.x * 5.0, p.y * 24.0, p.z * 5.0));
            s = normalize(s + (vec3(noise(p * 80.0 + 3.0), noise(p * 80.0 + 9.0), 0.5) - 0.5) * 0.09 + vec3(0.0, crease - 0.5, 0.0) * 0.16);
            base = vec3(0.05, 0.024, 0.014) * (0.8 + pores * 0.3 + crease * 0.12);
            float seam = min(abs(p.x + 0.2 - (p.y - 0.8) * -0.12), min(abs(p.x - 0.005 - (p.y - 0.8) * 0.04), abs(p.x - 0.2 - (p.y - 0.8) * 0.16)));
            float line = smoothstep(0.016, 0.006, seam) * step(0.3, p.y) * step(p.y, 0.8) * step(0.2, m.z);
            base = mix(base, vec3(0.3, 0.17, 0.07) * step(0.4, fract(p.y * 17.0)), line * 0.85);
            shine = 0.3; gloss = 14.0;
          } else if (kind < 1.5) {
            // A suit sleeve, with its weave.
            float weave = 0.75 + 0.25 * sin((p.x + p.y) * 190.0) * sin((p.x - p.y) * 190.0);
            base = vec3(0.022, 0.026, 0.04) * weave * (0.7 + 0.6 * noise(p * 5.0));
            shine = 0.05; gloss = 6.0;
          } else if (kind < 2.5) { base = vec3(0.42, 0.38, 0.33) * (0.85 + 0.15 * noise(p * 20.0)); shine = 0.06; gloss = 8.0; }
          else {
            // Old bronze, as on the door.
            base = mix(vec3(0.34, 0.17, 0.055), vec3(0.12, 0.12, 0.075), smoothstep(0.45, 0.75, noise(p * 9.0)));
            s = normalize(s + (vec3(noise(p * 30.0), noise(p * 30.0 + 5.0), 0.5) - 0.5) * 0.25);
            shine = 1.1; gloss = 34.0;
          }
          vec3 red = mix(vec3(1.0, 0.3, 0.16), vec3(1.0, 0.86, 0.62), freed);
          // The sky lights the top edge, his glow comes from ahead, and the ray from just before the palm.
          vec3 above = normalize(vec3(-0.35, 0.85, 0.25));
          float rim = pow(1.0 - max(0.0, dot(s, eye)), 2.6);
          vec3 c = base * (0.24 + 1.5 * max(0.0, dot(s, above)) * vec3(1.0, 0.72, 0.58) + 0.55 * max(0.0, dot(s, normalize(vec3(0.6, 0.1, 0.7)))) * vec3(0.55, 0.6, 1.0));
          c += shine * pow(max(0.0, dot(s, normalize(above + eye))), gloss) * vec3(1.0, 0.75, 0.55) * 0.6;
          c += red * rim * 0.16;
          float near = kind < 0.5 ? smoothstep(-0.4, 0.9, p.y) : 0.25;
          c += tint * tint * glow * near * (rim * 1.9 + base * 3.0 * max(0.0, -s.z + 0.35) + 0.015);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
  /** Light that comes from the palm, and from the bracer. */
  const spark = (glow: THREE.IUniform<number>) =>
    new THREE.ShaderMaterial({
      uniforms: { ...shared, glow },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 at; void main() { at = position.xy; vec4 v = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); v.xy += position.xy * length(modelViewMatrix[0].xyz); gl_Position = projectionMatrix * v; }`,
      fragmentShader: `varying vec2 at; uniform float glow; uniform vec3 tint; uniform float time; ${NOISE}
        void main() {
          float r = length(at);
          if (r > 1.0) discard;
          float a = atan(at.y, at.x);
          float rays = noise(vec3(cos(a) * 3.0, sin(a) * 3.0, time * 3.0));
          float ring = smoothstep(0.07, 0.0, abs(r - 0.46 - 0.08 * glow)) * (0.4 + rays);
          gl_FragColor = vec4((mix(tint, vec3(1.0), smoothstep(0.35, 0.0, r)) * exp(-r * 6.5) * 1.7 + tint * tint * (ring * 0.6 + rays * 0.5 * smoothstep(1.0, 0.2, r))) * glow * smoothstep(1.0, 0.7, r), 1.0);
        }`,
    });
  const quad = new THREE.PlaneGeometry(2, 2);
  const skin = surface(handShape, [-0.95, -0.5, -0.75], [0.7, 2.05, 0.35], small ? 0.052 : 0.036);
  // The sleeve falls in folds towards the elbow.
  const tube = (from: number, to: number, r0: number, r1: number, folds: number) => {
    const g = new THREE.CylinderGeometry(r0, r1, from - to, 40, 40, true).translate(0, (from + to) / 2, 0);
    const spots = g.attributes.position;
    for (let i = 0; i < spots.count; i++) {
      const [x, y, z] = [spots.getX(i), spots.getY(i), spots.getZ(i)];
      const a = Math.atan2(z, x);
      const k = 1 + folds * (Math.sin(y * 9 + Math.sin(a * 2 + y * 2) * 1.6) * 0.6 + Math.sin(y * 21 + a * 3) * 0.25) * clamp01((from - y) * 3);
      spots.setXYZ(i, x * k, y, z * k * 0.86);
    }
    g.computeVertexNormals();
    return g;
  };
  const shapes = {
    cuff: tube(-0.3, -0.62, 0.262, 0.275, 0),
    sleeve: tube(-0.44, -3.6, 0.31, 0.52, 0.045),
    band: new THREE.LatheGeometry([[0.24, -0.06], [0.285, -0.1], [0.3, -0.085], [0.305, 0.085], [0.285, 0.1], [0.24, 0.06]].map(([r, y]) => new THREE.Vector2(r, y)), 40),
    lens: new THREE.CylinderGeometry(0.1, 0.12, 0.07, 20).rotateX(Math.PI / 2),
    stud: new THREE.SphereGeometry(0.022, 8, 6),
  };
  const arm = (side: number) => {
    const glow = { value: 0 };
    const root = new THREE.Group();
    const limb = new THREE.Group();
    limb.scale.set(side, 1, 1);
    const wrist = new THREE.Group();
    wrist.rotation.x = -1.02;
    const materials = [0, 1, 2, 3].map((k) => {
      const m = cloth(k, glow);
      m.side = THREE.DoubleSide;
      return m;
    });
    const put = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false;
      to.add(mesh);
      return mesh;
    };
    put(skin, materials[0], limb);
    put(shapes.sleeve, materials[1], wrist);
    put(shapes.cuff, materials[2], wrist);
    const band = put(shapes.band, materials[3], wrist);
    band.position.y = -0.2;
    band.scale.z = 0.92;
    put(shapes.lens, materials[3], wrist).position.set(0, -0.2, 0.28);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.26;
      put(shapes.stud, materials[3], wrist).position.set(Math.cos(a) * 0.302, -0.2, Math.sin(a) * 0.278);
    }
    const eye = put(quad, spark(glow), wrist);
    eye.position.set(0, -0.2, 0.34);
    eye.scale.setScalar(0.2);
    limb.add(wrist);
    const palm = put(quad, spark(glow), root);
    palm.position.set(-0.05 * side, 0.65, -0.55);
    palm.renderOrder = 4;
    root.add(limb);
    group.add(root);
    return { root, glow, palm };
  };
  const [right, left] = [arm(1), arm(-1)];

  // The shield: a page made of light, laid out in blocks like the page objects of a framework.
  const page = { guard: { value: 0 }, broke: { value: 0 } };
  const shield = new THREE.Mesh(
    quad,
    new THREE.ShaderMaterial({
      uniforms: { ...shared, ...page },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 at; uniform float guard; uniform float broke; uniform float time; ${NOISE}
        float block(vec2 p, vec2 c, vec2 h) { vec2 q = abs(p - c) - h; float d = max(q.x, q.y); return smoothstep(0.022, 0.0, abs(d)) + step(d, 0.0) * 0.14; }
        void main() {
          vec2 p = at * 1.04;
          float drawn = smoothstep(-1.1, 1.1, guard * 2.4 - 1.2 - p.y * 0.4);
          float c = block(p, vec2(0.0), vec2(0.97, 0.97)) + block(p, vec2(0.0, 0.76), vec2(0.86, 0.12)) + block(p, vec2(-0.58, -0.1), vec2(0.28, 0.62)) + block(p, vec2(0.3, 0.27), vec2(0.5, 0.25)) + block(p, vec2(0.04, -0.4), vec2(0.24, 0.32)) + block(p, vec2(0.56, -0.4), vec2(0.24, 0.32));
          c += 0.12 * noise(vec3(p * 5.0, time));
          float crack = smoothstep(0.05, 0.0, abs(noise(vec3(p * 2.2, 3.0)) - 0.5)) * broke * 3.0;
          vec3 tint = mix(vec3(0.42, 0.6, 1.0), vec3(1.0, 0.9, 0.8), broke);
          gl_FragColor = vec4(tint * (c + crack) * drawn * (0.55 + broke) * min(1.0, guard * 1.5 + broke), 1.0);
        }`,
    }),
  );
  shield.renderOrder = 5;
  shield.frustumCulled = false;
  group.add(shield);

  const pose = { ready: 0, fire: 0, kick: 0, guard: 0, tool: 0 };
  const ease = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));
  const muzzle = new THREE.Vector3();

  return {
    group,
    /** Where the ray leaves from, in the world. */
    muzzle,
    tint: (color: string) => void shared.tint.value.set(color),
    kick: () => void (pose.kick = 1),
    crack: () => void (page.broke.value = 1),
    /** Both hands show for a moment, when a tool is used. */
    flourish: () => void (pose.tool = 1),
    update(camera: THREE.PerspectiveCamera, dt: number, time: number, now: { firing: number; guarded: boolean; marked: boolean; lost: boolean; freed: number; lift: number; calm: boolean }) {
      shared.time.value = time;
      shared.freed.value = now.freed;
      group.position.copy(camera.position);
      group.quaternion.copy(camera.quaternion);
      const rate = now.calm ? 1e3 : 9;
      pose.fire = ease(pose.fire, now.firing > 0 ? 1 : 0, now.firing > 0 ? rate : now.calm ? rate : 3.2, dt);
      pose.guard = ease(pose.guard, now.guarded ? 1 : 0, rate, dt);
      pose.kick = Math.max(0, pose.kick - dt * 3.4);
      pose.tool = Math.max(0, pose.tool - dt * 1.3);
      page.broke.value = Math.max(0, page.broke.value - dt * 1.8);
      page.guard.value = pose.guard;
      const half = Math.tan((camera.fov * Math.PI) / 360) * 0.78;
      const side = Math.min(0.34, half * camera.aspect * 0.62);
      const size = Math.min(0.168, half * camera.aspect * 0.42);
      const sway = now.calm ? 0 : 1;
      const breath = Math.sin(time * 1.3) * 0.006 * sway;
      // They come up when the fight begins, and go down with the visitor.
      pose.ready = ease(pose.ready, now.lift > 0 && !now.lost ? 1 : 0, now.calm ? 1e3 : 4, dt);
      const drop = 0.7 * (1 - pose.ready);
      const up = -half + now.lift * half * 2;
      right.root.position.set(side - pose.fire * side * 0.22, up + breath + pose.fire * 0.045 - drop, -0.78 - pose.fire * 0.1 + pose.kick * 0.09);
      right.root.rotation.set(-0.22 + pose.kick * 0.32 - pose.fire * 0.1, 0.16 + Math.sin(time * 0.8) * 0.02 * sway, 0.2 - pose.fire * 0.12);
      right.root.scale.setScalar(size);
      const raised = Math.max(pose.guard, Math.sin(Math.min(1, pose.tool) * Math.PI) * 0.85);
      left.root.position.set(-side * (1 - pose.guard * 0.3), up - 0.42 * (1 - raised) - breath - drop, -0.8);
      left.root.rotation.set(-0.2, -0.16, -0.2 + pose.guard * 0.1);
      left.root.scale.setScalar(size);
      left.root.visible = raised > 0.02;
      right.glow.value = Math.max(now.firing > 0 ? 0.35 + now.firing * 0.9 : 0, pose.kick * 1.3, now.marked ? 0.55 + 0.15 * Math.sin(time * 7) * sway : 0, 0.1);
      left.glow.value = Math.max(pose.guard * 0.6, pose.tool);
      right.palm.scale.setScalar(0.7 + right.glow.value * 0.8);
      left.palm.scale.setScalar(0.6 + left.glow.value * 0.5);
      shield.visible = pose.guard > 0.02 || page.broke.value > 0.02;
      const tall = Math.min(0.27, half * camera.aspect * 0.8);
      shield.position.set(-side * 0.25, up + 0.24, -1.02);
      shield.rotation.set(-0.08, 0.12, 0.02);
      shield.scale.set(tall * 1.12, tall, 1);
      group.updateMatrixWorld(true);
      right.palm.getWorldPosition(muzzle);
    },
  };
}
