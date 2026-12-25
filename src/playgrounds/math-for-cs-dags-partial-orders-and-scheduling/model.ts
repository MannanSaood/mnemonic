// Scheduling playground: one CI pipeline, a number of runners, and tasks that can be split.
//
// After this, the reader can answer: "The build takes 25 minutes. Will more runners help, and if
// not, what will?"
// Core insight: no number of runners beats the longest chain of tasks that wait for each other.
// Total work and that chain limit every schedule. Past that point only a shorter chain helps.
//
// Pure and deterministic: the schedule is a real list schedule over the task graph.

export const MAX_RUNNERS = 16, MAX_PARTS = 3, GOAL = 20, GOAL_SPLITS = 2;
export interface Task { id: string; label: string; minutes: number; needs: string[]; fixed?: boolean }
export const TASKS: Task[] = [
  { id: "checkout", label: "Checkout", minutes: 1, needs: [], fixed: true },
  { id: "install", label: "Install", minutes: 3, needs: ["checkout"] },
  { id: "lint", label: "Lint", minutes: 3, needs: ["install"] },
  { id: "types", label: "Type check", minutes: 4, needs: ["install"] },
  { id: "codegen", label: "Codegen", minutes: 2, needs: ["install"] },
  { id: "docs", label: "Docs", minutes: 4, needs: ["codegen"] },
  { id: "compile", label: "Compile", minutes: 6, needs: ["codegen"] },
  { id: "unit1", label: "Unit: billing", minutes: 5, needs: ["compile"] },
  { id: "unit2", label: "Unit: ledger", minutes: 5, needs: ["compile"] },
  { id: "unit3", label: "Unit: auth", minutes: 5, needs: ["compile"] },
  { id: "unit4", label: "Unit: api", minutes: 5, needs: ["compile"] },
  { id: "image", label: "Image", minutes: 3, needs: ["compile"] },
  { id: "scan", label: "Scan", minutes: 3, needs: ["image"] },
  { id: "e2e", label: "End to end", minutes: 9, needs: ["image"] },
  { id: "release", label: "Release", minutes: 1, needs: ["lint", "types", "docs", "unit1", "unit2", "unit3", "unit4", "scan", "e2e"], fixed: true },
];
export type Parts = Record<string, number>;
export const partsOf = (parts: Parts, id: string) => parts[id] ?? 1;

/** Longest path to the end of the graph, from the start of each task. */
function tails(parts: Parts): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of [...TASKS].reverse()) {
    const after = TASKS.filter((x) => x.needs.includes(t.id)).map((x) => out[x.id]);
    out[t.id] = t.minutes / partsOf(parts, t.id) + Math.max(0, ...after);
  }
  return out;
}
export const work = () => TASKS.reduce((n, t) => n + t.minutes, 0);
/** The longest chain: its length and its tasks, first to last. */
export function chain(parts: Parts): { minutes: number; ids: string[] } {
  const tail = tails(parts), ids: string[] = [];
  let ready = TASKS.filter((t) => t.needs.length === 0);
  while (ready.length) {
    const best = ready.reduce((a, b) => (tail[b.id] > tail[a.id] + 1e-9 ? b : a));
    ids.push(best.id);
    ready = TASKS.filter((t) => t.needs.includes(best.id));
  }
  return { minutes: tail[ids[0]], ids };
}
export const atLeast = (parts: Parts, runners: number) => Math.max(chain(parts).minutes, work() / runners);
export const atMost = (parts: Parts, runners: number) => { const c = chain(parts).minutes; return c + (work() - c) / runners; };

export interface Bar { id: string; part: number; runner: number; start: number; end: number }
/** Give every free runner a ready task, the one with the longest chain behind it first. */
export function schedule(parts: Parts, runners: number): { bars: Bar[]; minutes: number } {
  const tail = tails(parts), bars: Bar[] = [], free = Array.from({ length: runners }, () => 0), done: Record<string, number> = {};
  const units = TASKS.flatMap((t) => Array.from({ length: partsOf(parts, t.id) }, (_, part) => ({ t, part }))), left = new Set(units);
  let now = 0;
  while (left.size) {
    for (const u of units) if (!left.has(u) && done[u.t.id] === undefined) {
      const mine = bars.filter((b) => b.id === u.t.id);
      if (mine.length === partsOf(parts, u.t.id)) done[u.t.id] = Math.max(...mine.map((b) => b.end));
    }
    const ready = [...left].filter((u) => u.t.needs.every((n) => done[n] !== undefined && done[n] <= now + 1e-9)).sort((a, b) => tail[b.t.id] - tail[a.t.id]);
    for (const u of ready) {
      const runner = free.findIndex((f) => f <= now + 1e-9);
      if (runner < 0) break;
      const end = now + u.t.minutes / partsOf(parts, u.t.id);
      bars.push({ id: u.t.id, part: u.part, runner, start: now, end });
      free[runner] = end;
      left.delete(u);
    }
    if (left.size) now = Math.min(...bars.map((b) => b.end).filter((e) => e > now + 1e-9));
  }
  return { bars, minutes: Math.max(...bars.map((b) => b.end)) };
}

export const CHALLENGES = [
  { id: "stuck", text: `Give the pipeline ${MAX_RUNNERS} runners.` },
  { id: "useless", text: "Split a task that does not make the build any faster." },
  { id: "goal", text: `Get below ${GOAL} minutes with at most ${GOAL_SPLITS} splits.` },
  { id: "starved", text: "Find a number of runners where the work is the limit, and not the chain." },
] as const;

export type Prediction = "quarter" | "half" | "same";
export interface State {
  runners: number;
  parts: Parts;
  prediction: Prediction | null;
  revealed: boolean;
  /** Build time before the last change, to show what the change bought. */
  before: number | null;
  last: string | null;
  done: Record<(typeof CHALLENGES)[number]["id"], boolean>;
}
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "runners"; value: number }
  | { type: "split"; id: string }
  | { type: "join" }
  | { type: "reset" };

export const init = (): State => ({
  runners: 4, parts: {}, prediction: null, revealed: false, before: null, last: null,
  done: { stuck: false, useless: false, goal: false, starved: false },
});
export const splits = (s: Pick<State, "parts">) => Object.values(s.parts).reduce((n, p) => n + p - 1, 0);

function change(s: State, next: Partial<State>, last: string, split: boolean): State {
  const old = schedule(s.parts, s.runners).minutes, n = { ...s, ...next, last, before: old };
  const now = schedule(n.parts, n.runners).minutes;
  return {
    ...n,
    revealed: s.revealed || n.runners === MAX_RUNNERS,
    done: {
      stuck: s.done.stuck || n.runners === MAX_RUNNERS,
      useless: s.done.useless || (split && now > old - 1e-9),
      goal: s.done.goal || (now < GOAL && splits(n) <= GOAL_SPLITS),
      starved: s.done.starved || work() / n.runners > chain(n.parts).minutes,
    },
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "runners": {
      const runners = Math.max(1, Math.min(MAX_RUNNERS, Math.round(a.value)));
      return runners === s.runners ? s : change(s, { runners }, `${s.runners} → ${runners} runners`, false);
    }
    case "split": {
      const t = TASKS.find((x) => x.id === a.id);
      if (!t || t.fixed || partsOf(s.parts, a.id) >= MAX_PARTS) return s;
      const n = partsOf(s.parts, a.id) + 1;
      return change(s, { parts: { ...s.parts, [a.id]: n } }, `${t.label} in ${n} parts`, true);
    }
    case "join": return change(s, { parts: {} }, "All tasks whole again", false);
    case "reset": return init();
  }
}
