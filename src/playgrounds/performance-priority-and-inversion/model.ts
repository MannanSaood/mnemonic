// Priorities and priority inversion: three threads, one CPU.
//
// After this, the reader can answer: why does the most important thread finish last, and how do
// inheritance and a short critical section each change that?
//
// One CPU. In every unit of time the runnable thread with the highest priority runs. The shipper
// (low) takes the lock before the request (high) arrives; the report (middle) needs only the CPU.

export type Id = "ship" | "report" | "request";
export type Op = "cpu" | "lock";
export interface Setup { inherit: boolean; short: boolean; report: boolean }
export const START: Setup = { inherit: false, short: false, report: true };

interface Task { id: Id; prio: number; at: number; ops: Op[] }
export const NAMES: Record<Id, { name: string; prio: string }> = {
  request: { name: "Request", prio: "high" },
  report: { name: "Report", prio: "middle" },
  ship: { name: "Log shipper", prio: "low" },
};
const rep = (n: number, op: Op): Op[] => Array(n).fill(op);
/** Work per unit: "lock" needs the lock, "cpu" does not. */
export function tasks(s: Setup): Task[] {
  return [
    { id: "ship", prio: 1, at: 0, ops: s.short ? [...rep(1, "lock"), ...rep(6, "cpu")] : [...rep(7, "lock")] },
    { id: "request", prio: 3, at: 2, ops: [...rep(1, "cpu"), ...rep(1, "lock"), ...rep(2, "cpu")] },
    ...(s.report ? [{ id: "report" as const, prio: 2, at: 3, ops: rep(8, "cpu") }] : []),
  ];
}

export type Cell = "off" | "run" | "hold" | "ready" | "readyhold" | "blocked" | "boost";
export interface Result { rows: Record<Id, Cell[]>; end: Record<Id, number>; length: number }

export function run(s: Setup): Result {
  const ts = tasks(s).map((t) => ({ ...t, pc: 0 }));
  const rows: Record<Id, Cell[]> = { ship: [], report: [], request: [] };
  const end: Record<Id, number> = { ship: 0, report: 0, request: 0 };
  let holder: Id | null = null, now = 0;
  while (ts.some((t) => t.pc < t.ops.length) && now < 100) {
    const live = ts.filter((t) => t.at <= now && t.pc < t.ops.length);
    const blocked = live.filter((t) => t.ops[t.pc] === "lock" && holder !== null && holder !== t.id);
    const eff = (t: (typeof ts)[number]) => (s.inherit && t.id === holder ? Math.max(t.prio, ...blocked.map((b) => b.prio)) : t.prio);
    const best = live.filter((t) => !blocked.includes(t)).sort((a, b) => eff(b) - eff(a))[0];
    for (const t of ts) {
      let c: Cell = "off";
      if (live.includes(t)) {
        const has = holder === t.id || (t === best && t.ops[t.pc] === "lock");
        c = t === best ? (has ? (eff(t) > t.prio ? "boost" : "hold") : "run") : blocked.includes(t) ? "blocked" : has ? "readyhold" : "ready";
      }
      rows[t.id].push(c);
    }
    if (best) {
      if (best.ops[best.pc] === "lock") holder = best.id;
      best.pc++;
      if (holder === best.id && best.ops[best.pc] !== "lock") holder = null;
      if (best.pc === best.ops.length) end[best.id] = now + 1;
    }
    now++;
  }
  return { rows, end, length: now };
}
export const waited = (s: Setup) => run(s).rows.request.filter((c) => c === "blocked").length;

export type Guess = "request" | "report" | "ship";
export interface State { guess: Guess | null; setup: Setup; ran: boolean; tried: number[] }
export type Action = { type: "guess"; value: Guess } | { type: "set"; value: Partial<Setup> } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ guess: null, setup: START, ran: false, tried: [] });
export const revealed = (s: State) => s.ran;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "set": { const setup = { ...s.setup, ...a.value }; return { ...s, setup, tried: s.ran ? [...s.tried, run(setup).end.request] : s.tried }; }
    case "run": return { ...s, ran: true, tried: [run(s.setup).end.request] };
    case "reset": return init();
  }
}
