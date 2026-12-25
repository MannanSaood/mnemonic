// The observer effect: stay within the budget.
//
// After this, the reader can answer: what will this tool cost here, and which is the cheapest tool
// that still answers the question?
//
// Overhead = events per second x time per event. A profiler costs samples per second x time per
// sample, no matter how many events there are. All times are example values in microseconds.

export const BUDGET = 0.01; // of one CPU
export const SAMPLE_ONE_IN = 64, PROFILE_HZ = 99;

export type QId = "cache" | "disk" | "cpu";
export interface Question { ask: string; event: string; perSec: number; takesUs: number }
export const QUESTIONS: Record<QId, Question> = {
  cache: { ask: "How long do the slowest 1 % of cache lookups take?", event: "cache lookups", perSec: 200_000, takesUs: 2 },
  disk: { ask: "Which disk requests took over 100 ms, and for which file?", event: "disk requests", perSec: 200, takesUs: 3000 },
  cpu: { ask: "Which function uses the most CPU time?", event: "function calls", perSec: 1_000_000, takesUs: 1 },
};
export const Q_IDS = Object.keys(QUESTIONS) as QId[];

export type TId = "count" | "hist" | "sampled" | "profile" | "line";
export interface Tool { name: string; us: number; does: string; answers: QId[]; lacks: Partial<Record<QId, string>> }
export const TOOLS: Record<TId, Tool> = {
  count: { name: "Count", us: 0.1, does: "adds one to a counter", answers: [],
    lacks: { cache: "It knows how many lookups there were, and not how long they took.", disk: "It knows how many requests there were, and nothing about any of them.", cpu: "It knows how often each function was called. A rare one may use the most time." } },
  hist: { name: "Histogram", us: 0.2, does: "takes the time and adds to a range", answers: ["cache"],
    lacks: { disk: "It shows that some requests took over 100 ms, but not which ones.", cpu: "It shows how long calls take, but a call that waits counts like one that works." } },
  sampled: { name: "Histogram, 1 in 64", us: 0.2, does: "the same, for one event in 64", answers: ["cache"],
    lacks: { disk: "It leaves out 63 of 64 requests and forgets the rest.", cpu: "It shows how long calls take, but a call that waits counts like one that works." } },
  profile: { name: "Profiler, 99 per second", us: 10, does: "looks at what runs, 99 times a second", answers: ["cpu"],
    lacks: { cache: "It sees where time goes, and never one lookup from start to end.", disk: "A thread that waits for the disk does not run, so it is not seen." } },
  line: { name: "A line for each", us: 20, does: "writes time, name and duration", answers: ["cache", "disk"],
    lacks: { cpu: "Durations contain waiting, so the longest call need not be the one that works most." } },
};
export const T_IDS = Object.keys(TOOLS) as TId[];
const SKIP_US = 0.01; // deciding not to measure

/** CPU time per second of real time; 1 is one whole CPU. */
export function cost(q: QId, t: TId): number {
  const { perSec } = QUESTIONS[q], { us } = TOOLS[t];
  if (t === "profile") return (PROFILE_HZ * us) / 1e6;
  if (t === "sampled") return (perSec * (SKIP_US + us / SAMPLE_ONE_IN)) / 1e6;
  return (perSec * us) / 1e6;
}
export const answers = (q: QId, t: TId) => TOOLS[t].answers.includes(q);
export const fits = (q: QId, t: TId) => cost(q, t) <= BUDGET;
export const good = (q: QId, t: TId) => answers(q, t) && fits(q, t);
/** How long an event seems to take under a tool that works on each one. */
export const seems = (q: QId, t: TId) => QUESTIONS[q].takesUs + (t === "line" || t === "hist" || t === "count" ? TOOLS[t].us : 0);
export function money(c: number): string {
  if (c >= 1) return `${c.toLocaleString("en-US", { maximumFractionDigits: 1 })} CPUs`;
  return `${(c * 100).toLocaleString("en-US", { maximumFractionDigits: 2 })} % of a CPU`;
}

export type Guess = "small" | "part" | "four";
export interface State { guess: Guess | null; q: QId; picks: Record<QId, TId | null> }
export type Action = { type: "guess"; value: Guess } | { type: "question"; value: QId } | { type: "pick"; value: TId } | { type: "reset" };
export const init = (): State => ({ guess: null, q: "cache", picks: { cache: null, disk: null, cpu: null } });
export const revealed = (s: State) => Q_IDS.some((q) => s.picks[q] !== null);
export const solved = (s: State) => Q_IDS.filter((q) => s.picks[q] && good(q, s.picks[q]!)).length;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "question": return { ...s, q: a.value };
    case "pick": return { ...s, picks: { ...s.picks, [s.q]: a.value } };
    case "reset": return init();
  }
}
