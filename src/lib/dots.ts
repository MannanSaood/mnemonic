// Pictures made of dots for the home page. A picture is a few lines and discs in a unit square;
// fill() lays exactly n dots on a regular grid inside it. Pure functions, so they can be tested.
export type Pt = [number, number];
export interface Picture { name: string; lines: { pts: Pt[]; r: number }[]; discs: [number, number, number][] }

const curve = (a: Pt, c: Pt, b: Pt): Pt[] => Array.from({ length: 7 }, (_, i) => {
  const t = i / 6, u = 1 - t;
  return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
});
const arc = (cy: number, from: number, to: number): Pt[] => Array.from({ length: 17 }, (_, i) => {
  const a = from + ((to - from) * i) / 16;
  return [0.5 + 0.34 * Math.cos(a), cy + 0.1 * Math.sin(a)];
});
const brace: Pt[] = [...curve([0.34, 0.1], [0.22, 0.1], [0.22, 0.24]), ...curve([0.22, 0.38], [0.22, 0.5], [0.09, 0.5]), ...curve([0.09, 0.5], [0.22, 0.5], [0.22, 0.62]), ...curve([0.22, 0.76], [0.22, 0.9], [0.34, 0.9])];
const link = (nodes: [number, number, number][], pairs: Pt[]) => pairs.map(([a, b]) => ({ pts: [[nodes[a][0], nodes[a][1]], [nodes[b][0], nodes[b][1]]] as Pt[], r: 0.013 }));

const tree: [number, number, number][] = [[0.5, 0.14, 0.085], [0.27, 0.47, 0.07], [0.73, 0.47, 0.07], [0.12, 0.82, 0.06], [0.38, 0.82, 0.06], [0.62, 0.82, 0.06], [0.88, 0.82, 0.06]];
const net: [number, number, number][] = [[0.5, 0.5, 0.1], [0.5, 0.1, 0.06], [0.86, 0.28, 0.07], [0.84, 0.74, 0.055], [0.5, 0.91, 0.07], [0.14, 0.72, 0.06], [0.15, 0.26, 0.055]];

export const PICTURES: Picture[] = [
  { name: "some code", lines: [brace, brace.map(([x, y]): Pt => [1 - x, y])].map((pts) => ({ pts, r: 0.03 })), discs: [[0.38, 0.5, 0.036], [0.5, 0.5, 0.036], [0.62, 0.5, 0.036]] },
  { name: "a network", discs: net, lines: link(net, [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6], [1, 2], [3, 4], [5, 6]]) },
  { name: "a tree", discs: tree, lines: link(tree, [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [2, 6]]) },
  { name: "a database", discs: [], lines: [arc(0.17, 0, 2 * Math.PI), arc(0.4, 0, Math.PI), arc(0.62, 0, Math.PI), arc(0.84, 0, Math.PI), [[0.16, 0.17], [0.16, 0.84]] as Pt[], [[0.84, 0.17], [0.84, 0.84]] as Pt[]].map((pts) => ({ pts, r: 0.022 })) },
];

function near(x: number, y: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0;
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}
export const inside = (p: Picture, x: number, y: number) =>
  p.discs.some(([cx, cy, r]) => Math.hypot(x - cx, y - cy) <= r) ||
  p.lines.some(({ pts, r }) => pts.some((a, i) => i > 0 && near(x, y, pts[i - 1], a) <= r));

/** Every k-th item, so that exactly n are left and the gaps are spread out. */
const thin = <T,>(all: T[], n: number) => Array.from({ length: n }, (_, i) => all[Math.floor((i * all.length) / n)]);

/** n dots inside the picture, from left to right. */
export function fill(p: Picture, n: number): Pt[] {
  const grid = (d: number) => {
    const out: Pt[] = [];
    for (let row = 0, y = 0; y <= 1; row++, y = row * d * 0.866) for (let x = row % 2 ? d / 2 : 0; x <= 1; x += d) if (inside(p, x, y)) out.push([x, y]);
    return out;
  };
  // The widest spacing that still gives enough dots.
  let lo = 0.002, hi = 0.12, best: Pt[] = [];
  for (let i = 0; i < 11; i++) {
    const mid = Math.sqrt(lo * hi), pts = grid(mid);
    if (pts.length >= n) { lo = mid; best = pts; } else hi = mid;
  }
  return thin(best, n).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/** n dots in rows inside a box of w by h, in reading order. */
export function rows(n: number, w: number, h: number): Pt[] {
  let d = 12;
  while (d > 4 && Math.floor(w / d) * Math.floor(h / d) < n) d -= 0.5;
  const cols = Math.max(1, Math.floor(w / d));
  return Array.from({ length: n }, (_, i) => [(i % cols) * d + d / 2, Math.floor(i / cols) * d + d / 2]);
}
