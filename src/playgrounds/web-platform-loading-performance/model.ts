// Purpose: after this, the reader can answer "which of the four waits is the longest, and what makes it shorter?"
// Insight: much of the time passes before the browser asks for the main picture. Naming it in the HTML is worth
// more than making it smaller, and lazy loading makes it worse.
//
// A small simulation. 100 visits differ in round trip, bandwidth and processor. Each needs three round trips
// before the server sees the request. Sizes and times of the page are made up for the example.

export type Fix = "small" | "html" | "priority" | "defer" | "cdn" | "lazy";
export const FIXES: Fix[] = ["small", "html", "priority", "defer", "cdn", "lazy"];
export type Crowd = "office" | "mixed" | "phones";
export const MAX = 3, TARGET = 2500;

export interface Parts { server: number; found: number; load: number; draw: number }
export const total = (p: Parts) => p.server + p.found + p.load + p.draw;

/** Best and worst visitor of a crowd: round trip in ms, kB per ms, slowness of the processor. */
const CROWD: Record<Crowd, { rtt: [number, number]; bw: [number, number]; cpu: [number, number] }> = {
  office: { rtt: [15, 70], bw: [6, 1.5], cpu: [1, 2] },
  mixed: { rtt: [30, 300], bw: [3, 0.2], cpu: [1, 5] },
  phones: { rtt: [60, 400], bw: [1.5, 0.15], cpu: [2, 7] },
};

export function visit(q: number, crowd: Crowd, on: Fix[]): Parts {
  const c = CROWD[crowd], has = (f: Fix) => on.includes(f);
  const rtt = c.rtt[0] + (c.rtt[1] - c.rtt[0]) * q * q;
  const bw = c.bw[0] * (c.bw[1] / c.bw[0]) ** q;
  const cpu = c.cpu[0] + (c.cpu[1] - c.cpu[0]) * q * q;
  const get = (kb: number) => rtt + kb / bw;

  const html = 3 * rtt + (has("cdn") ? 50 : 800);
  const css = html + get(40);
  const script = html + get(150) + 80 * cpu;
  // lazy loading needs the layout, and the layout needs the stylesheet
  const start = !has("html") ? script : has("lazy") ? css : html;
  const share = has("priority") ? 1 : 1.4; // other images take a part of the connection
  const end = start + rtt + ((has("small") ? 150 : 300) * share) / bw;
  const free = Math.max(css, has("defer") ? 0 : script); // when the browser may draw
  const drawn = Math.max(end, free) + 10 * cpu;
  return { server: html, found: start - html, load: end - start, draw: drawn - end };
}

/** The visit at the 75th percentile, and how many of 100 visits meet the target. */
export function measure(crowd: Crowd, on: Fix[]): { parts: Parts; lcp: number; good: number } {
  const all = Array.from({ length: 100 }, (_, i) => visit((i + 0.5) / 100, crowd, on)).sort((a, b) => total(a) - total(b));
  return { parts: all[74], lcp: total(all[74]), good: all.filter((p) => total(p) <= TARGET).length };
}

export interface Run { crowd: Crowd; on: Fix[]; parts: Parts; lcp: number; good: number }
export interface State { crowd: Crowd; on: Fix[]; runs: Run[]; prediction: Fix | null }
export type Action =
  | { type: "crowd"; crowd: Crowd }
  | { type: "fix"; fix: Fix }
  | { type: "measure" }
  | { type: "predict"; value: Fix }
  | { type: "reset" };

export const init = (): State => ({ crowd: "mixed", on: [], runs: [], prediction: null });
export const same = (a: Fix[], b: Fix[]) => a.length === b.length && a.every((f) => b.includes(f));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "crowd": return { ...s, crowd: a.crowd, runs: [] };
    case "fix": {
      if (s.on.includes(a.fix)) return { ...s, on: s.on.filter((f) => f !== a.fix) };
      return s.on.length < MAX ? { ...s, on: [...s.on, a.fix] } : s;
    }
    case "measure": return { ...s, runs: [...s.runs.filter((r) => !same(r.on, s.on)), { crowd: s.crowd, on: s.on, ...measure(s.crowd, s.on) }] };
    case "predict": return s.runs.length ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}

/** What each fix brings on its own, for this crowd. */
export const gains = (crowd: Crowd) => {
  const base = measure(crowd, []).lcp;
  return Object.fromEntries(FIXES.map((f) => [f, Math.round(base - measure(crowd, [f]).lcp)])) as Record<Fix, number>;
};
