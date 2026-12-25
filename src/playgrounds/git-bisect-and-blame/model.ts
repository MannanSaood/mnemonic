// Purpose: after this, the reader can answer "how many tests do I need, and what if one of them
// cannot tell?"
// Insight: each honest answer halves what is left. One wrong answer sends the search astray for good.
//
// 1,000 commits. Commit 617 broke it. Commits 500, 501 and 750 do not build.
export const N = 1000, CULPRIT = 617, UNBUILDABLE = [500, 501, 750];

export type Policy = "bad" | "skip";
export interface Try { commit: number; result: "good" | "bad" | "unbuildable" }
export type Prediction = "10" | "50" | "500";
export interface State {
  policy: Policy;
  /** Everything up to `good` works, `bad` is broken. */
  good: number; bad: number;
  tries: Try[];
  commits: number; minutes: number;
  prediction: Prediction | null;
}
export type Action = { type: "policy"; value: Policy } | { type: "test" } | { type: "finish" } | { type: "commits"; value: number } | { type: "minutes"; value: number } | { type: "predict"; value: Prediction } | { type: "reset" };
export const init = (): State => ({ policy: "bad", good: 0, bad: N, tries: [], commits: 1000, minutes: 5, prediction: null });

export const done = (s: State) => s.bad - s.good === 1;
/** The middle, or the nearest commit to it that has not been skipped already. */
export function next(s: State): number | null {
  if (done(s)) return null;
  const mid = Math.floor((s.good + s.bad) / 2), skipped = new Set(s.policy === "skip" ? s.tries.filter((t) => t.result === "unbuildable").map((t) => t.commit) : []);
  for (let d = 0; d < N; d++) for (const c of [mid + d, mid - d]) if (c > s.good && c < s.bad && !skipped.has(c)) return c;
  return null;
}
function test(s: State): State {
  const c = next(s);
  if (c === null) return s;
  if (UNBUILDABLE.includes(c)) {
    const tries: Try[] = [...s.tries, { commit: c, result: "unbuildable" }];
    return s.policy === "skip" ? { ...s, tries } : { ...s, tries, bad: c };
  }
  const bad = c >= CULPRIT;
  return { ...s, tries: [...s.tries, { commit: c, result: bad ? "bad" : "good" }], ...(bad ? { bad: c } : { good: c }) };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    // another rule means another search
    case "policy": return { ...s, policy: a.value, good: 0, bad: N, tries: [] };
    case "test": return test(s);
    case "finish": { let n = s; while (next(n) !== null) n = test(n); return n; }
    case "commits": return { ...s, commits: a.value };
    case "minutes": return { ...s, minutes: a.value };
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}
export const found = (s: State) => (done(s) ? s.bad : null);
export const testsFor = (commits: number) => Math.ceil(Math.log2(commits));
