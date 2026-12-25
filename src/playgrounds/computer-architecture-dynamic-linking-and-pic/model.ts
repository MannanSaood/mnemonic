// Dynamic-linking playground: a program, a table with one slot for each function, and a resolver.
//
// Purpose. After this, the reader can answer: "When does a missing function show up?" When its name
// is looked up. That is at start if the program binds everything then, and at the first call if it
// binds lazily. The lookup writes into the table, and the shared code never changes.
//
// Addresses are invented. The order of events is that of lazy binding on x86-64 Linux, where a
// fresh slot points back into the stub, which then calls the resolver.

export const FUNCS = ["fee_minor", "tax_minor", "round_up"] as const;
export type Func = (typeof FUNCS)[number];
export type Bind = "lazy" | "now";
export type Version = "1.4" | "2.0";
const PAY: Record<Version, Partial<Record<Func, number>>> = {
  "1.4": { fee_minor: 0x7f3a10001180, tax_minor: 0x7f3a10001240, round_up: 0x7f3a10001300 },
  "2.0": { fee_minor: 0x7f3a100011c0, tax_minor: 0x7f3a100012a0 },
};
const TRACE: Partial<Record<Func, number>> = { fee_minor: 0x7f3a30001050 };
export const STUB: Record<Func, number> = { fee_minor: 0x401036, tax_minor: 0x401046, round_up: 0x401056 };
export const hex = (n: number) => "0x" + n.toString(16);

export interface Config { bind: Bind; version: Version; trace: boolean }
export interface Found { addr: number; lib: string }
export function find(name: Func, c: Config): Found | null {
  const t = c.trace ? TRACE[name] : undefined, p = PAY[c.version][name];
  return t ? { addr: t, lib: "libtrace.so" } : p ? { addr: p, lib: "libpay.so" } : null;
}

export interface Slot { addr: number; lib: string | null }
export type Status = "stopped" | "running" | "refused" | "crashed";
export type At = "program" | "stub" | "resolver" | "function";
export interface Trip { func: Func; at: At; resolved: boolean; steps: string[]; done: boolean }
export type GoalId = "twice" | "late" | "early" | "trace";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "twice", text: "Call the same function twice and compare the steps." },
  { id: "late", text: "Let a missing function end the running program." },
  { id: "early", text: "Find the same missing function before the program runs." },
  { id: "trace", text: "Send a call to another library without changing the program." },
];
export interface State extends Config { status: Status; slots: Record<Func, Slot>; locked: boolean; lookups: number; calls: number; trip: Trip | null; message: string; firstSteps: number | null; laterSteps: number | null; goals: Record<GoalId, boolean> }
const empty = (): Record<Func, Slot> => ({ fee_minor: { addr: STUB.fee_minor, lib: null }, tax_minor: { addr: STUB.tax_minor, lib: null }, round_up: { addr: STUB.round_up, lib: null } });
export const init = (): State => ({ bind: "lazy", version: "1.4", trace: false, status: "stopped", slots: empty(), locked: false, lookups: 0, calls: 0, trip: null, message: "The program is not running.", firstSteps: null, laterSteps: null, goals: { twice: false, late: false, early: false, trace: false } });

export type Action = { type: "set"; config: Partial<Config> } | { type: "start" } | { type: "call"; func: Func } | { type: "next" } | { type: "reset" };

function start(s: State): State {
  const base: State = { ...s, slots: empty(), locked: false, lookups: 0, calls: 0, trip: null };
  if (s.bind === "lazy") return { ...base, status: "running", message: "Started at once. No name has been looked up, and every slot points back to its stub." };
  const slots = empty();
  let lookups = 0;
  for (const f of FUNCS) {
    const hit = find(f, s);
    lookups++;
    if (!hit) return { ...base, slots, lookups, status: "refused", message: `The program does not start: undefined symbol ${f}.`, goals: { ...s.goals, early: true } };
    slots[f] = hit;
  }
  return { ...base, slots, lookups, locked: true, status: "running", message: `Started after ${lookups} lookups. The table is complete and read-only.` };
}

function next(s: State): State {
  const t = s.trip;
  if (!t || t.done || s.status !== "running") return s;
  const go = (at: At, text: string, more: Partial<Trip> = {}): Trip => ({ ...t, at, steps: [...t.steps, text], ...more });
  const slot = s.slots[t.func];
  if (t.at === "program") return { ...s, trip: go("stub", `The stub reads the slot of ${t.func}: ${hex(slot.addr)}.`) };
  if (t.at === "stub" && slot.lib) {
    const trip = go("function", `Jump to ${t.func} in ${slot.lib}.`, { done: true }), n = trip.steps.length;
    return { ...s, trip, firstSteps: t.resolved ? n : s.firstSteps, laterSteps: t.resolved ? s.laterSteps : n, goals: { ...s.goals, twice: s.goals.twice || (!t.resolved && !s.locked), trace: s.goals.trace || slot.lib === "libtrace.so" } };
  }
  if (t.at === "stub") return { ...s, trip: go("resolver", "The slot points back into the stub, so the resolver is called.") };
  const hit = find(t.func, s);
  if (!hit) return { ...s, lookups: s.lookups + 1, status: "crashed", trip: go("resolver", `No library has ${t.func}.`, { done: true }), message: `The program ends: symbol lookup error, undefined symbol ${t.func}.`, goals: { ...s.goals, late: true } };
  return { ...s, lookups: s.lookups + 1, slots: { ...s.slots, [t.func]: hit }, trip: go("stub", `The resolver finds ${t.func} in ${hit.lib} and writes ${hex(hit.addr)} into the slot.`, { resolved: true }) };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "set": return { ...s, ...a.config, status: "stopped", slots: empty(), locked: false, lookups: 0, calls: 0, trip: null, message: "The program is not running." };
    case "start": return start(s);
    case "call": return s.status !== "running" || (s.trip && !s.trip.done) ? s : { ...s, calls: s.calls + 1, trip: { func: a.func, at: "program", resolved: false, done: false, steps: [`The program calls the stub of ${a.func}.`] } };
    case "next": return next(s);
    case "reset": return init();
  }
}
