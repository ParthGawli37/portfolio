import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { createGlow } from "./glow";
import { NOISE, NOISE_UNIFORMS } from "./noise";
import { FLOOR } from "./plan";

/** What a part is made of: how metallic, how rough. */
export const METAL = [1, 0.36] as const;
export const WORN = [0.9, 0.55] as const;
export const PLASTER = [0, 0.86] as const;
export const WOOD = [0, 0.48] as const;
/** The rest also have a pattern of their own. The shader knows them by the first number; none of them is metal. */
export const MARBLE = [0.02, 0.16] as const;
export const WALNUT = [0.05, 0.36] as const;
export const TRAVERTINE = [0.08, 0.62] as const;
/** Poured between boards, with the holes of the ties. */
export const CONCRETE = [0.12, 0.74] as const;
/** Woven, with a pattern of rounded shapes one inside the other. */
export const CARPET = [0.15, 0.95] as const;
/** Large tiles in two shades, like a chessboard. */
export const CHECK = [0.18, 0.22] as const;
/** Small glazed tiles with grout between them. */
export const TILE = [0.21, 0.24] as const;
/** Wood laid in short strips, each turned against the next. */
export const PARQUET = [0.24, 0.3] as const;
type Finish = readonly [number, number];

/** Veins in marble, grain in walnut, layers and holes in travertine, each set in large panels. */
const PATTERNS = `
  if (made.x > 0.01 && made.x < 0.1) {
    if (made.x < 0.035) {
      // Long broken streaks, never closed rings
      float bend = noise(at * 0.55) * 7.0 + noise(at * 2.3) * 1.3;
      float vein = pow(1.0 - abs(sin(dot(at, vec3(0.55, 0.42, 0.8)) + bend)), 26.0) * smoothstep(0.35, 0.7, noise(at * 0.9 + 4.0));
      vein += 0.5 * pow(1.0 - abs(sin(dot(at, vec3(-0.9, 0.8, 0.6)) * 1.7 + bend * 1.4)), 34.0) * smoothstep(0.4, 0.75, noise(at * 1.4 + 9.0));
      diffuseColor.rgb += vec3(0.42, 0.27, 0.13) * vein * 0.8;
    } else if (made.x < 0.065) {
      float lines = noise(vec3(at.x * 9.0, at.y * 0.45, at.z * 9.0) + noise(at * vec3(1.6, 0.3, 1.6)) * 3.0);
      diffuseColor.rgb *= 0.55 + 0.9 * lines + 0.25 * noise(vec3(at.x * 50.0, at.y * 1.5, at.z * 50.0));
    } else {
      float layer = noise(vec3(at.x * 0.6, at.y * 7.0, at.z * 0.6) + noise(at * 1.3) * 1.4);
      float holes = smoothstep(0.66, 0.8, noise(at * vec3(13.0, 46.0, 13.0))) * smoothstep(0.4, 0.7, layer);
      diffuseColor.rgb *= (0.82 + 0.36 * layer) * (1.0 - holes * 0.4);
      vec2 slab = abs(fract(vec2(at.z / 2.5, at.y / 1.45 + 0.2)) - 0.5);
      diffuseColor.rgb *= 1.0 - 0.55 * max(smoothstep(0.494, 0.498, slab.x), smoothstep(0.49, 0.496, slab.y)) * step(at.y, 4.6);
    }
  } else if (made.x > 0.1 && made.x < 0.3) {
    // Seen on the side it faces most
    vec3 face = abs(normalize(cross(dFdx(at), dFdy(at))));
    vec2 q = face.y > 0.6 ? at.xz : face.x > face.z ? at.zy : at.xy;
    float near = smoothstep(26.0, 8.0, length(vViewPosition));
    if (made.x < 0.135) {
      float board = floor(q.y / 0.42);
      diffuseColor.rgb *= 0.86 + 0.2 * hash(vec3(board, floor(q.x / 3.2), 3.0)) + 0.12 * noise(vec3(q.x * 1.2, q.y * 22.0, board));
      diffuseColor.rgb *= 1.0 - 0.35 * smoothstep(0.47, 0.495, abs(fract(q.y / 0.42) - 0.5)) * near;
      vec2 tie = (fract(q / vec2(1.6, 1.28)) - 0.5) * vec2(1.6, 1.28);
      diffuseColor.rgb *= 1.0 - 0.6 * smoothstep(0.06, 0.04, length(tie)) * near;
      diffuseColor.rgb *= 1.0 - 0.4 * smoothstep(0.55, 0.75, noise(vec3(q.x * 2.0, q.y * 0.22, 7.0)));
    } else if (made.x < 0.165) {
      vec2 g = q / 1.15;
      g.x += 0.5 * mod(floor(g.y), 2.0);
      vec2 f = abs(fract(g) - 0.5);
      float shape = length(max(f - 0.2, 0.0)) + min(max(f.x, f.y) - 0.2, 0.0);
      vec3 dark = diffuseColor.rgb * vec3(0.3, 0.22, 0.2);
      vec3 pale = mix(diffuseColor.rgb, vec3(0.62, 0.42, 0.2), 0.55);
      vec3 woven = shape > 0.2 ? dark : shape > 0.1 ? diffuseColor.rgb : shape > 0.02 ? dark : pale;
      diffuseColor.rgb = mix(diffuseColor.rgb * 0.75, woven, 0.35 + 0.65 * near) * (0.8 + 0.4 * noise(vec3(q * 46.0, 1.0)) * near);
    } else if (made.x < 0.195) {
      vec2 g = q / 1.1;
      float other = mod(floor(g.x) + floor(g.y), 2.0);
      vec2 f = abs(fract(g) - 0.5);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.032, 0.026), other) * (0.85 + 0.3 * noise(vec3(q * 3.0, 2.0)));
      diffuseColor.rgb *= 1.0 - 0.5 * smoothstep(0.485, 0.495, max(f.x, f.y)) * near;
    } else if (made.x < 0.225) {
      vec2 g = q / vec2(0.34, 0.17);
      g.x += 0.5 * mod(floor(g.y), 2.0);
      vec2 f = abs(fract(g) - 0.5) * vec2(0.34, 0.17);
      diffuseColor.rgb *= mix(0.9, 0.72 + 0.5 * hash(vec3(floor(g), 5.0)), near);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.045, 0.04), max(smoothstep(0.155, 0.165, f.x), smoothstep(0.072, 0.08, f.y)) * near * 0.8);
    } else {
      vec2 g = floor(q / 0.9);
      float turn = mod(g.x + g.y, 2.0);
      vec2 f = fract(q / 0.9);
      if (turn > 0.5) f = f.yx;
      float strip = floor(f.x * 5.0);
      diffuseColor.rgb *= 0.62 + 0.55 * hash(vec3(g + strip * 0.37, 8.0)) + 0.3 * noise(vec3(f.x * 60.0, f.y * 5.0, g.x + g.y * 7.0));
      vec2 edge = vec2(abs(fract(f.x * 5.0) - 0.5) / 5.0, abs(f.y - 0.5));
      diffuseColor.rgb *= 1.0 - 0.55 * max(smoothstep(0.093, 0.099, edge.x), smoothstep(0.488, 0.497, edge.y)) * near;
    }
  }`;

/** Warm light from lamps in a row above and from a glass roof, for the metal to reflect. */
function reflections(renderer: THREE.WebGLRenderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0.05, 0.028, 0.014);
  const add = (w: number, h: number, c: [number, number, number], x: number, y: number, z: number, turn: [number, number]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.rotation.set(turn[0], turn[1], 0);
    room.add(m);
  };
  for (let i = 0; i < 5; i++) add(5, 1.1, [7, 4.3, 2], 0, 6, -8 + i * 4, [Math.PI / 2, 0]);
  add(9, 7, [1.9, 1.15, 0.55], -10, 3, 3, [0, 1.3]);
  add(7, 7, [0.9, 0.62, 0.36], 10, 2, 5, [0, -1.2]);
  add(12, 4, [1.5, 1.25, 0.85], 0, 4, 12, [0.3, 0]);
  const maker = new THREE.PMREMGenerator(renderer);
  const target = maker.fromScene(room, 0.04);
  maker.dispose();
  room.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    (o.material as THREE.Material).dispose();
  });
  return target;
}

/** For phones: the same colours, patterns and light, without reflections, dents and the lamp that throws shadows. */
function plainly(shared: Record<string, THREE.IUniform>, options: THREE.MeshStandardMaterialParameters, tinted: boolean, grime: boolean) {
  const { metalness = 1, roughness, envMapIntensity: _, ...rest } = options;
  const m = new THREE.MeshLambertMaterial(rest);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 wp; ${tinted ? "attribute vec3 tint; attribute vec2 finish; varying vec3 paint; flat varying vec2 made;" : ""}`)
      .replace("#include <project_vertex>", `#include <project_vertex>\nwp = (modelMatrix * vec4(transformed, 1.0)).xyz; ${tinted ? "paint = tint; made = finish;" : ""}`);
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 wp; uniform float room; uniform vec3 home; uniform vec3 low; uniform vec3 span; uniform highp sampler3D glow; uniform highp sampler3D aim; ${tinted ? "varying vec3 paint; flat varying vec2 made;" : ""}
        ${NOISE}`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        vec3 at = wp - home;
        ${tinted ? "diffuseColor.rgb *= paint;" : ""}
        float grain = ${grime ? "noise(at * 5.3)" : "0.5"};
        ${grime ? "diffuseColor.rgb *= 0.62 + 0.72 * grain * (0.6 + 0.8 * noise(at * vec3(2.0, 0.6, 2.0) + 9.0));" : ""}
        ${tinted ? PATTERNS : ""}`,
      )
      .replace(
        "#include <opaque_fragment>",
        `{
          float metal = ${tinted ? "made.x < 0.5 ? 0.0 : made.x" : metalness.toFixed(2)};
          float smoothly = 1.0 - ${tinted ? "made.y" : (roughness ?? 0.5).toFixed(2)};
          vec3 n = inverseTransformDirection(normal, viewMatrix);
          vec3 e = cameraPosition - wp;
          float away = length(e);
          e /= away;
          vec3 shiny = mix(vec3(0.04), diffuseColor.rgb, metal);
          float indoors = smoothstep(0.4, -1.4, at.z);
          float inRoom = smoothstep(room + 0.5, room - 5.0, at.z);
          vec3 cell = (at + n * 0.45 - low) / span;
          vec4 lit = texture(glow, cell);
          vec3 from = texture(aim, cell).xyz;
          float one = length(from);
          vec3 sum = lit.rgb * ((1.0 - one) * 0.5 + max(0.0, dot(n, from) * 0.82 + one * 0.18)) * indoors * (1.0 - inRoom);
          sum += inRoom * vec3(1.0, 0.72, 0.46) * (0.34 + max(0.0, n.y) * 0.75 + max(0.0, n.z) * 0.5 + abs(n.x) * 0.25);
          sum += inRoom * vec3(0.4, 0.55, 1.0) * max(0.0, -n.z) * 0.3;
          // In front of the door: light from the roof, and one lamp at the left that shines on the bronze.
          float roof = 1.0 - indoors;
          sum += roof * (vec3(0.5, 0.52, 0.5) * (0.03 + max(0.0, dot(n, vec3(0.35, 0.7, 0.6))) * 0.16));
          vec3 lamp = vec3(-3.4, 8.3, 7.4) - at;
          sum += roof * vec3(1.0, 0.55, 0.22) * max(0.0, dot(n, normalize(lamp))) * 95.0 / (6.0 + dot(lamp, lamp)) * smoothstep(5.5, 2.5, length(at.xy - vec2(0.0, 3.4)));
          float above = at.y - floor((at.y + 0.02) / ${FLOOR.toFixed(1)}) * ${FLOOR.toFixed(1)};
          float dark = 1.0 - 0.55 * exp(-(max(0.0, above) + lit.a) * 1.5) * indoors * (1.0 - inRoom);
          // What polished things mirror: a row of lamps above, and warm walls.
          vec3 r = reflect(-e, n);
          float lamps = smoothstep(0.35, 0.95, r.y) * (0.55 + 0.45 * sin(r.z * 9.0 + at.z * 0.7));
          vec3 mirrored = (vec3(1.9, 1.15, 0.55) * lamps + vec3(0.32, 0.19, 0.1) * (0.4 + 0.6 * max(0.0, r.y + 0.4))) * smoothly * smoothly;
          float edge = pow(1.0 - max(0.0, dot(n, e)), 4.0);
          vec3 gleam = shiny * (1.0 + edge * 3.0) * mirrored * (metal * 1.5 + 0.9) * (0.35 + min(2.0, dot(sum, vec3(0.4))));
          outgoingLight = (diffuseColor.rgb * (1.0 - metal) + shiny * metal * 0.62) * sum * dark + gleam * dark + totalEmissiveRadiance;
          outgoingLight = mix(outgoingLight, vec3(0.05, 0.024, 0.009), 1.0 - exp(-max(0.0, away - 5.0) * 0.0125));
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => `plain${tinted ? "-tinted" : ""}${grime ? "" : "-clean"}${metalness}${roughness}`;
  return m;
}
/** Joins parts that lie close together, so that only what is in view has to be drawn. The first block carries the others. */
function inBlocks(parts: THREE.BufferGeometry[], material: THREE.Material) {
  const blocks = new Map<string, THREE.BufferGeometry[]>();
  const middle = new THREE.Vector3();
  for (const g of parts) {
    g.computeBoundingBox();
    g.boundingBox!.getCenter(middle).divideScalar(7).round();
    const key = middle.toArray().join();
    blocks.set(key, [...(blocks.get(key) ?? []), g]);
  }
  const [first, ...others] = [...blocks.values()].map((b) => new THREE.Mesh(mergeGeometries(b), material));
  if (others.length) first.add(...others);
  parts.forEach((g) => g.dispose());
  return first;
}

/**
 * The material of everything indoors: bronze, plaster and wood with scratches, stains and
 * dents. The light of the lamps is looked up in a grid, so any number of them costs the same.
 */
export function createBronze(renderer: THREE.WebGLRenderer, small: boolean, lite = false) {
  const env = lite ? null : reflections(renderer);
  const glow = createGlow(small);
  const shared = {
    ...NOISE_UNIFORMS,
    ...glow.uniforms,
    /** Where the control room begins, along z. */
    room: { value: -80 },
    home: { value: new THREE.Vector3() },
  };
  const material = (options: THREE.MeshStandardMaterialParameters = {}, tinted = true, grime = true): THREE.Material => {
    if (lite) return plainly(shared, options, tinted, grime);
    const m = new THREE.MeshStandardMaterial({ envMap: env!.texture, envMapIntensity: 0.27, ...options });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", `#include <common>\nvarying vec3 wp; ${tinted ? "attribute vec3 tint; attribute vec2 finish; varying vec3 paint; varying vec2 made;" : ""}`)
        .replace("#include <project_vertex>", `#include <project_vertex>\nwp = (modelMatrix * vec4(transformed, 1.0)).xyz; ${tinted ? "paint = tint; made = finish;" : ""}`);
      s.fragmentShader = s.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 wp; uniform float room; uniform vec3 home; uniform vec3 low; uniform vec3 span; uniform highp sampler3D glow; uniform highp sampler3D aim; ${tinted ? "varying vec3 paint; varying vec2 made;" : ""}
          ${NOISE}
          float grit(vec3 p) { return noise(p * 3.1) * 0.5 + noise(p * 11.0 + 4.0) * 0.3 + noise(p * 37.0) * 0.2; }`,
        )
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          vec3 at = wp - home;
          ${tinted ? "diffuseColor.rgb *= paint;" : ""}
          float grain = grit(at);
          float stain = noise(at * 0.8 + 9.0) * 0.6 + noise(vec3(at.x * 6.0, at.y * 0.5, at.z * 6.0)) * 0.4;
          ${grime ? "diffuseColor.rgb *= (0.55 + 0.8 * grain) * (0.62 + 0.72 * stain);" : ""}
          ${tinted ? PATTERNS : ""}`,
        )
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\nroughnessFactor = clamp(${tinted ? "made.y" : "roughnessFactor"} * ${grime ? small ? "(0.62 + 0.8 * grain)" : "(0.62 + 0.8 * grit(at * 1.4 + 2.0))" : "1.0"}, 0.08, 1.0);`)
        .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\n${tinted ? "metalnessFactor = made.x < 0.5 ? 0.0 : made.x;" : ""}`)
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          {
            vec3 dx = dFdx(vViewPosition), dy = dFdy(vViewPosition);
            float hx = dFdx(grain), hy = dFdy(grain);
            vec3 r1 = cross(dy, normal), r2 = cross(normal, dx);
            float det = dot(dx, r1);
            float fine = smoothstep(26.0, 6.0, length(vViewPosition));
            normal = normalize(abs(det) * normal + sign(det) * (hx * r1 + hy * r2) * ${grime ? "0.016" : "0.0"} * fine);
          }`,
        )
        .replace(
          "#include <lights_fragment_end>",
          `#include <lights_fragment_end>
          float away = length(vViewPosition);
          {
            vec3 n = inverseTransformDirection(normal, viewMatrix);
            vec3 e = normalize(cameraPosition - wp);
            vec3 shiny = mix(vec3(0.04), diffuseColor.rgb, metalnessFactor);
            vec3 dull = diffuseColor.rgb * (1.0 - metalnessFactor);
            float rough = max(0.06, roughnessFactor * roughnessFactor);
            float indoors = smoothstep(0.4, -1.4, at.z);
            float inRoom = smoothstep(room + 0.5, room - 5.0, at.z);
            // Half a step away from the wall, so that no light comes through it.
            vec3 cell = (at + n * 0.45 - low) / span;
            vec4 lit = texture(glow, cell);
            vec3 from = texture(aim, cell).xyz;
            float one = length(from);
            vec3 sum = lit.rgb * ((1.0 - one) * 0.5 + max(0.0, dot(n, from) * 0.82 + one * 0.18)) * indoors * (1.0 - inRoom);
            vec3 mid = normalize(from / max(one, 0.001) + e);
            float d = max(0.0, dot(n, mid));
            // The grid is coarse, so even a polished wall gets a soft glint.
            float soft = max(rough, 0.2);
            float k = d * d * (soft * soft - 1.0) + 1.0;
            vec3 glint = lit.rgb * min(5.0, soft * soft / (k * k) * 0.25) * max(0.0, dot(n, from)) * indoors * (1.0 - inRoom);
            // The control room is lit by its round ceiling lamp, and by the tree outside the window.
            sum += inRoom * vec3(1.0, 0.72, 0.46) * (0.34 + max(0.0, n.y) * 0.75 + max(0.0, n.z) * 0.5 + abs(n.x) * 0.25);
            sum += inRoom * vec3(0.4, 0.55, 1.0) * max(0.0, -n.z) * 0.3;
            // The glass roof over the door.
            float roof = 1.0 - indoors;
            sum += roof * vec3(0.5, 0.52, 0.5) * (0.03 + max(0.0, dot(n, normalize(vec3(0.35, 0.7, 0.6)))) * 0.16);
            // Corners keep their shadow.
            float above = at.y - floor((at.y + 0.02) / ${FLOOR.toFixed(1)}) * ${FLOOR.toFixed(1)};
            float dark = 1.0 - 0.55 * exp(-(max(0.0, above) + lit.a) * 1.5) * indoors * (1.0 - inRoom);
            reflectedLight.directDiffuse = reflectedLight.directDiffuse + dull * sum * dark;
            reflectedLight.directSpecular += shiny * glint * dark + shiny * sum * metalnessFactor * 0.32 * dark;
            reflectedLight.indirectSpecular *= dark * (1.0 - inRoom * 0.55);
            reflectedLight.indirectDiffuse *= dark * (1.0 - inRoom * 0.7);
          }`,
        )
        .replace(
          "#include <opaque_fragment>",
          `{
            float thick = 1.0 - exp(-max(0.0, away - 5.0) * 0.0125);
            outgoingLight = mix(outgoingLight, vec3(0.05, 0.024, 0.009), thick);
          }
          #include <opaque_fragment>`,
        );
    };
    m.customProgramCacheKey = () => `bronze${tinted ? "-tinted" : ""}${grime ? "" : "-clean"}`;
    return m;
  };
  const common = material();

  /** Collects parts of any colour and finish, and turns them into a single mesh. */
  const joiner = () => {
    const parts: THREE.BufferGeometry[] = [];
    const add = (g: THREE.BufferGeometry, tint: number, finish: Finish = METAL) => {
      const plain = g.index ? g.toNonIndexed() : g;
      if (plain !== g) g.dispose();
      const color = new THREE.Color(tint);
      const n = plain.attributes.position.count;
      const tints = new Float32Array(n * 3);
      const kinds = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        color.toArray(tints, i * 3);
        kinds.set(finish, i * 2);
      }
      plain.setAttribute("tint", new THREE.BufferAttribute(tints, 3));
      plain.setAttribute("finish", new THREE.BufferAttribute(kinds, 2));
      plain.deleteAttribute("uv");
      parts.push(plain);
    };
    return {
      add,
      /** A block with its edges worn round. */
      box: (w: number, h: number, d: number, x: number, y: number, z: number, tint: number, finish: Finish = METAL, round = 0.04) =>
        add(new RoundedBoxGeometry(w, h, d, small ? 1 : 2, Math.min(round, w / 2.1, h / 2.1, d / 2.1)).translate(x, y, z), tint, finish),
      rod: (r: number, long: number, x: number, y: number, z: number, along: "x" | "y" | "z", tint: number, finish: Finish = METAL) => {
        const g = new THREE.CylinderGeometry(r, r, long, small ? 10 : 18);
        if (along === "x") g.rotateZ(Math.PI / 2);
        if (along === "z") g.rotateX(Math.PI / 2);
        add(g.translate(x, y, z), tint, finish);
      },
      mesh: () => {
        if (lite) return inBlocks(parts, common);
        const mesh = new THREE.Mesh(mergeGeometries(parts), common);
        mesh.castShadow = mesh.receiveShadow = true;
        parts.forEach((p) => p.dispose());
        return mesh;
      },
    };
  };
  return {
    material,
    joiner,
    shared,
    /** Puts the lamps in place. */
    shine: glow.shine,
    reflections: env?.texture ?? null,
    dispose() {
      env?.dispose();
      glow.dispose();
      common.dispose();
    },
  };
}

/** A surface through rows of points; every row has the same number of them. */
export function sheet(rows: THREE.Vector3[][], flip = false) {
  const wide = rows[0].length;
  const g = new THREE.BufferGeometry().setFromPoints(rows.flat());
  const index: number[] = [];
  for (let r = 0; r < rows.length - 1; r++)
    for (let i = 0; i < wide - 1; i++) {
      const a = r * wide + i;
      const b = a + wide;
      if (flip) index.push(a, b, a + 1, b, b + 1, a + 1);
      else index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
