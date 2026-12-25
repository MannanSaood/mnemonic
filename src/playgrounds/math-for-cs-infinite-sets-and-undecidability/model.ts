// After this, the reader can answer: can I promise a check that finds every script that never ends?
// Insight: no rule gets every script right, since for each rule there is a script that does the opposite of
// what the rule says. So choose which mistake you accept, or put a limit on the script while it runs.

export type Rule = "text" | "loops" | "trial";
export type Truth = "ends" | "never" | "unknown";
export type Verdict = "accept" | "reject" | "none";
export type Result = "right" | "missed" | "alarm" | "open";
export type Prediction = Rule | "no";
export interface Script { id: string; source: string; loop: "none" | "while"; truth: Truth | "opposite"; steps: number; about: string }

export const TRIAL = 1_000;
export const BUDGET = 1_000_000;
export const SCRIPTS: Script[] = [
  { id: "sum", source: "for (const x of items) total += x;", loop: "none", truth: "ends", steps: 20, about: "One round per item." },
  { id: "spin", source: "while (true) { check(); }", loop: "while", truth: "never", steps: Infinity, about: "Nothing ever leaves the loop." },
  { id: "retry", source: "while (true) { if (++tries === 3) break; }", loop: "while", truth: "ends", steps: 3, about: "Leaves in the third round." },
  { id: "wait", source: "while (!done) { }", loop: "while", truth: "never", steps: Infinity, about: "Nobody sets done." },
  { id: "count", source: "while (n < 1e12) n++;", loop: "while", truth: "ends", steps: 1e12, about: "Ends, after 1,000,000,000,000 steps." },
  { id: "chain", source: "while (n !== 1) n = n % 2 ? 3 * n + 1 : n / 2;", loop: "while", truth: "unknown", steps: 111, about: "Ends for every number tried so far, 27 for example after 111 steps. Nobody has proved it for all." },
  { id: "contrary", source: "if (rule(me) === 'ends') while (true) { }", loop: "while", truth: "opposite", steps: 1, about: "Asks your rule about itself and does the opposite." },
];

export function verdict(rule: Rule, s: Script): Verdict {
  if (rule === "text") return s.source.startsWith("while (true)") ? "reject" : "accept";
  if (rule === "loops") return s.loop === "while" ? "reject" : "accept";
  // The trial run of contrary asks the rule, which starts a trial run, and so on.
  if (s.truth === "opposite") return "none";
  return s.steps <= TRIAL ? "accept" : "reject";
}
export function truth(rule: Rule, s: Script): Truth {
  if (s.truth !== "opposite") return s.truth;
  return verdict(rule, s) === "reject" ? "ends" : "never";
}
export function result(rule: Rule, s: Script): Result {
  const v = verdict(rule, s), t = truth(rule, s);
  if (v === "none") return "missed";
  if (t === "unknown") return "open";
  if (t === "never") return v === "accept" ? "missed" : "right";
  return v === "reject" ? "alarm" : "right";
}
export const count = (rule: Rule, r: Result) => SCRIPTS.filter((s) => result(rule, s) === r).length;
/** With a limit, every script runs, and the worker is always free again. */
export const limited = (s: Script): "done" | "stopped" => (s.truth === "never" || s.steps > BUDGET ? "stopped" : "done");

export const SIZE = 5;
/** grid[p][i]: does program p end on input i? The new program does the opposite on the diagonal. */
export const contrary = (grid: boolean[][]) => grid.map((row, i) => !row[i]);

export interface State { rule: Rule | null; tried: Rule[]; limit: boolean; grid: boolean[][]; prediction: Prediction | null; revealed: boolean }
export type Action = { type: "predict"; value: Prediction } | { type: "rule"; value: Rule } | { type: "limit" } | { type: "flip"; p: number; i: number } | { type: "copy"; p: number } | { type: "reset" };
export const init = (): State => ({
  rule: null, tried: [], limit: false, prediction: null, revealed: false,
  grid: [[1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [1, 0, 1, 0, 1], [1, 1, 0, 0, 0], [0, 1, 1, 0, 1]].map((r) => r.map(Boolean)),
});
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "rule": { const tried = s.tried.includes(a.value) ? s.tried : [...s.tried, a.value]; return { ...s, rule: a.value, limit: false, tried, revealed: s.revealed || tried.length === 3 }; }
    case "limit": return { ...s, limit: !s.limit };
    case "flip": return { ...s, grid: s.grid.map((r, p) => (p === a.p ? r.map((x, i) => (i === a.i ? !x : x)) : r)) };
    // Try to put the new program into the list. It changes as soon as the list does.
    case "copy": { const line = contrary(s.grid); return { ...s, grid: s.grid.map((r, p) => (p === a.p ? line : r)) }; }
    case "reset": return init();
  }
}
