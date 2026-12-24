// Purpose: after this, the reader can answer: "When do these requests start, what does the caller
// get when one fails, and what are the other requests doing at that moment?"
//
// One insight: await decides who waits, and nothing else. Awaiting in a loop starts each call only
// after the previous one ended. Promise.all starts them together, but on the first failure it
// answers at once while the others keep running. A call that nobody awaits takes its error with it.
//
// The model works out one timeline per way of writing the same function. The tests run the real
// code against a fake clock and compare every number.

export type Way = "loop" | "all" | "settled" | "forgot";
export const WAYS: Way[] = ["loop", "all", "settled", "forgot"];

export interface Call { name: string; ms: number; fails: boolean }
export const MIN_MS = 50;
export const MAX_MS = 1200;

export const WAY: Record<Way, { label: string; code: string[] }> = {
  loop: { label: "await in a loop", code: [
    "const quotes = [];",
    "for (const c of carriers) {",
    "  quotes.push(await c.quote(cart));",
    "}",
    "return quotes;",
  ] },
  all: { label: "Promise.all", code: [
    "return await Promise.all(",
    "  carriers.map((c) => c.quote(cart)),",
    ");",
  ] },
  settled: { label: "Promise.allSettled", code: [
    "const results = await Promise.allSettled(",
    "  carriers.map((c) => c.quote(cart)),",
    ");",
    "return results.filter((r) => r.status === \"fulfilled\")",
    "  .map((r) => r.value);",
  ] },
  forgot: { label: "forEach, nobody awaits", code: [
    "const quotes = [];",
    "carriers.forEach(async (c) => {",
    "  quotes.push(await c.quote(cart));",
    "});",
    "return quotes;",
  ] },
};

/** shown: its quote is on the page. unseen: it succeeded, but no caller gets the quote. */
export type Fate = "shown" | "unseen" | "failed" | "notStarted" | "killed";
export interface Bar { start: number; end: number; fate: Fate }

export interface Run {
  bars: Bar[];
  /** when the caller gets its answer */
  answerAt: number;
  /** the caller's catch block runs */
  error: boolean;
  quotes: number;
  /** calls still in flight at the moment of the answer */
  running: number;
  /** quotes that succeeded, each holding a delivery slot, for a customer who never sees them */
  unseen: number;
  /** the failure reached no handler, so Node ends the process at this time */
  exitAt: number | null;
}

export function simulate(way: Way, calls: Call[]): Run {
  const failTimes = calls.filter((c) => c.fails).map((c) => c.ms);
  const firstFail = failTimes.length ? Math.min(...failTimes) : null;
  let bars: Bar[] = [];
  let answerAt = 0;
  let error = false;
  let exitAt: number | null = null;

  if (way === "loop") {
    let t = 0;
    for (const c of calls) {
      if (error) { bars.push({ start: t, end: t, fate: "notStarted" }); continue; }
      bars.push({ start: t, end: t + c.ms, fate: c.fails ? "failed" : "shown" });
      t += c.ms;
      if (c.fails) error = true;
    }
    answerAt = t;
  } else {
    bars = calls.map((c) => ({ start: 0, end: c.ms, fate: c.fails ? "failed" : "shown" }));
    if (way === "all") {
      error = firstFail !== null;
      answerAt = firstFail ?? Math.max(...calls.map((c) => c.ms));
    } else if (way === "settled") {
      answerAt = Math.max(...calls.map((c) => c.ms));
    } else {
      exitAt = firstFail;
      bars = bars.map((b) => (exitAt !== null && b.end > exitAt ? { ...b, end: exitAt, fate: "killed" } : { ...b, fate: b.fate === "shown" ? "unseen" : b.fate }));
    }
  }
  if (error) bars = bars.map((b) => (b.fate === "shown" ? { ...b, fate: "unseen" } : b));
  const running = bars.filter((b) => b.fate !== "notStarted" && b.start <= answerAt && b.end > answerAt).length;
  const count = (f: Fate) => bars.filter((b) => b.fate === f).length;
  return { bars, answerAt, error, quotes: count("shown"), running, unseen: count("unseen"), exitAt };
}

/* ---------------- playground state ---------------- */

export type Predict = "cancelled" | "continue" | "waits";
export const PREDICT_ANSWER: Predict = "continue";
export type ChallengeId = "fast" | "orphans" | "partial" | "lost";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "fast", text: "Show all four quotes in under a second." },
  { id: "orphans", text: "Answer with an error while two or more calls are still running." },
  { id: "partial", text: "Let one carrier fail and still show three quotes." },
  { id: "lost", text: "Cause a failure that the caller's catch block never sees." },
];

export interface State { way: Way; calls: Call[]; predict: Predict | null; sawFailure: boolean; done: ChallengeId[] }
export type Action =
  | { type: "way"; value: Way }
  | { type: "ms"; index: number; value: number }
  | { type: "fails"; index: number; value: boolean }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const START: Call[] = [
  { name: "Post", ms: 300, fails: false },
  { name: "Courier", ms: 550, fails: false },
  { name: "Express", ms: 200, fails: false },
  { name: "Freight", ms: 800, fails: false },
];

export const init = (): State => ({ way: "loop", calls: START, predict: null, sawFailure: false, done: [] });

function note(s: State): State {
  const r = simulate(s.way, s.calls);
  const hit: ChallengeId[] = [];
  if (r.quotes === s.calls.length && r.answerAt < 1000) hit.push("fast");
  if (r.error && r.running >= 2) hit.push("orphans");
  if (!r.error && r.quotes === 3) hit.push("partial");
  if (r.exitAt !== null) hit.push("lost");
  return { ...s, sawFailure: s.sawFailure || (s.way === "all" && r.error), done: [...new Set([...s.done, ...hit])] };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.sawFailure ? s : { ...s, predict: a.value };
    case "way": return note({ ...s, way: a.value });
    case "ms": {
      const ms = Math.min(MAX_MS, Math.max(MIN_MS, Math.round(a.value)));
      return note({ ...s, calls: s.calls.map((c, i) => (i === a.index ? { ...c, ms } : c)) });
    }
    case "fails": return note({ ...s, calls: s.calls.map((c, i) => (i === a.index ? { ...c, fails: a.value } : c)) });
  }
}
