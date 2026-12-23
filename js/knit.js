// Flat knitting: pixel lettering, patterns and 2D stitches for the daytime screens.

const FONT = {
  A: '0E11111F111111', B: '1E11111E11111E', C: '0E11101010110E', D: '1E11111111111E', E: '1F10101E10101F',
  F: '1F10101E101010', G: '0E11101711110E', H: '1111111F111111', I: '0E04040404040E', J: '0702020202120C',
  K: '11121418141211', L: '1010101010101F', M: '111B1515111111', N: '11191513111111', O: '0E11111111110E',
  P: '1E11111E101010', Q: '0E11111115120D', R: '1E11111E141211', S: '0F10100E01011E', T: '1F040404040404',
  U: '1111111111110E', V: '11111111110A04', W: '11111115151B11', X: '11110A040A1111', Y: '11110A04040404',
  Z: '1F01020408101F',
};

/** Returns [col,row] stitches for text, or null if a character can't be knitted. */
export function letterStitches(text) {
  const chars = [...text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()];
  const out = [];
  let x = 0;
  for (const ch of chars) {
    if (ch === ' ') { x += 4; continue; }
    const g = FONT[ch];
    if (!g) return null;
    for (let r = 0; r < 7; r++) {
      const bits = parseInt(g.slice(r * 2, r * 2 + 2), 16);
      for (let c = 0; c < 5; c++) if (bits & (16 >> c)) out.push([x + c, r]);
    }
    x += 6;
  }
  return { cells: out, width: Math.max(0, x - 1) };
}

export const YARN = { oat: '#ead9b8', cream: '#f8efdc', berry: '#a01c34', moss: '#456b45', night: '#27304f', butter: '#e6b54a' };

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const shade = ([r, g, b], k) => `rgb(${r * k | 0},${g * k | 0},${b * k | 0})`;

/** One V-shaped stitch filling a w by h cell. */
export function stitch(ctx, x, y, w, h, hex, k = 1) {
  const c = rgb(hex);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(x + w / 2 + side * w * 0.245, y + h * 0.5);
    ctx.rotate(side * 0.42);
    ctx.fillStyle = shade(c, 0.74 * k);
    ctx.beginPath(); ctx.ellipse(0, h * 0.07, w * 0.27, h * 0.78, 0, 0, 7); ctx.fill();
    ctx.fillStyle = shade(c, k);
    ctx.beginPath(); ctx.ellipse(-w * 0.02, 0, w * 0.2, h * 0.68, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = shade(c, 0.86 * k);
    ctx.lineWidth = w * 0.045;
    for (const o of [-0.3, 0.05, 0.4]) {
      ctx.beginPath(); ctx.moveTo(-w * 0.15, h * (o + 0.12)); ctx.lineTo(w * 0.12, h * (o - 0.1)); ctx.stroke();
    }
    ctx.restore();
  }
}

const jitter = (c, r) => 0.965 + 0.07 * Math.abs(Math.sin(c * 127.1 + r * 311.7) * 43758.5 % 1);

/** Draw a chart: at(col,row) returns a yarn colour or null. */
export function drawChart(canvas, cols, rows, cell, at) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = cell, h = cell * 0.82;
  canvas.width = Math.round(cols * w * dpr);
  canvas.height = Math.round(rows * h * dpr);
  canvas.style.width = cols * w + 'px';
  canvas.style.height = rows * h + 'px';
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const col = at(c, r);
    if (col) stitch(ctx, c * w, r * h, w, h, col, jitter(c, r));
  }
}

/** Repeating plain-knit background as a CSS variable. */
export function layFabric() {
  const n = 12, cell = 12, dpr = 2, c = document.createElement('canvas');
  const h = 10;
  c.width = n * cell * dpr; c.height = n * h * dpr;
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#e3d1ae'; ctx.fillRect(0, 0, 999, 999);
  for (let r = -1; r <= n; r++) for (let i = 0; i < n; i++) {
    stitch(ctx, i * cell, r * h, cell, h, YARN.oat, 0.985 + 0.03 * (jitter(i, (r + n) % n) - 0.965) / 0.07);
  }
  document.documentElement.style.setProperty('--fabric', `url(${c.toDataURL()})`);
  document.documentElement.style.setProperty('--fabric-size', `${n * cell}px ${n * h}px`);
}

const HEART = ['01010', '11111', '11111', '01110', '00100'];

/** The sweater yoke across the top of the desk. */
export function drawYoke(canvas, width) {
  const lines = width < 720 ? ['WRITE A', 'LETTER'] : ['WRITE A LETTER'];
  const laid = lines.map(letterStitches);
  const widest = Math.max(...laid.map((l) => l.width));
  const cell = Math.min(12, width / (widest + 6));
  const cols = Math.ceil(width / cell);
  const top = 14, rows = top + lines.length * 10 + 6;
  const map = new Map();
  laid.forEach((l, i) => {
    const x0 = Math.round((cols - l.width) / 2);
    l.cells.forEach(([c, r]) => map.set(`${c + x0},${r + top + i * 10}`, YARN.cream));
  });
  const mid = Math.floor(cols / 2);
  const edge = (c, d) => {                      // d = rows from the outer edge
    const m = (((c - mid) % 8) + 8) % 8;
    if (d === 0 || d === 8) return YARN.butter;
    if (d >= 2 && d <= 6) return HEART[d - 2][(m + 2) % 8] === '1' ? YARN.berry : YARN.cream;
    return d < 8 ? YARN.cream : null;
  };
  drawChart(canvas, cols, rows, cell, (c, r) => {
    if (r < 9) return edge(c, r);
    if (r === rows - 1) return YARN.butter;
    if (r >= rows - 4) return (c - mid + r) % 4 === 0 || (c - mid - r) % 4 === 0 ? YARN.cream : YARN.moss;
    return map.get(`${c},${r}`) || YARN.berry;
  });
}

/** Small envelope for the shelf. */
export function drawMiniEnvelope(canvas, cell = 6) {
  const W = 25, H = 18;
  drawChart(canvas, W, H, cell, (c, r) => {
    const hx = c - 10, hy = r - 7;
    if (hy >= 0 && hy < 5 && HEART[hy][hx] === '1') return YARN.berry;
    const flap = r <= 10 && Math.abs(Math.abs(c - 12) - (12 - r * 1.15)) < 0.7;
    return flap || r === H - 1 ? '#c9b48c' : YARN.cream;
  });
}
