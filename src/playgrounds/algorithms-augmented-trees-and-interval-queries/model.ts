// Is the slot free: find out whether a maintenance request clashes with one of fifteen windows, and
// open as few of them as you can.
//
// After this, the reader can answer: why does a tree that is sorted by start time not answer an
// overlap question, and which single number per branch makes it answer in one walk?
//
// The windows sit in a balanced search tree by start. An unopened window shows its start. In the
// second mode it also shows the latest end inside its branch. The reader opens windows and gives an
// answer, and the model checks whether the opened ones and the visible numbers prove it.
// Plain state + a pure step function, so it can be tested without a browser.

export interface Win { start: number; end: number; name: string }
export const WINDOWS: readonly Win[] = [
  { start: 0, end: 1, name: "log rotation" }, { start: 1, end: 2, name: "cache warm-up" }, { start: 2, end: 4, name: "index rebuild" },
  { start: 3, end: 11, name: "disk migration" }, { start: 4, end: 5, name: "certificate check" }, { start: 5, end: 6, name: "stats refresh" },
  { start: 6, end: 7, name: "schema change" }, { start: 7, end: 8, name: "config rollout" }, { start: 9, end: 10, name: "node drain" },
  { start: 10, end: 12, name: "kernel update" }, { start: 12, end: 13, name: "DNS change" }, { start: 13, end: 14, name: "key rotation" },
  { start: 16, end: 18, name: "failover drill" }, { start: 18, end: 19, name: "queue drain" }, { start: 20, end: 22, name: "backup copy" },
];
export const REQUESTS = [{ start: 14, end: 16 }, { start: 8, end: 9 }, { start: 19, end: 20 }] as const;

/** The balanced tree over the sorted windows: the middle one is the root. */
export interface Node { i: number; left: Node | null; right: Node | null; latest: number; depth: number }
export function build(lo = 0, hi = WINDOWS.length - 1, depth = 0): Node | null {
  if (lo > hi) return null;
  const i = (lo + hi) >> 1, left = build(lo, i - 1, depth + 1), right = build(i + 1, hi, depth + 1);
  return { i, left, right, depth, latest: Math.max(WINDOWS[i].end, left?.latest ?? 0, right?.latest ?? 0) };
}
export const ROOT = build()!;
export const nodes: readonly Node[] = (function all(n: Node | null): Node[] { return n ? [n, ...all(n.left), ...all(n.right)] : []; })(ROOT);
export const parentOf = (i: number): Node | null => nodes.find((n) => n.left?.i === i || n.right?.i === i) ?? null;

export type Mode = "start" | "latest";
export type Prediction = "few" | "half" | "most";
export interface Result { mode: Mode; opened: number; good: boolean; text: string }
export interface State {
  request: number;
  mode: Mode;
  opened: number[];
  result: Result | null;
  best: Partial<Record<`${number}-${Mode}`, number>>; // fewest windows opened for a proven answer
  prediction: Prediction | null;
}
export const init = (): State => ({ request: 0, mode: "start", opened: [], result: null, best: {}, prediction: null });
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "open"; i: number }
  | { type: "answer"; free: boolean }
  | { type: "tree" }
  | { type: "mode"; mode: Mode }
  | { type: "request"; r: number }
  | { type: "reset" };

export const overlaps = (w: { start: number; end: number }, q: { start: number; end: number }) => w.start < q.end && q.start < w.end;
/** Unopened branches that could still hide a clash, judged by what the reader can see. */
export function unsure(opened: readonly number[], mode: Mode, q: { start: number; end: number }): Node[] {
  const out: Node[] = [];
  const look = (n: Node | null, from: number) => { // from: every start in this branch is at least this
    if (!n || from >= q.end || (mode === "latest" && n.latest <= q.start)) return;
    if (!opened.includes(n.i)) { out.push(n); return; }
    look(n.left, from);
    look(n.right, WINDOWS[n.i].start);
  };
  look(ROOT, 0);
  return out;
}
/** The walk of the lesson's code: one path from the root. */
export function walk(q: { start: number; end: number }): number[] {
  const path: number[] = [];
  for (let n: Node | null = ROOT; n;) {
    path.push(n.i);
    if (overlaps(WINDOWS[n.i], q)) break;
    n = n.left && n.left.latest > q.start ? n.left : n.right;
  }
  return path;
}

export function step(s: State, a: Action): State {
  const q = REQUESTS[s.request];
  switch (a.type) {
    case "predict": return s.result ? s : { ...s, prediction: a.value };
    case "open": {
      const p = parentOf(a.i);
      if (s.opened.includes(a.i) || (p && !s.opened.includes(p.i)) || s.result) return s;
      return { ...s, opened: [...s.opened, a.i] };
    }
    case "answer": return judge(s, a.free);
    case "tree": { const opened = walk(q); return judge({ ...s, mode: "latest", opened, result: null }, !opened.some((i) => overlaps(WINDOWS[i], q))); }
    case "mode": return { ...s, mode: a.mode, opened: [], result: null };
    case "request": return REQUESTS[a.r] ? { ...s, request: a.r, opened: [], result: null } : s;
    case "reset": return init();
  }
}
function judge(s: State, free: boolean): State {
  if (s.result) return s;
  const q = REQUESTS[s.request], n = s.opened.length, hit = s.opened.find((i) => overlaps(WINDOWS[i], q));
  const done = (good: boolean, text: string): State => {
    const key = `${s.request}-${s.mode}` as const;
    return { ...s, result: { mode: s.mode, opened: n, good, text }, best: good ? { ...s.best, [key]: Math.min(s.best[key] ?? 99, n) } : s.best };
  };
  if (!free) return hit !== undefined ? done(true, `Right. It clashes with the ${WINDOWS[hit].name}, ${span(WINDOWS[hit])}.`) : done(false, "None of the windows you opened clashes, so you have not shown a conflict.");
  if (hit !== undefined) return done(false, `It clashes with the ${WINDOWS[hit].name}, ${span(WINDOWS[hit])}. You had it open.`);
  const left = unsure(s.opened, s.mode, q);
  if (left.length) {
    const b = left[0];
    return done(false, `You cannot know that yet. The branch at ${hour(WINDOWS[b.i].start)} is still closed${s.mode === "latest" ? ` and has a window that ends at ${hour(b.latest)}` : ", and a window in it may run for hours"}.`);
  }
  return done(true, "Right, and proven. Every closed branch starts too late or ends too early.");
}
export const hour = (h: number) => `${h}:00`;
export const span = (w: { start: number; end: number }) => `${hour(w.start)} to ${hour(w.end)}`;

export function summary(s: State): string {
  if (!s.result?.good) return "";
  const a = s.best[`${s.request}-start`], b = s.best[`${s.request}-latest`], N = WINDOWS.length;
  if (a !== undefined && b !== undefined) return a > b
    ? `For the same request you opened ${a} of ${N} windows when you saw only the start times, and ${b} with the latest end on each branch. One number per branch lets you skip a branch without looking inside. In a balanced tree of 100,000 windows the walk is about 17 steps.`
    : `You needed ${a} and ${b} windows. Here the clash lies near the top, so the starts alone were enough. Try 14:00 to 16:00, which is free.`;
  return a !== undefined ? `You proved it with ${a} of ${N} windows. Now show the latest end of each branch and answer the same request.`
    : `You proved it with ${b} of ${N} windows, because the numbers told you which branches to skip. Now try the same request with start times only.`;
}
