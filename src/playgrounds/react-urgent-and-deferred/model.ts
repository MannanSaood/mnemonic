// Purpose: after this, the reader can answer: "What becomes faster when I mark an update as a
// transition, what does not, and which update must never be marked?"
//
// One insight: the work stays as long as it was. React may stop in the middle of it, show the
// letter, and throw away a render that is out of date.
//
// The View runs real React updates and measures them. simulate() is the rule behind it, so that the
// tests can check what the lesson promises.

export type Mode = "urgent" | "deferred" | "all";
export const MODE: Record<Mode, string> = { urgent: "Everything urgent", deferred: "List in a transition", all: "Text in the transition too" };
export const WORD = "refund";
export const GAP = 120;
export const ROWS = [30, 160, 320] as const;
export type Rows = (typeof ROWS)[number];
/** Each line works for this long, in ms, on purpose. */
export const LINE_MS = 1;

export interface Letter { text: string; at: number; late: number }
export interface Run { mode: Mode; rows: Rows; letters: Letter[]; started: number; finished: number; tail: number }
export const worst = (r: Run) => Math.max(0, ...r.letters.map((l) => l.late));
export const thrown = (r: Run) => Math.max(0, r.started - r.finished);

/** One thread. at and late in ms. tail: how long after the last letter the list is right. */
export function simulate(mode: Mode, rows: Rows, count = WORD.length, gap = GAP): Run {
  const cost = rows * LINE_MS, at = Array.from({ length: count }, (_, i) => i * gap);
  const letter = (i: number, shown: number): Letter => ({ text: WORD.slice(0, i + 1), at: at[i], late: shown - at[i] });
  if (mode === "urgent") {
    let free = 0;
    const letters = at.map((t, i) => { free = Math.max(free, t) + cost; return letter(i, free); });
    return { mode, rows, letters, started: count, finished: count, tail: free - at[count - 1] };
  }
  // A newer letter arrives before the list is done: the render is thrown away and starts again.
  const done = at.map((t, i) => (i === count - 1 || t + cost <= at[i + 1] ? t + cost : null));
  const letters = at.map((t, i) => letter(i, mode === "deferred" ? t : done.slice(i).find((d) => d !== null)!));
  return { mode, rows, letters, started: count, finished: done.filter((d) => d !== null).length, tail: cost };
}

export type Goal = "late" | "thrown" | "wrong" | "small";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "late", text: "See a letter appear at least 200 ms late." },
  { id: "thrown", text: "Make React throw away a list that is out of date." },
  { id: "wrong", text: "Put the text into the transition and watch the letters wait." },
  { id: "small", text: "Find a list so small that urgent is good enough." },
];
export type Predict = "faster" | "same" | "skipped";
export const PREDICT_ANSWER: Predict = "same";
export interface State { mode: Mode; rows: Rows; runs: Partial<Record<Mode, Run>>; last: Run | null; done: Goal[]; predict: Predict | null }
export type Action =
  | { type: "mode"; value: Mode }
  | { type: "rows"; value: Rows }
  | { type: "ran"; run: Run }
  | { type: "predict"; value: Predict }
  | { type: "reset" };
export const init = (): State => ({ mode: "urgent", rows: 160, runs: {}, last: null, done: [], predict: null });
export const revealed = (s: State) => s.done.includes("thrown");

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "mode": return { ...s, mode: a.value, last: null };
    case "rows": return { ...s, rows: a.value, runs: {}, last: null };
    case "ran": {
      const r = a.run, now: Goal[] = [];
      if (r.mode !== s.mode || r.rows !== s.rows) return s; // the last report of a run that was replaced
      if (r.mode === "urgent" && worst(r) >= 200) now.push("late");
      if (r.mode === "deferred" && thrown(r) > 0) now.push("thrown");
      if (r.mode === "all" && worst(r) >= 200) now.push("wrong");
      if (r.mode === "urgent" && r.letters.length >= 3 && worst(r) < 100) now.push("small");
      return { ...s, last: r, runs: { ...s.runs, [r.mode]: r }, done: [...new Set([...s.done, ...now])] };
    }
  }
}
