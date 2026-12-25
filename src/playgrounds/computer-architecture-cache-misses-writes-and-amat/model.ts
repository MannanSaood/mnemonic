// The second trip: a sweep over account records, and what each cache line costs on its way out.
//
// After this, the reader can answer: why does storing a value that is already there double the
// memory traffic of a loop, and when does checking first stop helping?
//
// 64 accounts of 16 bytes fill 16 cache lines of 64 bytes. The cache holds 4 lines, so by the end
// of a sweep every line has been fetched and has left again. A line that was written while it was
// cached is dirty and has to be copied to RAM when it leaves. A clean line is dropped.
// "Write-through" is the other policy: each store goes to RAM at once and no line is ever dirty.
// Simplifications: LRU, no prefetcher, one visit = one cache access plus an optional store to the
// same line, a trip costs 100 cycles whichever way it goes, and nothing runs in parallel. Real
// CPUs overlap trips and buffer the writes, so times differ. The number of trips is the point.
// Plain state + a pure step function, so it can be tested without a browser.

export const ACCOUNTS = 64;
export const PER_LINE = 4;
export const LINES = ACCOUNTS / PER_LINE;
export const CACHE_LINES = 4;
export const HIT = 4;
export const TRIP = 100;
export const CHANGED = [0, 1, 4, 16, 64] as const;

export type Code = "read" | "always" | "check";
export type Policy = "back" | "through";
export type Prediction = "none" | "lines" | "stores";
export type LineState = "ram" | "clean" | "dirty" | "dropped" | "written";

export interface Setup { code: Code; policy: Policy; changed: number; together: boolean }
export interface Run extends Setup { fetches: number; backs: number; stores: number; average: number }
export interface State extends Setup {
  cursor: number;
  lines: LineState[];
  /** Cached line numbers, most recently used first. */
  held: number[];
  fetches: number;
  backs: number;
  stores: number;
  runs: Run[];
  prediction: Prediction | null;
}
export type Action =
  | { type: "code"; value: Code }
  | { type: "policy"; value: Policy }
  | { type: "changed"; value: number }
  | { type: "together"; value: boolean }
  | { type: "next" }
  | { type: "run" }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

/** Does this account's flag have a new value in this sweep? */
export function isChanged(s: Pick<Setup, "changed" | "together">, i: number): boolean {
  if (s.changed === 0) return false;
  return s.together ? i < s.changed : i % (ACCOUNTS / s.changed) === 0;
}

const stores = (s: Setup, i: number) => s.code === "always" || (s.code === "check" && isChanged(s, i));

const fresh = () => ({ cursor: 0, lines: Array<LineState>(LINES).fill("ram"), held: [] as number[], fetches: 0, backs: 0, stores: 0 });

export const init = (): State => ({
  code: "always", policy: "back", changed: 0, together: false, runs: [], prediction: null, ...fresh(),
});

/** Average access time for one visit: hit time + every trip, shared out over the visits. */
export const average = (r: { fetches: number; backs: number }, visits = ACCOUNTS) =>
  HIT + ((r.fetches + r.backs) * TRIP) / visits;

function visit(st: State): State {
  if (st.cursor >= ACCOUNTS) return st;
  const i = st.cursor, line = Math.floor(i / PER_LINE);
  const lines = [...st.lines];
  let { held, fetches, backs, stores: stored } = st;
  const leave = (l: number) => {
    if (lines[l] === "dirty") { backs++; lines[l] = "written"; } else lines[l] = "dropped";
  };
  if (!held.includes(line)) {
    if (held.length === CACHE_LINES) { leave(held[held.length - 1]); held = held.slice(0, -1); }
    fetches++;
    lines[line] = "clean";
  }
  held = [line, ...held.filter((l) => l !== line)];
  if (stores(st, i)) {
    stored++;
    if (st.policy === "back") lines[line] = "dirty"; else backs++;
  }
  const cursor = i + 1;
  if (cursor < ACCOUNTS) return { ...st, cursor, lines, held, fetches, backs, stores: stored };
  // The sweep is over: other code takes the cache, and the last lines leave too.
  for (const l of [...held].reverse()) leave(l);
  const run: Run = {
    code: st.code, policy: st.policy, changed: st.changed, together: st.together,
    fetches, backs, stores: stored, average: average({ fetches, backs }),
  };
  const same = (r: Run) => r.code === run.code && r.policy === run.policy && r.changed === run.changed && r.together === run.together;
  return { ...st, cursor, lines, held: [], fetches, backs, stores: stored, runs: [run, ...st.runs.filter((r) => !same(r))].slice(0, 12) };
}

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "code": return { ...st, ...fresh(), code: a.value };
    case "policy": return { ...st, ...fresh(), policy: a.value };
    case "changed": return { ...st, ...fresh(), changed: a.value };
    case "together": return { ...st, ...fresh(), together: a.value };
    case "next": return visit(st.cursor >= ACCOUNTS ? { ...st, ...fresh() } : st);
    case "run": {
      let s: State = st.cursor >= ACCOUNTS ? { ...st, ...fresh() } : st;
      while (s.cursor < ACCOUNTS) s = visit(s);
      return s;
    }
    case "predict": return { ...st, prediction: a.value };
    case "reset": return init();
  }
}

/** Run one setup from start to end. */
export const measure = (s: Setup): Run => step({ ...init(), ...s }, { type: "run" }).runs[0];

export const found = (st: State) => ({
  saved: st.runs.some((r) => r.policy === "back" && r.code === "check" && r.backs === 0),
  useless: st.runs.some((r) => r.policy === "back" && r.code === "check" && r.changed < ACCOUNTS && r.backs === LINES),
  packed: st.runs.some((r) => r.policy === "back" && r.code === "check" && r.changed === 16 && r.backs === 4),
  through: st.runs.some((r) => r.policy === "through" && r.backs > LINES),
});

/** Two of the reader's runs that differ only in the code: storing always, and checking first. */
export function compare(st: State): { always: Run; check: Run } | null {
  for (const check of st.runs) {
    if (check.code !== "check") continue;
    const always = st.runs.find((r) => r.code === "always" && r.policy === check.policy);
    if (always) return { always, check };
  }
  return null;
}
