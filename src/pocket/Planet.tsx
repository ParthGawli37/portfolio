import { useEffect, useRef, useState } from "react";
import Orb from "../multiverse/Orb";
import type { Universe } from "../multiverse/universes";
import { mapsOf } from "./media";

const VERTEX = `attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }`;
/** One ball, its air and its rings, on one flat square: the light of the big scene without its weight. */
const FRAGMENT = `precision highp float;
  uniform vec2 heart; uniform float girth; uniform float spin; uniform float time; uniform float ringed; uniform float shines; uniform float cloudy;
  uniform vec3 air; uniform vec3 glow; uniform vec3 ring; uniform sampler2D ground; uniform sampler2D shape;
  const float SKIN = 1.42;
  const vec3 sun = vec3(-0.52, 0.5, 0.69);
  float hash(float x) { return fract(sin(x * 127.1) * 43758.5453); }
  float wave(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
  vec3 film(vec3 c) { c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 0.86) * 0.95; return pow(clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0), vec3(1.0 / 2.2)); }
  // The light of the rings, and how near they are there.
  vec4 band(vec2 p) {
    const vec3 n = vec3(0.14, 0.92, 0.366);
    float z = -(n.x * p.x + n.y * p.y) / n.z;
    vec3 q = vec3(p, z);
    float r = length(q), k = (r - 1.5) / 0.75;
    if (k < 0.0 || k > 1.0) return vec4(0.0, 0.0, 0.0, z);
    float grooves = wave(r * 42.0) * 0.6 + wave(r * 11.0) * 0.6;
    float lit = max(smoothstep(0.86, 1.05, length(cross(q, sun))), step(0.0, dot(q, sun)));
    float a = smoothstep(0.0, 0.08, k) * smoothstep(1.0, 0.8, k) * smoothstep(0.25, 0.9, grooves) * 0.75;
    return vec4(vec3(0.08 + lit * 0.9) * a, z);
  }
  void main() {
    vec2 p = (gl_FragCoord.xy - heart) / girth;
    float r2 = dot(p, p);
    vec3 light = vec3(0.0); float solid = 0.0, front = 0.0;
    if (r2 < 1.0) {
      front = sqrt(1.0 - r2);
      vec3 n = vec3(p, front);
      // Leaning a little, and turning
      float c = cos(0.36), s = sin(0.36);
      vec3 m = vec3(c * n.x + s * n.y, c * n.y - s * n.x, n.z);
      float b = acos(clamp(m.y, -1.0, 1.0));
      vec2 at = vec2(atan(m.x, m.z) / 6.2831853 + spin, 1.0 - b / 3.1415927);
      vec4 g = texture2D(ground, at), h = texture2D(shape, at);
      const vec2 e = vec2(1.0 / 1024.0, 1.0 / 512.0);
      float east = texture2D(shape, at + vec2(e.x, 0.0)).r - texture2D(shape, at - vec2(e.x, 0.0)).r;
      float north = texture2D(shape, at + vec2(0.0, e.y)).r - texture2D(shape, at - vec2(0.0, e.y)).r;
      vec3 side = normalize(vec3(n.z, 0.0, -n.x)), up = cross(n, side);
      vec3 rough = normalize(n - (side * east + up * north) * 2.6);
      vec3 base = g.rgb * g.rgb;
      float land = step(0.505, h.r);
      float cloud = clamp(max(texture2D(shape, at + vec2(time * 0.0016, 0.0)).g, texture2D(shape, at + vec2(0.31 - time * 0.0007, 0.0)).g * 0.45) * cloudy, 0.0, 1.0);
      float grey = dot(base, vec3(0.3, 0.59, 0.11));
      base = max(vec3(0.0), mix(vec3(grey), base, 1.05)) * (0.42 + 0.7 * smoothstep(0.0, 0.7, grey));
      float facing = dot(n, sun), day = smoothstep(-0.12, 0.35, facing);
      light = base * (max(0.0, dot(rough, sun)) * 1.15 * smoothstep(-0.1, 0.15, facing) + 0.05);
      light += (1.0 - land) * (1.0 - cloud) * pow(max(0.0, reflect(-sun, rough).z), 60.0) * vec3(1.0, 0.9, 0.75) * 0.7;
      light = mix(light, vec3(0.86, 0.88, 0.92) * (max(0.0, facing) * 0.62 + 0.008), cloud * 0.74);
      light += glow * h.b * mix(2.6 * (1.0 - day), 0.25 + 1.5 * (1.0 - day), shines) * (1.0 - cloud * 0.75);
      float rim = 1.0 - front;
      light += air * (pow(rim, 3.6) * 1.15 * day + pow(rim, 7.0) * 0.25);
      solid = smoothstep(1.0, 1.0 - 3.0 / girth, sqrt(r2));
      light *= solid;
    }
    if (solid < 1.0) {
      float r = sqrt(r2);
      float lit = smoothstep(-0.7, 0.8, dot(p / max(r, 0.001), sun.xy));
      light += air * exp(-(max(r, 1.0) - 1.0) * 13.0) * (0.1 + lit * 0.75) * (1.0 - solid);
    }
    if (ringed > 0.5) {
      vec4 q = band(p);
      if (r2 > 1.0 || q.w > front) { light += ring * q.rgb; solid = max(solid, q.r); }
    }
    // The skin of its universe: clear in the middle, oily at the edge.
    float skin = sqrt(r2) / SKIN;
    if (skin < 1.0 && ringed < 0.5) {
      float edge = 1.0 - sqrt(1.0 - skin * skin);
      float swirl = wave(p.x * 1.3 + time * 0.09) + wave(p.y * 1.7 - time * 0.07 + 9.0);
      vec3 oil = 0.5 + 0.5 * cos(6.2831 * (edge * 1.4 + swirl * 0.45 + vec3(0.0, 0.33, 0.62)));
      light += mix(air, oil, 0.6) * (pow(edge, 4.0) * 0.5 + pow(edge, 14.0) * 0.6) * smoothstep(1.0, 0.985, skin) * (1.0 - solid * 0.6);
    }
    vec3 c = film(light);
    gl_FragColor = vec4(c, max(solid, max(c.r, max(c.g, c.b))));
  }`;

const parts = (hex: string) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
/** Seconds the old planet needs to go, and the new one to come. */
const AWAY = 0.24;
const COME = 0.7;

interface Props {
  world: Universe;
  /** The painted planet it looks like: its own, or one with the same climate if it is new. */
  painted: string;
  calm: boolean;
  /** It may come now. */
  shown: boolean;
}

/** The earth of a project. It turns by itself, and a finger can turn it. */
export default function Planet({ world, painted, calm, shown }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [plain, setPlain] = useState(false);
  const want = useRef({ world, painted, calm, shown });
  want.current = { world, painted, calm, shown };
  const wake = useRef(() => {});

  useEffect(() => {
    const el = canvas.current!;
    const gl = el.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "low-power" });
    if (!gl) return setPlain(true);
    const program = gl.createProgram()!;
    for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(program));
      return setPlain(true);
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(program, 0, "at");
    gl.vertexAttribPointer(gl.getAttribLocation(program, "at"), 2, gl.FLOAT, false, 0, 0);
    const u = (name: string) => gl.getUniformLocation(program, name);
    const at = Object.fromEntries(["heart", "girth", "spin", "time", "ringed", "shines", "cloudy", "air", "glow", "ring", "ground", "shape"].map((n) => [n, u(n)]));
    gl.uniform1i(at.ground, 0);
    gl.uniform1i(at.shape, 1);
    const textures = [0, 1].map((i) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    });

    let live = true;
    let drawing = 0;
    /** The one that can be seen, and how much of it there is. */
    let now: Universe | null = null;
    let size = 0;
    let loading = "";
    let spin = 0;
    let push = 0;
    let time = 0;
    let last = 0;
    const load = async (next: Universe, name: string) => {
      loading = next.id;
      const maps = mapsOf(name);
      if (!maps) return setPlain(true);
      const pictures = await Promise.all(
        maps.map(async (src) => {
          const picture = new Image();
          picture.src = src;
          await picture.decode();
          return picture;
        }),
      ).catch(() => null);
      if (!live || loading !== next.id) return;
      if (!pictures) return setPlain(true);
      pictures.forEach((picture, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, textures[i]);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, picture);
      });
      const { climate, colors, growth, ringed } = next;
      gl.uniform3fv(at.air, parts(climate.air).map((v) => v * (0.62 + 0.38 * growth)));
      gl.uniform3fv(at.glow, parts(climate.shine ?? colors[3]));
      gl.uniform3fv(at.ring, parts(climate.heights).map((v) => (v * 0.65 + 0.35) * 0.6));
      gl.uniform1f(at.cloudy, climate.clouds);
      gl.uniform1f(at.shines, climate.shine ? 1 : 0);
      gl.uniform1f(at.ringed, ringed ? 1 : 0);
      now = next;
      spin = next.seed;
      size = 0;
      go();
    };
    const resize = () => {
      const sharp = Math.min(window.devicePixelRatio || 1, 1.75);
      el.width = Math.round(el.clientWidth * sharp);
      el.height = Math.round(el.clientHeight * sharp);
      go();
    };
    function draw(t: number) {
      drawing = 0;
      if (!live) return;
      const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
      last = t;
      const { world: next, painted: name, calm: still, shown: come } = want.current;
      const right = now?.id === next.id;
      if (!right && size <= 0 && loading !== next.id) void load(next, name);
      size = still ? Number(right && come) : Math.max(0, Math.min(1, size + (right && come ? dt / COME : -dt / AWAY)));
      time += still ? 0 : dt;
      push *= Math.exp(-2.2 * dt);
      spin += (still ? 0 : dt * 0.006) + push * dt;
      const [w, h] = [el.width, el.height];
      gl!.viewport(0, 0, w, h);
      gl!.clearColor(0, 0, 0, 0);
      gl!.clear(gl!.COLOR_BUFFER_BIT);
      if (now && size > 0) {
        const low = w > h;
        const round = (low ? h * 0.3 : Math.min(w * 0.345, h * 0.3)) * (now.ringed ? 0.76 : 1);
        gl!.uniform2f(at.heart, w * (low ? 0.7 : 0.5), h * (low ? 0.5 : 0.56));
        gl!.uniform1f(at.girth, Math.max(1, round * (1 - (1 - size) ** 3)));
        gl!.uniform1f(at.spin, spin);
        gl!.uniform1f(at.time, time + now.seed * 100);
        gl!.drawArrays(gl!.TRIANGLES, 0, 3);
      }
      // A still planet is drawn once, and nothing is drawn while there is none.
      if (!still || (right && come && size < 1) || Math.abs(push) > 0.001) if (size > 0 || (right && come)) go();
      if (!drawing) last = 0;
    }
    const go = () => void (drawing ||= requestAnimationFrame(draw));
    wake.current = go;

    let finger: { id: number; x: number; t: number } | null = null;
    const down = (e: PointerEvent) => e.isPrimary && !(e.target instanceof Element && e.target.closest("input, dialog, .gd")) && (finger = { id: e.pointerId, x: e.clientX, t: e.timeStamp });
    const move = (e: PointerEvent) => {
      if (finger?.id !== e.pointerId) return;
      const by = -((e.clientX - finger.x) / el.clientWidth) * 0.42;
      spin += by;
      push = Math.max(-0.5, Math.min(0.5, (by / Math.max(8, e.timeStamp - finger.t)) * 1000));
      finger = { id: e.pointerId, x: e.clientX, t: e.timeStamp };
      go();
    };
    const up = () => void (finger = null);
    window.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    const lost = (e: Event) => (e.preventDefault(), setPlain(true));
    el.addEventListener("webglcontextlost", lost);
    const watch = new ResizeObserver(resize);
    watch.observe(el);
    go();
    return () => {
      live = false;
      cancelAnimationFrame(drawing);
      watch.disconnect();
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      el.removeEventListener("webglcontextlost", lost);
      textures.forEach((t) => gl.deleteTexture(t));
      gl.deleteProgram(program);
    };
  }, []);
  useEffect(() => wake.current(), [world, shown, calm]);

  if (plain)
    return (
      <div className="pk-plain" data-shown={shown || undefined}>
        <Orb world={world} size="min(70vw, 60vh)" />
      </div>
    );
  return <canvas ref={canvas} className="pk-planet" aria-hidden="true" />;
}
