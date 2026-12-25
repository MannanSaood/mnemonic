// A pipeline as a graph: the longest path decides the total time.
//
// After this, the reader can answer: I made a test step twice as fast, so why does the pipeline
// take exactly as long as before? (Another path is longer. Only steps on the longest path count.)
//
// The reader chooses what each step waits for and spends one speed-up. Each step has a chance to
// fail. All 64 combinations of failures are added up exactly, so nothing here is random.
// Simplified: a machine is always free, a step waits for one other step at most, and a failure stops
// only the steps that wait for it. Times and rates are plausible and made up.
// Pure state + step, tested in tests/delivery-and-cloud-pipeline-design.test.ts.

export const IDS = ["build", "unit", "integration", "browser", "lint", "scan"] as const;
export type Id = (typeof IDS)[number];
export interface Info { name: string; minutes: number; fail: number; needsImage: boolean }
export const INFO: Record<Id, Info> = {
  build: { name: "Build the image", minutes: 5, fail: 0.03, needsImage: false },
  unit: { name: "Unit tests", minutes: 6, fail: 0.1, needsImage: false },
  integration: { name: "Integration tests", minutes: 12, fail: 0.05, needsImage: true },
  browser: { name: "Browser tests", minutes: 18, fail: 0.04, needsImage: true },
  lint: { name: "Lint", minutes: 1, fail: 0.08, needsImage: false },
  scan: { name: "Security scan", minutes: 4, fail: 0.01, needsImage: true },
};
export type After = Record<Id, Id | null>;
/** In the starting list lint is the last step, so that its news comes last. */
export const START: After = { build: null, unit: "build", integration: "unit", browser: "integration", scan: "browser", lint: "scan" };
export const GRAPH: After = { build: null, unit: null, lint: null, integration: "build", browser: "build", scan: "build" };

export interface State { after: After; fast: Id | null; tried: { offPath: boolean; list: boolean; graph: boolean }; before: number | null }
export type Action = { type: "after"; id: Id; value: Id | null } | { type: "fast"; id: Id } | { type: "preset"; value: "list" | "graph" } | { type: "reset" };

export function ancestors(after: After, id: Id): Id[] {
  const out: Id[] = [];
  for (let p = after[id]; p && !out.includes(p); p = after[p]) out.push(p);
  return out;
}
/** What this step may wait for: no circles, and tests of the image come after the build. */
export function choices(after: After, id: Id): (Id | null)[] {
  const ok = IDS.filter((o) => o !== id && !ancestors(after, o).includes(id) && (!INFO[id].needsImage || o === "build" || ancestors(after, o).includes("build")));
  return INFO[id].needsImage ? ok : [null, ...ok];
}
export const minutes = (s: Pick<State, "fast">, id: Id) => INFO[id].minutes / (s.fast === id ? 2 : 1);

export interface Bar { id: Id; start: number; end: number; critical: boolean }
export function schedule(s: Pick<State, "after" | "fast">): { bars: Bar[]; total: number; path: Id[] } {
  const end = (id: Id): number => minutes(s, id) + (s.after[id] ? end(s.after[id]!) : 0);
  const total = Math.max(...IDS.map(end)), last = IDS.find((id) => end(id) === total)!;
  const path = [...ancestors(s.after, last).reverse(), last];
  return { total, path, bars: IDS.map((id) => ({ id, start: end(id) - minutes(s, id), end: end(id), critical: path.includes(id) })) };
}
/** Average minutes to the first bad news of a bad change, and average machine minutes for a change. */
export function outlook(s: Pick<State, "after" | "fast">) {
  const { bars } = schedule(s), end = Object.fromEntries(bars.map((b) => [b.id, b.end])) as Record<Id, number>;
  let pBad = 0, sum = 0, machine = 0;
  for (let mask = 0; mask < 1 << IDS.length; mask++) {
    const bad = (id: Id) => ((mask >> IDS.indexOf(id)) & 1) === 1;
    const p = IDS.reduce((a, id) => a * (bad(id) ? INFO[id].fail : 1 - INFO[id].fail), 1);
    const runs = IDS.filter((id) => !ancestors(s.after, id).some(bad));
    machine += p * runs.reduce((a, id) => a + minutes(s, id), 0);
    const news = runs.filter(bad).map((id) => end[id]);
    if (news.length) { pBad += p; sum += p * Math.min(...news); }
  }
  return { badShare: pBad, firstNews: sum / pBad, machine };
}

export const init = (): State => ({ after: START, fast: null, tried: { offPath: false, list: false, graph: false }, before: null });
export function step(s: State, a: Action): State {
  const before = schedule(s).total;
  switch (a.type) {
    case "reset": return init();
    case "preset": return { ...s, after: a.value === "list" ? START : GRAPH, fast: null, before, tried: { ...s.tried, [a.value]: true } };
    case "after": return choices(s.after, a.id).includes(a.value) ? { ...s, after: { ...s.after, [a.id]: a.value }, before } : s;
    case "fast": {
      const fast = s.fast === a.id ? null : a.id, plain = { after: s.after, fast: null };
      const useless = fast !== null && schedule({ after: s.after, fast }).total === schedule(plain).total;
      return { ...s, fast, before: schedule(plain).total, tried: { ...s.tried, offPath: s.tried.offPath || useless } };
    }
  }
}
