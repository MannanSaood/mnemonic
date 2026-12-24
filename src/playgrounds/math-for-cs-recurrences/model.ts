// Recurrence playground: where does a recursive job spend its reads?
//
// After this, the reader can answer: "This function calls itself on parts of its input. Which
// level of the call tree pays, and what does one more recursive call do to the total?"
// Core insight: add up the work level by level. If a level costs less than the one above, the top
// decides. If all levels cost the same, multiply by their number. If each level costs more, the
// bottom decides, and one extra call per part can turn 22 seconds into 25 days.
//
// Pure and deterministic. `execute` runs the real recursion on small inputs to check the sums.

export const MIN_EXP = 6, MAX_EXP = 24, READS_PER_SECOND = 1_000_000;

export interface Job {
  /** The table has 2^exp rows. Even, so that it splits into 2 or 4 parts down to single rows. */
  exp: number;
  /** One damaged row, or every row damaged. */
  damage: "one" | "every";
  /** The log line calls the function once more on every part. */
  log: boolean;
  /** A call reads every row in its range, or one stored checksum. */
  work: "scan" | "stored";
  parts: 2 | 4;
}
export interface Level { calls: number; size: number; work: number }

/** The call tree, level by level. A call on a part with no damage stops at once. */
export function levels({ exp, damage, log, work, parts }: Job): Level[] {
  const depth = exp / Math.log2(parts), times = log ? 2 : 1, bad = damage === "one" ? 1 : parts;
  const out: Level[] = [];
  for (let k = 0, damaged = 1, clean = 0; k <= depth; k++) {
    const calls = damaged + clean, size = 2 ** exp / parts ** k;
    out.push({ calls, size, work: calls * (work === "scan" ? size : 1) });
    clean = damaged * (parts - bad) * times;
    damaged *= bad * times;
  }
  return out;
}
export const total = (j: Job) => levels(j).reduce((t, l) => t + l.work, 0);

/** Work on one level divided by the work on the level above, once the tree is under way. */
export function ratio(j: Job): number {
  const continuing = (j.damage === "one" ? 1 : j.parts) * (j.log ? 2 : 1);
  return j.work === "scan" ? continuing / j.parts : continuing;
}
export type Shape = "shrinks" | "equal" | "grows";
export const shape = (j: Job): Shape => (ratio(j) < 1 ? "shrinks" : ratio(j) > 1 ? "grows" : "equal");
export const seconds = (reads: number) => reads / READS_PER_SECOND;

/** Run the recursion for real and count reads per level. Use small tables only. */
export function execute(j: Job): number[] {
  const n = 2 ** j.exp, reads: number[] = [];
  const diff = (lo: number, hi: number, level: number): number => {
    reads[level] = (reads[level] ?? 0) + (j.work === "scan" ? hi - lo : 1);
    if (j.damage === "one" && lo > 0) return 0; // the damaged row is row 0
    if (hi - lo === 1) return 1;
    const size = (hi - lo) / j.parts;
    let found = 0;
    for (let p = 0; p < j.parts; p++) {
      if (j.log) diff(lo + p * size, lo + (p + 1) * size, level + 1); // only to print the count
      found += diff(lo + p * size, lo + (p + 1) * size, level + 1);
    }
    return found;
  };
  diff(0, n, 0);
  return reads;
}

export const CHALLENGES = [
  { id: "grows", text: "With every row damaged, add the log line." },
  { id: "equal", text: "Keep the log line and find a table where all levels cost the same." },
  { id: "shrinks", text: "Make every level cost less than the one above." },
  { id: "few", text: "Find one damaged row among 2^20 with fewer than 100 reads." },
] as const;

export type Prediction = "same" | "double" | "days";
export interface State extends Job {
  prediction: Prediction | null;
  revealed: boolean;
  done: Record<(typeof CHALLENGES)[number]["id"], boolean>;
}
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "exp"; value: number }
  | { type: "damage"; value: Job["damage"] }
  | { type: "log" }
  | { type: "work"; value: Job["work"] }
  | { type: "parts"; value: Job["parts"] }
  | { type: "reset" };

export const init = (): State => ({
  exp: 20, damage: "every", log: false, work: "scan", parts: 2, prediction: null, revealed: false,
  done: { grows: false, equal: false, shrinks: false, few: false },
});

function score(s: State): State {
  const sh = shape(s), asked = s.damage === "every" && s.log && s.work === "scan" && s.parts === 2 && s.exp === 20;
  return {
    ...s,
    revealed: s.revealed || asked,
    done: {
      grows: s.done.grows || (s.damage === "every" && s.log && sh === "grows"),
      equal: s.done.equal || (s.log && sh === "equal"),
      shrinks: s.done.shrinks || sh === "shrinks",
      few: s.done.few || (s.damage === "one" && s.exp === 20 && total(s) < 100),
    },
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "exp": return score({ ...s, exp: Math.max(MIN_EXP, Math.min(MAX_EXP, Math.round(a.value / 2) * 2)) });
    case "damage": return score({ ...s, damage: a.value });
    case "log": return score({ ...s, log: !s.log });
    case "work": return score({ ...s, work: a.value });
    case "parts": return score({ ...s, parts: a.value });
    case "reset": return init();
  }
}
