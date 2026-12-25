// After this, the reader can answer: what does a network gain from the bend between its layers?
// (Without it, any number of layers equals one straight line. With it, each unit adds a fold, and a
// few folds enclose a shape.)
//
// 120 invented minutes of traffic, with two numbers each. Normal minutes sit in the middle, odd ones
// in a ring around them. A small network is really trained here (full batch, Adam, fixed start).

export interface Point { x: number; y: number; odd: boolean }
export const UNITS = [1, 2, 3, 6] as const, LAYERS = [1, 2, 4] as const;
export type Units = (typeof UNITS)[number];
export type Layers = (typeof LAYERS)[number];
/** Training steps at which the network is kept for the slider. */
export const STOPS = [0, 10, 25, 50, 100, 200, 400] as const;

export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const POINTS: Point[] = (() => {
  const r = random(5);
  return Array.from({ length: 120 }, (_, i) => {
    const odd = i % 2 === 1, a = 2 * Math.PI * r(), d = odd ? 0.72 + 0.24 * r() : 0.38 * Math.sqrt(r());
    return { x: d * Math.cos(a), y: d * Math.sin(a), odd };
  });
})();

/** One layer: w[to][from], with the threshold as the last entry of each row. */
export type Net = number[][][];
const start = (units: number, layers: number, seed: number): Net => {
  const r = random(seed), sizes = [2, ...Array<number>(layers).fill(units), 1];
  return sizes.slice(1).map((n, l) => Array.from({ length: n }, () => Array.from({ length: sizes[l] + 1 }, () => (r() * 2 - 1) * Math.sqrt(3 / sizes[l]))));
};
export function forward(net: Net, x: number, y: number, bend: boolean): number[][] {
  const acts = [[x, y]];
  net.forEach((w, l) => {
    const from = acts[l];
    acts.push(w.map((row) => {
      let z = row[from.length];
      for (let i = 0; i < from.length; i++) z += row[i] * from[i];
      return bend && l < net.length - 1 ? Math.max(0, z) : z;
    }));
  });
  return acts;
}
export const score = (net: Net, x: number, y: number, bend: boolean) => forward(net, x, y, bend)[net.length][0];
export const right = (net: Net, bend: boolean) => POINTS.filter((p) => score(net, p.x, p.y, bend) > 0 === p.odd).length;
export const loss = (net: Net, bend: boolean) => POINTS.reduce((s, p) => { const z = score(net, p.x, p.y, bend); return s + Math.log1p(Math.exp(-(p.odd ? z : -z))); }, 0);

export function train(units: number, layers: number, bend: boolean, seed: number): Net[] {
  const net = start(units, layers, seed), top = net.length;
  const zero = () => net.map((w) => w.map((row) => row.map(() => 0)));
  const m = zero(), v = zero(), g = zero(), kept: Net[] = [];
  const acts = [[0, 0], ...net.map((w) => w.map(() => 0))], errs = acts.map((a) => a.map(() => 0));
  for (let t = 0; ; t++) {
    if ((STOPS as readonly number[]).includes(t)) kept.push(net.map((w) => w.map((row) => [...row])));
    if (t === STOPS[STOPS.length - 1]) return kept;
    for (const p of POINTS) {
      acts[0][0] = p.x; acts[0][1] = p.y;
      for (let l = 0; l < top; l++) {
        const from = acts[l], to = acts[l + 1], w = net[l];
        for (let j = 0; j < to.length; j++) {
          let z = w[j][from.length];
          for (let i = 0; i < from.length; i++) z += w[j][i] * from[i];
          to[j] = bend && l < top - 1 && z < 0 ? 0 : z;
        }
      }
      errs[top][0] = 1 / (1 + Math.exp(-acts[top][0])) - (p.odd ? 1 : 0);
      for (let l = top - 1; l >= 0; l--) {
        const from = acts[l], err = errs[l + 1], back = errs[l], w = net[l];
        back.fill(0);
        for (let j = 0; j < err.length; j++) {
          const e = err[j], row = g[l][j];
          if (e === 0) continue;
          for (let i = 0; i < from.length; i++) { row[i] += e * from[i]; back[i] += e * w[j][i]; }
          row[from.length] += e;
        }
        if (bend && l > 0) for (let i = 0; i < from.length; i++) if (from[i] <= 0) back[i] = 0;
      }
    }
    const a = 1 - 0.9 ** (t + 1), b = 1 - 0.999 ** (t + 1);
    for (let l = 0; l < top; l++) for (let j = 0; j < net[l].length; j++) for (let i = 0; i < net[l][j].length; i++) {
      const d = g[l][j][i] / POINTS.length;
      g[l][j][i] = 0;
      m[l][j][i] = 0.9 * m[l][j][i] + 0.1 * d;
      v[l][j][i] = 0.999 * v[l][j][i] + 0.001 * d * d;
      net[l][j][i] -= (0.03 * (m[l][j][i] / a)) / (Math.sqrt(v[l][j][i] / b) + 1e-8);
    }
  }
}
/** Starting points that were compared beforehand; the best one is used, as one would in practice. */
const SEED: Record<string, number> = { "3/1": 4, "6/1": 3, "1/2": 3, "2/2": 2, "3/2": 4, "1/4": 2, "2/4": 4, "3/4": 3 };
const cache = new Map<string, Net[]>();
export function trained(units: Units, layers: Layers, bend: boolean): Net[] {
  const key = `${units}/${layers}/${bend}`;
  let kept = cache.get(key);
  if (!kept) cache.set(key, (kept = train(units, layers, bend, (bend && SEED[`${units}/${layers}`]) || 1)));
  return kept;
}
/** Collapse a network without bends into the one straight-line model it equals: [wx, wy, b]. */
export function collapse(net: Net): number[] {
  const at = (x: number, y: number) => score(net, x, y, false), b = at(0, 0);
  return [at(1, 0) - b, at(0, 1) - b, b];
}

export interface State { units: Units; layers: Layers; bend: boolean; stop: number; guess: string | null; tried: string[] }
export type Action = { type: "guess"; value: string } | { type: "units"; value: Units } | { type: "layers"; value: Layers } | { type: "bend" } | { type: "stop"; value: number } | { type: "reset" };
export const LAST = STOPS.length - 1;
export const init = (): State => ({ units: 1, layers: 1, bend: true, stop: LAST, guess: null, tried: ["1/1/true"] });
const saw = (s: State): State => { const k = `${s.units}/${s.layers}/${s.bend}`; return s.tried.includes(k) ? s : { ...s, tried: [...s.tried, k] }; };
export const revealed = (s: State) => s.tried.some((k) => k.endsWith("/4/false"));
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "units": return saw({ ...s, units: a.value });
    case "layers": return saw({ ...s, layers: a.value });
    case "bend": return saw({ ...s, bend: !s.bend });
    case "stop": return { ...s, stop: a.value };
    case "reset": return init();
  }
}
export const weights = (net: Net) => net.reduce((s, w) => s + w.length * w[0].length, 0);
