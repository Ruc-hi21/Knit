// The night scene. Every object is made of the same knit stitches, which unravel
// as one long strand and re-knit into the next shape: envelope > rose > stars.
import { letterStitches } from './knit.js';

const F = 12;          // floats per shape stitch: position, half-width vector, half-height vector, colour
const G = 14;          // floats per drawn instance: the above + star amount + seed
const DIST = 7, FOV = 38 * Math.PI / 180;
const HH = Math.tan(FOV / 2) * DIST;                 // visible half height at z = 0
const EW = 3.2, EH = 2.08, FLAP = 1.2, DIP = 0.45;   // envelope size
const PETALS = 26, MOTES = 70;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const LIGHT = norm([-0.4, 0.75, 0.65]);

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CREAM = hex('#eadcbf'), SEAM = hex('#a8946c'), BERRY = hex('#c0203f'), LINING = hex('#7e1a2e'), GREEN = hex('#3f8a51');

// ---------- shapes ----------

function buildEnvelope(name) {
  const rand = rng(7), out = [], cw = 0.05, ch = 0.04;
  const cols = Math.round(EW / cw), rows = Math.round(EH / ch);
  const add = (kind, x, y, z, w, h, col, k = 1, shadow = 1) => {
    const s = k * (0.93 + rand() * 0.12);
    // Lean each stitch slightly so rows overlap like shingles
    out.push({ kind, y, x, shadow, f: [x, y, z, w * 0.56, 0, 0, 0, h * 0.86, -h * 0.16, col[0] * s, col[1] * s, col[2] * s] });
  };
  const knitted = name && letterStitches(name.trim()) && name.trim().length <= 10 ? letterStitches(name.trim()) : null;
  const text = new Set(knitted?.cells.map(([c, r]) => `${c + Math.round((cols - knitted.width) / 2)},${r + rows - 12}`));

  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = (c + 0.5) * cw - EW / 2, y = EH / 2 - (r + 0.5) * ch, side = 1 - Math.abs(x) / (EW / 2);
    const dot = (c + (r >> 2) * 2) % 6 === 0 && r % 4 === 0;
    add(0, x, y, -0.05, cw, ch, dot ? CREAM : LINING, 0.8);
    if (y < EH / 2 - DIP * side) {
      const fromFold = Math.abs(y + EH / 2 - side * EH * 0.52);
      const shadow = clamp((EH / 2 - FLAP * side - y) / 0.16, 0.62, 1);
      let col = CREAM, k = 0.86 + 0.14 * side;
      if (fromFold < 0.028 && side < 0.8) col = SEAM;
      if (text.has(`${c},${r}`)) { col = BERRY; k = 1; }
      add(1, x, y, 0, cw, ch, col, k, shadow);
    }
    const edge = y - (EH / 2 - FLAP * side);
    if (edge > 0) add(2, x, y, 0.05, cw, ch, edge < 0.05 ? SEAM : CREAM, 1.06);
  }
  // Heart seal, two halves
  const hw = 0.036, hh = 0.029, R = 0.27, cy = EH / 2 - FLAP + 0.1;
  for (let y = R * 1.3; y > -R * 1.2; y -= hh) for (let x = -R * 1.3 + hw / 2; x < R * 1.3; x += hw) {
    const u = x / R, v = y / R, d = (u * u + v * v - 1) ** 3 - u * u * v * v * v;
    if (d > 0) continue;
    const dome = Math.sqrt(clamp(-d * 1.4)) * 0.09;
    const crack = Math.sin(v * 9) * 0.03;
    add(x < crack ? 3 : 4, x, y + cy, 0.09 + dome, hw, hh, BERRY, 0.62 + dome * 5.5 + clamp(-u * 0.14 + v * 0.14, -0.1, 0.2));
  }
  out.sort((a, b) => b.y - a.y || a.x - b.x);
  return out;
}

function buildRose() {
  const rand = rng(21), out = [];
  const put = (p, right, up, w, h, col, extra = 1, order = p[1]) => {
    right = norm(right); up = norm(up);
    let n = norm(cross(right, up));
    if (n[2] < 0) n = n.map((v) => -v);
    const lit = 0.42 + 0.68 * clamp(n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
    const k = lit * extra * (0.9 + rand() * 0.2);
    out.push({ y: order, f: [...p, ...right.map((v) => v * w * 0.58), ...up.map((v, i) => v * h * 0.86 - n[i] * h * 0.12), ...col.map((c) => c * k)] });
  };

  // Bloom: a spiral petal surface, knitted in rounds
  const S = 0.86, base = [0.03, 0.72, 0], tilt = 0.5, ct = Math.cos(tilt), st = Math.sin(tilt);
  const surf = (x, th) => {
    const phi = (Math.PI / 2) * Math.exp(-th / (8 * Math.PI));
    const m = (((3.6 * th) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const X = 1 - 0.5 * (1.25 * (1 - m / Math.PI) ** 2 - 0.25) ** 2;
    const y = 1.95653 * x * x * (1.27689 * x - 1) ** 2 * Math.sin(phi);
    const r = X * (x * Math.sin(phi) + y * Math.cos(phi)), h = X * (x * Math.cos(phi) - y * Math.sin(phi));
    const a = r * Math.sin(th), b = r * Math.cos(th);
    return [base[0] + S * a, base[1] + S * (h * ct - b * st), S * (h * st + b * ct)];
  };
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const cw = 0.05, ch = 0.041;
  for (let x = 0.12; x <= 1.0001; x += ch / S) {
    let th = -1.4 * Math.PI;
    while (th < 15 * Math.PI) {
      const p = surf(x, th), right = sub(surf(x, th + 0.01), p), up = sub(surf(x + 0.004, th), surf(x - 0.004, th));
      const rim = smooth(clamp((x - 0.86) / 0.14)), depth = lerp(0.35, 1, smooth(clamp((x - 0.15) / 0.75)));
      const outer = clamp(1 - (th + 2 * Math.PI) / (17 * Math.PI));
      const col = [lerp(0.82, 0.98, rim), lerp(0.05, 0.2, rim), lerp(0.13, 0.27, rim)];
      put(p, right, up, cw, ch, col, depth * lerp(0.85, 1.1, outer), p[1] + 0.3);
      th += clamp(cw / (Math.hypot(...right) / 0.01), 0.02, 0.3);
    }
  }

  // Stem
  const stem = (y) => [0.03 + 0.1 * Math.sin((0.72 - y) * 1.25), y, 0];
  for (let y = -2.1; y < 0.72; y += 0.036) {
    const c = stem(y), rad = 0.058;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      put([c[0] + Math.cos(a) * rad, y, Math.sin(a) * rad], [-Math.sin(a), 0, Math.cos(a)], sub(stem(y + 0.01), c), 0.046, 0.036, GREEN, 0.85);
    }
  }
  // Leaves: base point, direction, length, width, turn toward the viewer
  const leaf = (o, ang, len, wid, turn) => {
    const d = [Math.cos(ang), Math.sin(ang), 0], s = norm([-Math.sin(ang) * Math.cos(turn), Math.cos(ang) * Math.cos(turn), Math.sin(turn)]);
    const lw = 0.036, lh = 0.03;
    const at = (t, v) => {
      const droop = -0.16 * t * t * len;
      return [o[0] + d[0] * t * len + s[0] * v, o[1] + d[1] * t * len + s[1] * v + droop, o[2] + s[2] * v + Math.abs(v) * 0.55 + 0.1 * Math.sin(t * 3)];
    };
    for (let t = 0; t < 1; t += lh / len) {
      const w = wid * Math.sin(Math.PI * t ** 0.75) * (1 + 0.07 * Math.sin(t * 40)), n = Math.max(1, Math.round((2 * w) / lw));
      for (let i = 0; i < n; i++) {
        const v = ((i + 0.5) / n - 0.5) * 2 * w, p = at(t, v);
        const vein = Math.abs(v) < lw * 0.55 || Math.abs(((t * 6 - Math.abs(v) * 9) % 1 + 1) % 1) < 0.16;
        put(p, sub(at(t, v + 0.01), p), sub(at(t + 0.02, v), p), lw, lh, vein ? [0.42, 0.68, 0.4] : GREEN, 1);
      }
    }
  };
  const twig = (a, b) => {
    const n = Math.ceil(Math.hypot(...sub(b, a)) / 0.026);
    for (let i = 0; i <= n; i++) {
      const p = a.map((v, j) => lerp(v, b[j], i / n)), up = sub(b, a);
      for (const o of [-0.014, 0.014]) put([p[0], p[1] + o, p[2] + 0.02], [-up[1], up[0], 0], up, 0.036, 0.03, GREEN, 0.9);
    }
  };
  const A = stem(-0.42), Aj = [A[0] - 0.42, -0.5, 0.08];
  twig(A, Aj); leaf(Aj, Math.PI * 1.03, 0.62, 0.21, 0.35); leaf([Aj[0] + 0.06, -0.48, 0.08], Math.PI * 0.64, 0.42, 0.14, 0.4); leaf([Aj[0] + 0.12, -0.5, 0.1], Math.PI * 1.42, 0.42, 0.14, 0.4);
  const B = stem(-1.0), Bj = [B[0] + 0.4, -1.03, 0.08];
  twig(B, Bj); leaf(Bj, -0.12, 0.6, 0.2, 0.35); leaf([Bj[0] - 0.06, -1.0, 0.08], Math.PI * 0.38, 0.42, 0.14, 0.4); leaf([Bj[0] - 0.12, -1.04, 0.1], Math.PI * 1.6, 0.4, 0.13, 0.4);
  // Thorns
  for (const [y, side] of [[0.3, -1], [-0.02, 1], [-0.75, -1], [-1.35, 1], [-1.65, -1]]) {
    const c = stem(y);
    for (let i = 0; i < 4; i++) put([c[0] + side * (0.06 + i * 0.018), y + i * 0.009, 0.02], [0, 1, 0], [side, 0.5, 0], 0.036 - i * 0.008, 0.026, [0.55, 0.42, 0.25]);
  }
  out.sort((a, b) => a.y - b.y);
  return out;
}

// ---------- shaders ----------

const VS = `#version 300 es
layout(location=0) in vec2 q; layout(location=1) in vec3 p; layout(location=2) in vec3 r; layout(location=3) in vec3 u;
layout(location=4) in vec3 c; layout(location=5) in vec2 s;
uniform mat4 uM; uniform float uGlow, uTime, uAspect;
out vec2 vQ; out vec3 vC; out float vS;
void main() {
  vQ = q; vC = c; vS = s.y;
  if (uGlow < .5) { gl_Position = uM * vec4(p + (r * q.x + u * q.y) * (1. - s.x), 1.); return; }
  gl_Position = uM * vec4(p, 1.);
  float size = length(r) * s.x * (s.y < 0. ? 11. : 17.);
  gl_Position.xy += q * size * vec2(1. / uAspect, 1.);
  if (s.y > 0.) vC *= .72 + .28 * sin(uTime * (.6 + fract(s.y * 7.3) * 1.6) + s.y * 40.);
}`;
const FS = `#version 300 es
precision highp float;
in vec2 vQ; in vec3 vC; in float vS; uniform float uGlow; out vec4 o;
void main() {
  if (uGlow > .5) {
    float d = length(vQ);
    float g = vS < 0. ? pow(max(0., 1. - d), 2.) : exp(-d * d * 90.) * 1.6 + exp(-d * 7.) * .45 + max(0., 1. - d) * .5 * exp(-min(abs(vQ.x), abs(vQ.y)) * 60.);
    float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5) / 255.;
    o = vec4(vC * g * smoothstep(1., .8, d) + (vS < 0. ? grain : 0.), 1.); return;
  }
  // One leg of the V, mirrored
  vec2 p = vec2(abs(vQ.x), vQ.y), a = vec2(.2, -.66), ba = vec2(.36, 1.28), pa = p - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.);
  vec2 off = pa - ba * h;
  float side = sign(off.x * ba.y - off.y * ba.x), t = length(off) / .33;
  float fuzz = .05 * sin(h * 47. + side * 2. + vS * 60.) * sin(h * 23. + vS * 31.);
  float w = max(fwidth(t), .001);
  float alpha = clamp((1. + fuzz - t) / w + .5, 0., 1.);
  if (alpha < .1) discard;
  float round_ = sqrt(max(0., 1. - t * t));
  float ply = sin(h * 15. + side * t * 2.2 + (vQ.x < 0. ? 1.5 : 0.));
  float detail = clamp(1.4 - w * 2., 0., 1.);
  vec3 col = vC * mix(.86, (.5 + .55 * round_) * (1. + .16 * ply), detail);
  o = vec4(col, alpha);
}`;

function program(gl) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

// ---------- scene ----------

export class Scene {
  constructor(canvas, reduced) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: true });
    if (!gl) throw new Error('webgl2');
    Object.assign(this, { canvas, gl, reduced, time: 0, tweens: [], pointer: 0, yaw: 0, running: false });
    this.prog = program(gl);
    this.u = Object.fromEntries(['uM', 'uGlow', 'uTime', 'uAspect'].map((n) => [n, gl.getUniformLocation(this.prog, n)]));
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    let off = 0;
    [3, 3, 3, 3, 2].forEach((n, i) => {
      gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, n, gl.FLOAT, false, G * 4, off * 4); gl.vertexAttribDivisor(i + 1, 1); off += n;
    });
    this.rose = buildRose();
    this.makePetals();
    this.reset('');
    addEventListener('resize', () => this.resize());
    addEventListener('pointermove', (e) => { this.pointer = (e.clientX / innerWidth) * 2 - 1; });
  }

  reset(name) {
    this.tweens.forEach((t) => t.done(false)); this.tweens = [];
    this.s = { split: 0, open: 0, drop: 0, bloom: 0, stars: 0 };
    const env = buildEnvelope(name), n = this.n = Math.max(env.length, this.rose.length), rand = rng(3);
    this.env = new Float32Array(n * F); this.ros = new Float32Array(n * F);
    this.kind = new Uint8Array(n); this.shadow = new Float32Array(n); this.rnd = new Float32Array(n);
    // Spread the shorter shape over the longer one; repeated stitches have no size
    const fill = (list, target, kinds) => {
      let last = -1;
      for (let i = 0; i < n; i++) {
        const j = Math.floor((i * list.length) / n), it = list[j];
        target.set(it.f, i * F);
        if (j === last) target.fill(0, i * F + 3, i * F + 9);
        if (kinds) { this.kind[i] = it.kind; this.shadow[i] = it.shadow; }
        last = j;
      }
    };
    fill(env, this.env, true); fill(this.rose, this.ros, false);
    for (let i = 0; i < n; i++) this.rnd[i] = rand();
    this.data = new Float32Array((n + PETALS * this.petalCells.length + MOTES + 1) * G);
    this.resize();
  }

  makePetals() {
    this.petalCells = [];
    for (let r = 0; r < 9; r++) for (let c = 0; c < 8; c++) {
      const x = (c - 3.5) / 4.4, y = (r - 4) / 4.4, w = 0.88 * Math.sin(Math.PI * ((y + 1) / 2) ** 1.5) ** 0.7;
      if (Math.abs(x) <= w) this.petalCells.push([x, y]);
    }
    const rand = rng(11);
    this.petals = Array.from({ length: PETALS }, () => Array.from({ length: 8 }, rand));
    this.motes = Array.from({ length: MOTES }, () => Array.from({ length: 5 }, rand));
  }

  buildStars() {
    const n = this.n, rand = rng(99), T = this.star = new Float32Array(n * F), glow = this.glow = new Float32Array(n);
    const hw = this.hw, put = (i, x, y, z, size, col) => { T.set([x, y, z, size, 0, 0, 0, size, 0, ...col], i * F); glow[i] = 1; };
    const few = clamp(this.aspect, 0.45, 1);           // narrower sky, fewer stars
    const tints = [[1, 0.93, 0.78], [1, 0.8, 0.62], [0.78, 0.86, 1], [1, 0.97, 0.92]];
    for (let i = 0; i < n; i++) {
      const pick = rand(), z = -1 - rand() * 2, k = (DIST - z) / DIST * 1.12;
      if (pick < 0.13 * few) put(i, (rand() * 2 - 1) * hw * k, (rand() * 2 - 1) * HH * k, z, 0.007 + rand() ** 5 * 0.03, tints[(rand() * 4) | 0]);
      else if (pick > 1 - 0.37 * few) {                          // soft band across the sky
        const t = rand() * 2 - 1, spread = (rand() + rand() + rand() - 1.5) * 0.85;
        put(i, t * hw * k * 1.1 - spread * 0.4, t * HH * 0.55 + spread + 0.1, z, 0.004 + rand() * 0.004, [0.62, 0.45, 0.56]);
      } else put(i, (rand() * 2 - 1) * hw * 1.3, (rand() * 2 - 1) * HH * 1.3, z, 0, [0, 0, 0]);
    }
    // A heart constellation joined by red yarn
    const R = Math.min(1.05, hw * 0.78), nodes = 14, cy = 0.62;
    const curve = (a) => [16 * Math.sin(a) ** 3 / 17 * R, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17 * R + cy];
    const path = [[0, ...curve(0)]];                 // [distance so far, x, y]
    for (let k = 1; k <= 600; k++) {
      const q = curve((k / 600) * Math.PI * 2), b = path[k - 1];
      path.push([b[0] + Math.hypot(q[0] - b[1], q[1] - b[2]), ...q]);
    }
    const heart = (k) => path.find((q) => q[0] >= (k / nodes) * path[600][0] - 1e-6).slice(1);
    const segs = [];
    for (let k = 0; k < nodes; k++) {
      const a = heart(k), b = heart(k + 1), len = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.floor((len - 0.09) / 0.05);
      segs.push({ node: a });
      for (let j = 0; j < m; j++) {
        const t = (0.045 + (j + 0.5) * ((len - 0.09) / m)) / len;
        segs.push({ p: [lerp(a[0], b[0], t), lerp(a[1], b[1], t)], d: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] });
      }
    }
    segs.forEach((g, k) => {
      const i = Math.floor(((k + 0.5) / segs.length) * n);
      if (g.node) put(i, g.node[0], g.node[1], 0.02, 0.05, [1, 0.88, 0.66]);
      else { T.set([...g.p, 0, -g.d[1] * 0.026, g.d[0] * 0.026, 0, g.d[0] * 0.034, g.d[1] * 0.034, 0, 0.85, 0.14, 0.26], i * F); glow[i] = 0; }
    });
  }

  resize() {
    const w = innerWidth, h = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    this.aspect = w / h; this.hw = HH * this.aspect;
    this.envScale = Math.min(1, (this.hw * 1.8) / EW);
    this.roseScale = Math.min(0.93, (this.hw * 0.94) / 1.1);
    this.envY = 0.15;
    this.dropY = -0.5 * HH - (EH / 2 - DIP) * this.envScale;
    if (this.n) this.buildStars();
    this.onresize?.();
  }

  /** Screen geometry of the open envelope's pocket, so the paper can sit inside it. */
  pocket() {
    const px = innerHeight / (2 * HH), y = (v) => innerHeight / 2 - v * px, s = this.envScale;
    const top = this.dropY + (EH / 2) * s;
    return { dip: y(top - DIP * s), top: y(top), half: (EW / 2) * s * px };
  }

  to(values, seconds, delay = 0) {
    if (this.reduced) { Object.assign(this.s, values); return Promise.resolve(true); }
    return Promise.all(Object.entries(values).map(([key, end]) => new Promise((done) => {
      this.tweens.push({ key, end, from: null, at: this.time + delay, dur: seconds, done });
    }))).then((r) => r.every(Boolean));
  }

  start() {
    if (this.running) return;
    this.running = true;
    let last = performance.now();
    const tick = (now) => {
      if (!this.running) return;
      this.step(Math.min(0.2, Math.max(0, now - last) / 1000)); last = now;
      this.draw();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  stop() { this.running = false; }

  step(dt) {
    this.time += dt;
    this.tweens = this.tweens.filter((t) => {
      if (this.time < t.at) return true;
      t.from ??= this.s[t.key];
      const k = clamp((this.time - t.at) / t.dur);
      this.s[t.key] = lerp(t.from, t.end, t.key === 'bloom' || t.key === 'stars' ? k : smooth(k));
      if (k === 1) t.done(true);
      return k < 1;
    });
    this.yaw += (this.pointer * 0.22 - this.yaw) * Math.min(1, dt * 2.5);
  }

  draw() {
    const { gl, s, n, env, ros, star, glow, kind, rnd, data } = this, time = this.reduced ? 0 : this.time;
    const eS = this.envScale, eY = lerp(this.envY + 0.035 * Math.sin(time * 0.9), this.dropY, s.drop), rS = this.roseScale;
    const ang = s.open * Math.PI * 0.94, ca = Math.cos(ang), sa = Math.sin(ang), hinge = EH / 2, sealY = EH / 2 - FLAP + 0.1;
    const A = new Float64Array(12);
    for (let i = 0; i < n; i++) {
      const e = i * F, o = i * G, ord = i / n;
      const t1 = smooth(clamp(s.bloom * 2.6 - ord * 1.6));
      const t2 = s.stars === 0 ? 0 : smooth(clamp(s.stars * 2.4 - (1 - ord) * 0.9 - rnd[i] * 0.5));
      if (t1 < 1) {
        for (let k = 0; k < 12; k++) A[k] = env[e + k];
        const kd = kind[i];
        if (kd === 1) {
          const dark = lerp(this.shadow[i], 1, s.open);
          A[9] *= dark; A[10] *= dark; A[11] *= dark;
        } else if (kd === 2) {
          const dy = A[1] - hinge, z0 = A[2] * ca, uy = A[7], uz = A[8];
          A[1] = hinge + dy * ca; A[2] = z0 - dy * sa;
          A[7] = uy * ca - uz * sa; A[8] = -uy * sa + uz * ca;
          if (ca < 0) { A[9] *= 0.62; A[10] *= 0.2; A[11] *= 0.3; A[8] = -Math.abs(A[8]); }
        } else if (kd > 2) {
          const d = kd === 3 ? -1 : 1, q = s.split, r = -d * q * 0.55, c = Math.cos(r), sn = Math.sin(r);
          const x = A[0], y = A[1] - sealY;
          A[0] = x * c - y * sn + d * q * 0.52; A[1] = sealY + x * sn + y * c - q * q * 0.12 - s.drop * 2.4; A[2] += q * 0.05;
          const rx = A[3], uy = A[7]; A[3] = rx * c; A[4] = rx * sn; A[6] = -uy * sn; A[7] = uy * c;
        }
        for (let k = 0; k < 9; k++) A[k] *= eS;
        A[1] += eY;
      }
      if (t1 > 0) {
        // The strand between shapes: neighbouring stitches share a path, so it reads as yarn
        const m = Math.sin(t1 * Math.PI), a = ord * 26 + time * 0.5, loop = Math.min(1.1, this.hw * 0.62);
        for (let k = 0; k < 9; k++) A[k] = t1 < 1 ? lerp(A[k], ros[e + k] * rS, t1) : ros[e + k] * rS;
        for (let k = 9; k < 12; k++) A[k] = t1 < 1 ? lerp(A[k], ros[e + k], t1) : ros[e + k];
        if (t1 < 1) {
          const pull = m * 0.8, jx = (rnd[i] - 0.5) * 0.05;
          A[0] = lerp(A[0], Math.cos(a) * loop + jx, pull);
          A[1] = lerp(A[1], lerp(-1.1, 0.9, t1) + Math.sin(a * 0.7) * 0.55 + jx, pull);
          A[2] = lerp(A[2], Math.sin(a) * 0.8, pull);
        }
        A[1] += 0.24 * t1;
      }
      let g = 0;
      if (t2 > 0) {
        const m = Math.sin(t2 * Math.PI), a = rnd[i] * 6.283;
        for (let k = 0; k < 12; k++) A[k] = lerp(A[k], star[e + k], t2);
        A[0] += Math.cos(a) * m * 0.35; A[1] += m * 0.35 * Math.sin(a) + m * 0.25; A[2] += m * rnd[i] * 1.2;
        g = glow[i] * smooth(clamp((t2 - 0.45) / 0.55));
      }
      for (let k = 0; k < 12; k++) data[o + k] = A[k];
      data[o + 12] = g; data[o + 13] = 0.001 + rnd[i];
    }

    // Drifting knitted petals
    let o = n * G;
    const show = 1 - smooth(clamp(s.stars * 2)), dim = 0.8 + 0.4 * smooth(clamp(s.bloom * 1.5));
    for (const p of this.petals) {
      const z = -2.2 + p[0] * 3, k = (DIST - z) / DIST, span = HH * k * 2 + 0.6;
      const y = span / 2 - ((p[1] * span + time * (0.07 + p[2] * 0.1)) % span);
      const x = (p[3] * 2 - 1) * this.hw * k * 1.05 + Math.sin(time * 0.4 + p[4] * 9) * 0.2;
      const a = p[5] * 6.28 + time * 0.25 * (p[6] - 0.5) * 2, tip = Math.sin(time * 0.6 + p[7] * 6) * 0.8;
      const c = Math.cos(a), q = Math.sin(a), f = Math.cos(tip), sz = (0.055 + p[4] * 0.045) * show;
      const lum = dim * (0.35 + p[0] * 0.6);
      for (const [px, py] of this.petalCells) {
        const X = px * f, Y = py, Z = px * Math.sin(tip) + px * px * 0.5;
        data.set([x + (X * c - Y * q) * sz, y + (X * q + Y * c) * sz, z + Z * sz, c * f * sz * 0.14, q * f * sz * 0.14, Math.sin(tip) * sz * 0.14,
          -q * sz * 0.2, c * sz * 0.2, 0, 0.72 * lum * (0.85 + py * 0.25), 0.07 * lum, 0.15 * lum, 0, 0.5], o);
        o += G;
      }
    }
    const solid = o / G;
    for (const m of this.motes) {
      const y = ((m[1] * 2 * HH + time * 0.03 * (m[2] + 0.3)) % (2 * HH)) - HH, sz = 0.009 + m[3] ** 3 * 0.016;
      data.set([(m[0] * 2 - 1) * this.hw + Math.sin(time * 0.2 + m[4] * 9) * 0.1, y, -0.5, sz, 0, 0, 0, sz, 0, 0.8, 0.62, 0.36, 1, 0.01 + m[4]], o);
      o += G;
    }
    // Settle to face-on while the paper is in the pocket so the two line up
    const sway = s.bloom * (1 - s.stars), still = 1 - s.drop * (1 - Math.min(1, s.bloom * 2));
    const yaw = (this.reduced ? 0 : this.yaw * (1 - s.stars * 0.7) + Math.sin(time * 0.45) * 0.3 * sway) * still;
    // Warm glow behind whatever is on stage
    const calm = 1 - s.stars * 0.7;
    data.set([3 * Math.tan(yaw), lerp(0.1, 0.5, s.bloom), -3, 1.15, 0, 0, 0, 1, 0, 0.3 * calm, 0.12 * calm, 0.15 * calm, 1, -1], o);
    const total = o / G + 1;

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.depthMask(true); // clear() skips depth while this is off
    gl.clearColor(0.027, 0.027, 0.051, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog); gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    gl.uniformMatrix4fv(this.u.uM, false, this.matrix(yaw));
    gl.uniform1f(this.u.uTime, time); gl.uniform1f(this.u.uAspect, this.aspect);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.uniform1f(this.u.uGlow, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, solid);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    gl.uniform1f(this.u.uGlow, 1); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, total);
  }

  matrix(yaw) {
    const f = 1 / Math.tan(FOV / 2), near = 1, far = 20, c = Math.cos(yaw), s = Math.sin(yaw);
    const zz = (far + near) / (near - far), zw = (2 * far * near) / (near - far);
    // projection * translate(0,0,-DIST) * rotateY(yaw), column-major
    return new Float32Array([(f / this.aspect) * c, 0, -s * zz, s, 0, f, 0, 0, (f / this.aspect) * s, 0, c * zz, -c, 0, 0, -DIST * zz + zw, DIST]);
  }
}
