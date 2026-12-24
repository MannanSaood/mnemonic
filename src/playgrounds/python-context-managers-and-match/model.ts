// Context-managers playground: a payout job that holds a lease, left in four ways.
//
// Purpose. After this, the reader can answer: "The block ended early. Did the cleanup run, and
// did anyone hear about the error?"
// with runs __exit__ on every way out. What __exit__ returns matters only when an exception is on
// its way: a true value ends it there, and the job looks finished.
//
// The accident is realistic: `return self.store.delete(self.key)` returns the number of keys that
// were deleted, 1, which is true. Outcomes were compared with CPython 3.13 and 3.14.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Way = "end" | "return" | "break" | "raise";
export const WAYS: Way[] = ["end", "return", "break", "raise"];
/** manual: release() is the last line of the job. none: __exit__ returns nothing. count: it returns 1. */
export type Cleanup = "manual" | "none" | "count";
export const CLEANUPS: Cleanup[] = ["manual", "none", "count"];

export interface Config { way: Way; cleanup: Cleanup; at: number }
export const MERCHANTS = 8;
export const AT = { min: 1, max: MERCHANTS, start: 3 };

/** One thing that happened, in order. */
export interface Event { kind: "enter" | "pay" | "leave" | "exit" | "after" | "caller" | "skipped"; text: string; bad?: boolean }

export interface Outcome {
  paid: number;
  /** the lease is still held after the job is gone */
  held: boolean;
  /** the line after the block ran and logged "payouts done" */
  done: boolean;
  /** the caller got the exception */
  heard: boolean;
  /** an exception was raised and nobody got it */
  hidden: boolean;
  events: Event[];
}

export function outcome(c: Config): Outcome {
  const paid = c.way === "end" ? MERCHANTS : c.at - 1;
  const raised = c.way === "raise";
  const manual = c.cleanup === "manual";
  const suppressed = raised && c.cleanup === "count";
  const reachesAfter = c.way === "end" || c.way === "break" || suppressed;
  const held = manual && !reachesAfter;
  const heard = raised && !suppressed;

  const ev: Event[] = [{ kind: "enter", text: manual ? 'lease.acquire() takes "payouts"' : '__enter__ takes the lease "payouts"' }];
  ev.push({ kind: "pay", text: paid === 0 ? "no merchant paid" : paid === 1 ? "merchant 1 paid" : `merchants 1 to ${paid} paid` });
  if (c.way === "end") ev.push({ kind: "leave", text: "the loop ends by itself" });
  if (c.way === "return") ev.push({ kind: "leave", text: `merchant ${c.at}: return` });
  if (c.way === "break") ev.push({ kind: "leave", text: `merchant ${c.at}: break` });
  if (raised) ev.push({ kind: "leave", text: `merchant ${c.at}: raises ConnectionError` });

  if (manual) {
    if (reachesAfter) ev.push({ kind: "exit", text: "lease.release() frees the lease" });
    else ev.push({ kind: "skipped", text: "lease.release() is never reached", bad: true });
  } else {
    const args = raised ? "ConnectionError, err, tb" : "None, None, None";
    const ret = c.cleanup === "none" ? "returns None" : "returns 1";
    const effect = !raised ? "nothing to decide, the value is ignored" : suppressed ? "1 is true, so the exception ends here" : "None is false, so the exception goes on";
    ev.push({ kind: "exit", text: `__exit__(${args}) frees the lease and ${ret}: ${effect}`, bad: suppressed });
  }

  if (reachesAfter) ev.push({ kind: "after", text: 'the next line logs "payouts done"', bad: suppressed });
  ev.push(heard
    ? { kind: "caller", text: "the caller gets ConnectionError" }
    : { kind: "caller", text: "the caller gets a normal return", bad: suppressed });
  return { paid, held, done: reachesAfter, heard, hidden: suppressed, events: ev };
}

/* ---------------- the source, with the line that ends the block ---------------- */

export function source(c: Config): { lease: string[]; job: string[] } {
  const line = { end: null, return: "if day_is_closed(): return", break: "if limit_reached(): break", raise: null }[c.way];
  const loop = (pad: string) => [
    `${pad}for merchant in merchants:`,
    ...(line ? [`${pad}    ${line}`] : []),
    `${pad}    pay(merchant)${c.way === "raise" ? `  # raises at merchant ${c.at}` : ""}`,
  ];
  if (c.cleanup === "manual") {
    return { lease: [], job: ["lease.acquire()", ...loop(""), "lease.release()", 'log.info("payouts done")'] };
  }
  return {
    lease: ["def __exit__(self, exc_type, exc, tb):", c.cleanup === "none" ? "    self.store.delete(self.key)" : "    return self.store.delete(self.key)  # 1"],
    job: ['with Lease(store, "payouts"):', ...loop("    "), 'log.info("payouts done")'],
  };
}

/* ---------------- state ---------------- */

export interface Run { key: string; config: Config; outcome: Outcome }
const keyOf = (c: Config) => `${c.cleanup}|${c.way}`;

export interface Challenge { id: string; text: string; met: (runs: Run[]) => boolean }
const early: Way[] = ["return", "break", "raise"];
export const CHALLENGES: Challenge[] = [
  { id: "leak", text: "Leave the lease held after the job is gone, without an exception.", met: (rs) => rs.some((r) => r.outcome.held && r.config.way !== "raise") },
  { id: "hide", text: "Make the job log \"payouts done\" after an exception.", met: (rs) => rs.some((r) => r.outcome.hidden) },
  { id: "safe", text: "Find the cleanup that frees the lease on all three early ways out and lets the caller hear the error. Run all three.", met: (rs) => early.every((w) => rs.some((r) => r.config.cleanup === "none" && r.config.way === w)) },
];

export type Guess = "error" | "done" | "typeerror";
export interface State { config: Config; guess: Guess | null; last: Run | null; runs: Run[] }
export type Action =
  | { type: "way"; way: Way }
  | { type: "cleanup"; cleanup: Cleanup }
  | { type: "at"; at: number }
  | { type: "run" }
  | { type: "guess"; guess: Guess }
  | { type: "reset" };

export function init(): State {
  return { config: { way: "return", cleanup: "manual", at: AT.start }, guess: null, last: null, runs: [] };
}

/** The question is about an exception and an __exit__ that returns 1. */
export const revealed = (st: State) => st.runs.some((r) => r.key === "count|raise");

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "way": return { ...st, last: null, config: { ...st.config, way: a.way } };
    case "cleanup": return { ...st, last: null, config: { ...st.config, cleanup: a.cleanup } };
    case "at": return { ...st, last: null, config: { ...st.config, at: Math.max(AT.min, Math.min(AT.max, Math.round(a.at))) } };
    case "guess": return st.guess || revealed(st) ? st : { ...st, guess: a.guess };
    case "run": {
      const r: Run = { key: keyOf(st.config), config: { ...st.config }, outcome: outcome(st.config) };
      return { ...st, last: r, runs: [...st.runs.filter((x) => x.key !== r.key), r] };
    }
  }
}
