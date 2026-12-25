// After this, the reader can answer: which guard would have stopped a cleanup job that was fed a
// wrong list, and what does each guard let through?
// 100 machines. The job deletes every machine that the inventory does not list. Some machines
// in use are standbys, which have no traffic.

export const FLEET = 100;
export const LIMIT = 10;
export const PER_RUN = 3;
export type Input = "empty" | "zone" | "rename" | "good" | "project";
export const INPUTS: Record<Input, string> = { empty: "Empty list", zone: "One zone missing", rename: "One service renamed", good: "Correct list", project: "25 really unused" };
export interface Guards { size: boolean; cap: boolean; traffic: boolean }

const ALWAYS_IDLE = [12, 47, 88];
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);
export const idle = (input: Input) => new Set(input === "project" ? [...range(0, 23), 47, 88] : ALWAYS_IDLE);
export const isStandby = (i: number) => i % 12 === 5;

/** Machines that the inventory does not list. */
export function unlisted(input: Input): number[] {
  const wrong = input === "empty" ? range(0, FLEET) : input === "zone" ? range(30, 60) : input === "rename" ? range(74, 78) : [];
  return [...new Set([...wrong, ...idle(input)])].sort((a, b) => a - b);
}

export interface Report { planned: number; deleted: number[]; stopped: boolean; spared: number }
export interface State { input: Input; guards: Guards; gone: number[]; runs: number; last: Report | null; prediction: string | null; started: boolean; seen: { input: Input; guards: Guards; lost: number }[] }
export const inUse = (s: State, i: number) => !idle(s.input).has(i);
export const lost = (s: State) => s.gone.filter((i) => inUse(s, i)).length;
export const cleaned = (s: State) => s.gone.length - lost(s);

export function plan(s: State): number[] { const gone = new Set(s.gone); return unlisted(s.input).filter((i) => !gone.has(i)); }

export function run(s: State, approved = false): State {
  const todo = plan(s), size = FLEET - s.gone.length;
  let report: Report;
  if (s.guards.size && !approved && todo.length * 100 > LIMIT * size) report = { planned: todo.length, deleted: [], stopped: true, spared: 0 };
  else {
    const busy = (i: number) => inUse(s, i) && !isStandby(i);
    const ok = s.guards.traffic ? todo.filter((i) => !busy(i)) : todo;
    const deleted = s.guards.cap ? ok.slice(0, PER_RUN) : ok;
    report = { planned: todo.length, deleted, stopped: false, spared: todo.length - ok.length };
  }
  const next = { ...s, started: true, runs: s.runs + 1, gone: [...s.gone, ...report.deleted], last: report };
  return { ...next, seen: [...s.seen, { input: s.input, guards: s.guards, lost: lost(next) }] };
}

export type Action = { type: "predict"; value: string } | { type: "run" } | { type: "approve" } | { type: "input"; input: Input } | { type: "guard"; guard: keyof Guards } | { type: "refill" } | { type: "reset" };
export const init = (): State => ({ input: "empty", guards: { size: false, cap: false, traffic: false }, gone: [], runs: 0, last: null, prediction: null, started: false, seen: [] });
const fresh = (s: State): State => ({ ...s, gone: [], runs: 0, last: null });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.started ? s : { ...s, prediction: a.value };
    case "run": return run(s);
    case "approve": return s.last?.stopped ? run(s, true) : s;
    case "input": return { ...fresh(s), input: a.input };
    case "guard": return { ...fresh(s), guards: { ...s.guards, [a.guard]: !s.guards[a.guard] } };
    case "refill": return fresh(s);
    case "reset": return init();
  }
}
