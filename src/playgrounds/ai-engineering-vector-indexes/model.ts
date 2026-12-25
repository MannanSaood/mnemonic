// After this, the reader can answer: what does an approximate index give up for its speed, which
// setting buys it back, and why does a filter make results disappear?
// A real, small index of the HNSW kind over 600 points on a plane. Every distance check is counted.
// It has few links on purpose, so that its misses show at this small size. Points are flat so they can be drawn. Real ones have hundreds of numbers each.

export const N = 600, M = 4, TENANTS = 12, K = 10, TENANT = 3;
export const EFS = [10, 20, 40, 80, 160] as const;
export interface P { x: number; y: number; tenant: number }
export type Q = { x: number; y: number };

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const dist = (a: Q, b: Q) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

export interface Index { points: P[]; /** layers[l].get(i) = neighbours of i on layer l */ layers: Map<number, number[]>[]; entry: number }
/** Best-first search in one layer. Keeps the ef nearest points seen so far. */
export function searchLayer(ix: Index, layer: number, q: Q, start: number[], ef: number, seen: Set<number>): number[] {
  const d = (i: number) => dist(q, ix.points[i]);
  const todo = [...start], best = [...start];
  start.forEach((i) => seen.add(i));
  while (todo.length) {
    todo.sort((a, b) => d(a) - d(b));
    const c = todo.shift()!;
    if (best.length >= ef && d(c) > d(best[best.length - 1])) break;
    for (const n of ix.layers[layer].get(c) ?? []) {
      if (seen.has(n)) continue;
      seen.add(n);
      if (best.length < ef || d(n) < d(best[best.length - 1])) {
        todo.push(n); best.push(n); best.sort((a, b) => d(a) - d(b));
        if (best.length > ef) best.pop();
      }
    }
  }
  return best;
}
/** Keep a neighbour only when it is nearer to the point than to a neighbour already kept. */
function pick(ix: Index, i: number, from: number[], max: number): number[] {
  const p = ix.points[i], out: number[] = [];
  for (const c of [...new Set(from)].filter((c) => c !== i).sort((a, b) => dist(p, ix.points[a]) - dist(p, ix.points[b]))) {
    if (out.length >= max) break;
    if (out.every((o) => dist(ix.points[c], ix.points[o]) > dist(ix.points[c], p))) out.push(c);
  }
  return out;
}
export function build(seed = 11): Index {
  const r = rng(seed), centres = Array.from({ length: 14 }, () => ({ x: 0.08 + r() * 0.84, y: 0.08 + r() * 0.84, s: 0.02 + r() * 0.045 }));
  const points: P[] = Array.from({ length: N }, () => {
    const c = centres[Math.floor(r() * centres.length)], a = r() * 2 * Math.PI, z = Math.sqrt(-2 * Math.log(1 - r())) * c.s;
    const inside = (v: number) => Math.min(0.99, Math.max(0.01, v));
    return { x: inside(c.x + Math.cos(a) * z), y: inside(c.y + Math.sin(a) * z), tenant: Math.floor(r() * TENANTS) };
  });
  const ix: Index = { points, layers: [new Map()], entry: 0 };
  for (let i = 0; i < N; i++) {
    const level = Math.min(3, Math.floor(-Math.log(1 - r()) / Math.log(M)));
    const top = ix.layers.length - 1;
    while (ix.layers.length <= level) ix.layers.push(new Map());
    if (i === 0) { for (let l = 0; l <= level; l++) ix.layers[l].set(0, []); continue; }
    let at = [ix.entry];
    for (let l = top; l > level; l--) at = searchLayer(ix, l, points[i], at, 1, new Set());
    for (let l = level; l >= 0; l--) {
      if (l > top) { ix.layers[l].set(i, []); continue; }
      at = searchLayer(ix, l, points[i], at, 6, new Set());
      const mine = pick(ix, i, at, M);
      ix.layers[l].set(i, mine);
      for (const n of mine) ix.layers[l].set(n, pick(ix, n, [...(ix.layers[l].get(n) ?? []), i], M));
    }
    if (level > top) ix.entry = i;
  }
  return ix;
}

export interface Found { ids: number[]; checks: number; path: number[]; touched: number[] }
export function approximate(ix: Index, q: Q, ef: number): Found {
  let at = [ix.entry], checks = 0;
  const path = [ix.entry];
  for (let l = ix.layers.length - 1; l > 0; l--) {
    const seen = new Set<number>();
    at = searchLayer(ix, l, q, at, 1, seen);
    checks += seen.size;
    if (at[0] !== path[path.length - 1]) path.push(at[0]);
  }
  const seen = new Set<number>();
  const ids = searchLayer(ix, 0, q, at, ef, seen);
  return { ids, checks: checks + seen.size, path, touched: [...seen] };
}
export const exact = (ix: Index, q: Q, k: number, keep: (p: P) => boolean = () => true): number[] =>
  ix.points.map((_, i) => i).filter((i) => keep(ix.points[i])).sort((a, b) => dist(q, ix.points[a]) - dist(q, ix.points[b])).slice(0, k);

export interface Answer { got: number[]; truth: number[]; missed: number[]; checks: number; path: number[]; touched: number[] }
/** With the filter on, the index first finds ef points and only then drops the wrong tenants. */
export function ask(ix: Index, q: Q, ef: number, filter: boolean): Answer {
  const keep = (p: P) => !filter || p.tenant === TENANT;
  const f = approximate(ix, q, ef), got = f.ids.filter((i) => keep(ix.points[i])).slice(0, K), truth = exact(ix, q, K, keep);
  return { got, truth, missed: truth.filter((i) => !got.includes(i)), checks: f.checks, path: f.path, touched: f.touched };
}
export interface Row { ef: number; recall: number; checks: number }
/** Average over 60 questions placed near real points. */
export function measure(ix: Index, filter: boolean): Row[] {
  const r = rng(77), qs = Array.from({ length: 60 }, () => { const p = ix.points[Math.floor(r() * N)]; return { x: p.x + (r() - 0.5) * 0.06, y: p.y + (r() - 0.5) * 0.06 }; });
  return EFS.map((ef) => {
    let hit = 0, checks = 0;
    for (const q of qs) { const a = ask(ix, q, ef, filter); hit += (a.truth.length - a.missed.length) / a.truth.length; checks += a.checks; }
    return { ef, recall: hit / qs.length, checks: Math.round(checks / qs.length) };
  });
}

export interface State { ix: Index; q: Q; ef: number; filter: boolean; started: boolean; prediction: string | null; table: Row[] }
export type Action = { type: "predict"; value: string } | { type: "ask"; q: Q } | { type: "ef"; ef: number } | { type: "filter"; on: boolean } | { type: "reset" };
export const init = (): State => { const ix = build(); return { ix, q: { x: 0.45, y: 0.5 }, ef: 10, filter: false, started: false, prediction: null, table: measure(ix, false) }; };
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.started ? s : { ...s, prediction: a.value };
    case "ask": return { ...s, q: { x: Math.min(1, Math.max(0, a.q.x)), y: Math.min(1, Math.max(0, a.q.y)) }, started: true };
    case "ef": return { ...s, ef: a.ef };
    case "filter": return { ...s, filter: a.on, table: measure(s.ix, a.on) };
    case "reset": return init();
  }
}
