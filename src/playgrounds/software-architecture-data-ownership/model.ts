// Purpose: after this, the reader can answer: "Four services need data that Accounts keeps. For
// each one, should it use the table, ask Accounts, or keep a copy, and how late may the copy be?"
// Core insight: when several services use one table, its columns are frozen, because everyone must
// change at once. Give the table one writer. Each other service then either asks (fresh, and stuck
// when the owner is down) or keeps a copy (always there, and late by a known amount).
//
// Accounts owns `customers`. The reader wires Billing (which also edits addresses), Shipping,
// Support and Analytics, then puts the wiring through four events: the address column is split, two
// edits race, a customer moves house, and Accounts goes down. Every event is always checked against
// the current wiring, and direct table access honestly wins two of them.
//
// Plain state + pure functions, so it can be tested without a browser.

export type Svc = "billing" | "shipping" | "support" | "analytics";
export type Way = "sql" | "ask" | "copy1m" | "copy1h";
export type EventId = "split" | "race" | "move" | "outage";
export const SVCS: Svc[] = ["billing", "shipping", "support", "analytics"];
export const EVENTS: EventId[] = ["split", "race", "move", "outage"];

/**
 * reads: a day. readsAfter: seconds between a customer's address change and this service acting on
 * it, so also how late its data may be. mustSurvive: it has to work while Accounts is down.
 */
export const SERVICES: Record<Svc, { name: string; need: string; ways: Way[]; reads: number; readsAfter: number | null; mustSurvive: boolean }> = {
  billing: { name: "Billing", need: "Corrects an address when an invoice comes back.", ways: ["sql", "ask"], reads: 400, readsAfter: null, mustSurvive: false },
  shipping: { name: "Shipping", need: "Prints a label 5 minutes after the order. The packing line must never stop.", ways: ["sql", "ask", "copy1m", "copy1h"], reads: 30_000, readsAfter: 300, mustSurvive: true },
  support: { name: "Support", need: "An agent reads the address back 10 seconds after the customer changed it.", ways: ["sql", "ask", "copy1m", "copy1h"], reads: 2_000, readsAfter: 10, mustSurvive: false },
  analytics: { name: "Analytics", need: "Reads all 2 million customers every night for a report by region.", ways: ["sql", "ask", "copy1m", "copy1h"], reads: 2_000_000, readsAfter: 86_400, mustSurvive: false },
};
export const WAY_LABEL: Record<Way, string> = { sql: "SQL on the table", ask: "Ask Accounts", copy1m: "Copy, 1 min late", copy1h: "Copy, 1 h late" };
export const LATE: Record<Way, number> = { sql: 0, ask: 0, copy1m: 60, copy1h: 3600 };
/** Calls a day from one service that Accounts was built to take. */
export const CALL_LIMIT = 100_000;

export type Wiring = Record<Svc, Way>;
export const START: Wiring = { billing: "sql", shipping: "sql", support: "sql", analytics: "sql" };

export interface Outcome { ok: boolean; text: string }

/** What one event does to one service under this wiring. */
export function outcome(w: Wiring, e: EventId, s: Svc): Outcome {
  const way = w[s], svc = SERVICES[s];
  switch (e) {
    case "split":
      return way === "sql"
        ? { ok: false, text: "its SQL names a column that is gone; it must release together with Accounts" }
        : { ok: true, text: way === "ask" ? "the API still answers with one address; nothing to do" : "the event still carries one address; nothing to do" };
    case "race":
      if (s !== "billing") return { ok: true, text: "not involved" };
      return way === "sql"
        ? { ok: false, text: "the profile page read the row first and saved it last; the corrected address is erased" }
        : { ok: true, text: "both edits reach Accounts, which changes only the fields each one names" };
    case "move": {
      if (svc.readsAfter === null) return { ok: true, text: "not involved" };
      if (LATE[way] > svc.readsAfter) return { ok: false, text: s === "shipping" ? "the copy is up to an hour old; the parcel goes to the old address" : "the copy has not caught up; the agent reads back the old address" };
      return { ok: true, text: LATE[way] ? "the copy has caught up by the time it matters" : "sees the new address" };
    }
    case "outage":
      if (way !== "ask") return { ok: true, text: way === "sql" ? "the database is still up; keeps working" : "reads its own copy; keeps working" };
      return svc.mustSurvive
        ? { ok: false, text: "cannot get an address; the packing line stops" }
        : { ok: true, text: "waits until Accounts is back, which it can afford" };
  }
}

export const callsPerDay = (w: Wiring, s: Svc) => (w[s] === "ask" ? SERVICES[s].reads : 0);
export const tooManyCalls = (w: Wiring, s: Svc) => callsPerDay(w, s) > CALL_LIMIT;

export interface Score { releasesAtOnce: number; failures: { event: EventId; svc: Svc }[]; overloaded: Svc[]; problems: number }
export function score(w: Wiring): Score {
  const failures = EVENTS.flatMap((event) => SVCS.filter((svc) => !outcome(w, event, svc).ok).map((svc) => ({ event, svc })));
  const overloaded = SVCS.filter((s) => tooManyCalls(w, s));
  return {
    releasesAtOnce: 1 + SVCS.filter((s) => w[s] === "sql").length,
    failures, overloaded, problems: failures.length + overloaded.length,
  };
}

/* ---------------- state ---------------- */

export interface State {
  wiring: Wiring;
  event: EventId | null;
  /** events tried at least once */
  seen: EventId[];
  changes: number;
  everSolved: boolean;
  packingStopped: boolean;
  wrongParcel: boolean;
  predict: string | null;
  revealed: boolean;
}
export type Action =
  | { type: "wire"; svc: Svc; way: Way }
  | { type: "event"; event: EventId }
  | { type: "predict"; value: string }
  | { type: "reset" };

export const init = (): State => ({
  wiring: { ...START }, event: null, seen: [], changes: 0, everSolved: false,
  packingStopped: false, wrongParcel: false, predict: null, revealed: false,
});
export const PREDICT_ANSWER = "5";

/** Remember what the current wiring and event showed. */
function note(s: State): State {
  const bad = (svc: Svc) => s.event !== null && !outcome(s.wiring, s.event, svc).ok;
  return {
    ...s,
    everSolved: s.everSolved || score(s.wiring).problems === 0,
    packingStopped: s.packingStopped || (s.event === "outage" && bad("shipping")),
    wrongParcel: s.wrongParcel || (s.event === "move" && bad("shipping")),
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "wire":
      if (s.wiring[a.svc] === a.way || !SERVICES[a.svc].ways.includes(a.way)) return s;
      return note({ ...s, wiring: { ...s.wiring, [a.svc]: a.way }, changes: s.changes + 1 });
    case "event":
      return note({
        ...s, event: a.event, seen: s.seen.includes(a.event) ? s.seen : [...s.seen, a.event],
        revealed: s.revealed || (a.event === "split" && score(s.wiring).releasesAtOnce === 5),
      });
  }
}

export const CHALLENGES = [
  { id: "stop", text: "Stop the packing line: let Shipping ask, then take Accounts down." },
  { id: "parcel", text: "Send a parcel to the old address with a copy that is too late." },
  { id: "solve", text: "Find a wiring where nothing goes wrong in any of the four events." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  return id === "stop" ? s.packingStopped : id === "parcel" ? s.wrongParcel : s.everSolved;
}
