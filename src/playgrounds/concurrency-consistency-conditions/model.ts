// A service shuts down while a request arrives. The request adds itself to a gauge and then looks
// at a closing flag. The shutdown sets the flag and then looks at the gauge. Four calls, two
// objects. The reader moves the calls in time, changes what the two looks returned, and a real
// checker judges the history under three conditions: for the gauge alone, for the flag alone, and
// for the program that uses both.
//
// Purpose. After this, the reader can answer: "Each of my two objects behaves correctly. Can I
// rely on the two together?" With linearizable objects, yes. With objects that only keep each
// thread's order, no: each may pass alone while no order explains both.

export type OpId = "add" | "look" | "close" | "count";
export type Thread = "request" | "shutdown";
export type Obj = "gauge" | "flag";
export type Cond = "quiescent" | "sequential" | "linearizable";
export type Scope = Obj | "both";
export const IDS: OpId[] = ["add", "look", "close", "count"];
export const CONDS: Cond[] = ["quiescent", "sequential", "linearizable"];
export const SCOPES: Scope[] = ["gauge", "flag", "both"];
export const THREAD: Record<OpId, Thread> = { add: "request", look: "request", close: "shutdown", count: "shutdown" };
export const OBJ: Record<OpId, Obj> = { add: "gauge", count: "gauge", close: "flag", look: "flag" };

/** Every call lasts LEN ticks on a timeline of SPAN ticks. */
export const LEN = 2, SPAN = 9;
export interface History {
  start: Record<OpId, number>;
  /** true: the look saw the other thread's write */ sawClose: boolean; sawAdd: boolean;
  /** other requests keep the gauge busy, so it is never idle */ busy: boolean;
}

const saw = (h: History, id: OpId) => (id === "look" ? h.sawClose : h.sawAdd);
const isLook = (id: OpId) => id === "look" || id === "count";
export const opText = (h: History, id: OpId) =>
  id === "add" ? "add 1" : id === "close" ? "set closing" : id === "look" ? `closing? ${h.sawClose ? "yes" : "no"}` : `in flight? ${h.sawAdd ? 1 : 0}`;

/** Is there a moment after a ends and up to b's start at which no call in `ops` is running? */
export function quietBetween(h: History, a: OpId, b: OpId, ops: OpId[]): boolean {
  if (h.busy && ops.some((o) => OBJ[o] === "gauge")) return false;
  for (let t = h.start[a] + LEN; t <= h.start[b]; t++) if (!ops.some((o) => h.start[o] < t && t < h.start[o] + LEN)) return true;
  return false;
}

/** Must a come before b in the single order, under this condition? */
export function mustPrecede(c: Cond, h: History, a: OpId, b: OpId, ops: OpId[]): boolean {
  if (c === "linearizable") return h.start[a] + LEN <= h.start[b];
  if (c === "sequential") return THREAD[a] === THREAD[b] && h.start[a] < h.start[b];
  return quietBetween(h, a, b, ops);
}

const perms = (xs: OpId[]): OpId[][] => (xs.length < 2 ? [xs] : xs.flatMap((x) => perms(xs.filter((y) => y !== x)).map((r) => [x, ...r])));

/** One order of the calls that gives the answers they returned, or null if there is none. */
export function explain(c: Cond, h: History, scope: Scope): OpId[] | null {
  const ops = IDS.filter((o) => scope === "both" || OBJ[o] === scope);
  return perms(ops).find((order) =>
    order.every((b, i) => order.slice(i + 1).every((later) => !mustPrecede(c, h, later, b, ops)))
    && order.every((o, i) => !isLook(o) || order.slice(0, i).some((w) => !isLook(w) && OBJ[w] === OBJ[o]) === saw(h, o)),
  ) ?? null;
}

/** The request went ahead and the shutdown saw nobody, so the database closes under a request. */
export const crash = (h: History) => !h.sawClose && !h.sawAdd;

/* ---------------- every history ---------------- */

export interface Tally { total: number; /** both parts pass and the whole does not */ gap: Record<Cond, number>; crashes: Record<Cond, number> }
const memo = new Map<boolean, Tally>();
export function everyHistory(busy = false): Tally {
  const known = memo.get(busy);
  if (known) return known;
  const lanes: [number, number][] = [];
  for (let a = 0; a + LEN <= SPAN; a++) for (let b = a + LEN; b + LEN <= SPAN; b++) lanes.push([a, b]);
  const zero = () => ({ quiescent: 0, sequential: 0, linearizable: 0 });
  const t: Tally = { total: 0, gap: zero(), crashes: zero() };
  for (const [add, look] of lanes) for (const [close, count] of lanes) for (const sawClose of [true, false]) for (const sawAdd of [true, false]) {
    const h: History = { start: { add, look, close, count }, sawClose, sawAdd, busy };
    t.total++;
    for (const c of CONDS) {
      if (!explain(c, h, "gauge") || !explain(c, h, "flag")) continue;
      if (!explain(c, h, "both")) t.gap[c]++;
      if (crash(h)) t.crashes[c]++;
    }
  }
  memo.set(busy, t);
  return t;
}

/* ---------------- the playground ---------------- */

export type Guess = "yes" | "no" | "linear";
export const ANSWER: Guess = "linear";
export interface State {
  h: History; pick: OpId; guess: Guess | null;
  judged: boolean; tried: boolean; moves: number;
}
export type Action =
  | { type: "guess"; guess: Guess } | { type: "pick"; id: OpId } | { type: "move"; by: -1 | 1 }
  | { type: "answer"; id: "look" | "count" } | { type: "busy" } | { type: "judge" } | { type: "every" } | { type: "reset" };

export const init = (): State => ({
  h: { start: { add: 0, look: 4, close: 3, count: 6 }, sawClose: false, sawAdd: false, busy: false },
  pick: "look", guess: null, judged: false, tried: false, moves: 0,
});

/** May the picked call move? The two calls of one thread never overlap or swap. */
export function canMove(s: State, by: -1 | 1): boolean {
  const t = s.h.start[s.pick] + by;
  if (t < 0 || t + LEN > SPAN) return false;
  const other = IDS.find((o) => o !== s.pick && THREAD[o] === THREAD[s.pick])!;
  return isLook(s.pick) ? t >= s.h.start[other] + LEN : t + LEN <= s.h.start[other];
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.judged ? s : { ...s, guess: a.guess };
    case "pick": return { ...s, pick: a.id };
    case "move": return canMove(s, a.by) ? { ...s, moves: s.moves + 1, h: { ...s.h, start: { ...s.h.start, [s.pick]: s.h.start[s.pick] + a.by } } } : s;
    case "answer": return { ...s, pick: a.id, h: a.id === "look" ? { ...s.h, sawClose: !s.h.sawClose } : { ...s.h, sawAdd: !s.h.sawAdd } };
    case "busy": return { ...s, h: { ...s.h, busy: !s.h.busy } };
    case "judge": return { ...s, judged: true };
    case "every": return { ...s, judged: true, tried: true };
    case "reset": return init();
  }
}
