// Purpose: after this, the reader can answer: "All tests pass and everything compiles. Which mistake
// in a generic function can still be there, and what would have caught it?"
// Core insight: a unit test sees what the code does and never sees a type. A type test must ask for
// equality, because any and a type that promises too much both pass a check for assignability.
//
// The unit test really runs in the reader's browser, against four versions of the event bus. What the
// type checks say was recorded with TypeScript 5.9 for each version of the signature.

export type Bug = "any" | "wide" | "extra" | "broadcast";
export type Guard = "unit" | "assign" | "negative" | "equal";
export const BUGS: Bug[] = ["any", "wide", "extra", "broadcast"];
export const GUARDS: Guard[] = ["unit", "assign", "negative", "equal"];

export const BUG: Record<Bug, { label: string; signature: string; later: string }> = {
  any: { label: "The payload becomes any", signature: "on(names: Name | Name[], fn: (e: any) => void)", later: "The field cents is renamed. No listener gets an error, and receipts say NaN." },
  wide: { label: "The payload is any of the events", signature: "on(names: Name | Name[], fn: (e: Events[Name]) => void)", later: "Listeners that read cents do not compile." },
  extra: { label: "The payload promises a date", signature: "on<N extends Name>(…, fn: (e: Events[N] & { at: Date }) => void)", later: "Someone sorts receipts by e.at. The compiler agrees and the job crashes." },
  broadcast: { label: "Every listener gets every event", signature: "on<N extends Name>(…, fn: (e: Events[N]) => void)", later: "A failed payment sends a receipt." },
};
export const GUARD: Record<Guard, { label: string; code: string }> = {
  unit: { label: "Unit test", code: 'emit("invoice.paid", …); assert.deepEqual(got, [paid])' },
  assign: { label: "Type test: fits into", code: 'const p: Events["invoice.paid"] = e;' },
  negative: { label: "Type test: must not compile", code: "// @ts-expect-error\ne.cents.trim();" },
  equal: { label: "Type test: is exactly", code: 'const ok: Equal<typeof e, Events["invoice.paid"]> = true;' },
};

/** The bus as it runs. Only one of the four mistakes changes what it does. */
export function createBus(bug: Bug | null) {
  const subs: { names: string[]; fn: (e: unknown) => void }[] = [];
  return {
    on(names: string | string[], fn: (e: unknown) => void) { subs.push({ names: [names].flat(), fn }); },
    emit(name: string, e: unknown) { for (const s of subs) if (bug === "broadcast" || s.names.includes(name)) s.fn(e); },
  };
}
export function unitTestPasses(bug: Bug | null): boolean {
  const bus = createBus(bug), got: unknown[] = [], paid = { id: "812", cents: 4990 };
  bus.on("invoice.paid", (e) => got.push(e));
  bus.emit("invoice.paid", paid);
  bus.emit("invoice.failed", { id: "813", reason: "card" });
  return got.length === 1 && got[0] === paid;
}
/** What tsc says about each type test. The empty string means that it passes. */
const TYPES: Record<Exclude<Guard, "unit">, Record<Bug, string>> = {
  assign: { any: "", wide: "TS2322: 'cents' is missing in one of the events.", extra: "", broadcast: "" },
  negative: { any: "TS2578: Unused '@ts-expect-error' directive.", wide: "", extra: "", broadcast: "" },
  equal: { any: "TS2322: 'true' is not assignable to 'false'.", wide: "TS2322: 'true' is not assignable to 'false'.", extra: "TS2322: 'true' is not assignable to 'false'.", broadcast: "" },
};
/** Null if the guard passes, otherwise what it reports. */
export const report = (g: Guard, b: Bug): string | null => (g === "unit" ? (unitTestPasses(b) ? null : "Expected 1 event, got 2.") : TYPES[g][b] || null);
/** Existing callers read e.id and e.cents. Only one mistake stops them from compiling. */
export const callersBreak = (b: Bug) => b === "wide";
export const stoppedBy = (guards: Guard[], b: Bug) => GUARDS.filter((g) => guards.includes(g) && report(g, b) !== null);
export const stopped = (guards: Guard[], b: Bug) => callersBreak(b) || stoppedBy(guards, b).length > 0;

/* ---------------- state ---------------- */

export interface State { guards: Guard[]; bug: Bug | null; tried: Bug[]; predict: string | null; revealed: boolean; usedEscape: boolean }
export type Action = { type: "guard"; guard: Guard } | { type: "bug"; bug: Bug } | { type: "predict"; value: string } | { type: "reset" };

export const PREDICT_ANSWER = "none";
export const init = (): State => ({ guards: ["unit"], bug: null, tried: [], predict: null, revealed: false, usedEscape: false });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "guard": {
      const guards = s.guards.includes(a.guard) ? s.guards.filter((g) => g !== a.guard) : [...s.guards, a.guard];
      return { ...s, guards, usedEscape: s.usedEscape || escaped(guards, s.bug) };
    }
    case "bug": return { ...s, bug: a.bug, tried: s.tried.includes(a.bug) ? s.tried : [...s.tried, a.bug], revealed: s.revealed || a.bug === "any", usedEscape: s.usedEscape || escaped(s.guards, a.bug) };
  }
}
const escaped = (g: Guard[], b: Bug | null) => b !== null && g.includes("assign") && !stopped(g, b);
export const all = (s: State) => s.tried.length === BUGS.length;
export const caught = (s: State) => s.tried.filter((b) => stopped(s.guards, b));

export const CHALLENGES = [
  { id: "escape", text: "Get a wrong type past a type test." },
  { id: "all", text: "Stop all four mistakes." },
  { id: "two", text: "Stop all four with only two checks." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  const full = all(s) && caught(s).length === BUGS.length;
  return id === "escape" ? s.usedEscape : id === "all" ? full : full && s.guards.length === 2;
}
