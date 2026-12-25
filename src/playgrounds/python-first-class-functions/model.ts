// First-class functions playground: one day in a webhook service.
//
// Purpose. After this, the reader can answer: "Which parts of this file run when it is loaded,
// and which run on each call?"
// def runs once and makes an object, with its default values inside. A table stores that object
// when it is written without parentheses. The body runs later, once for each event.
//
// Outcomes and error texts were compared with a run in CPython 3.13.
// Plain state + a pure step function, so it can be tested without a browser.

export interface Code {
  /** where the defaults of mark_paid are made */
  defaults: "def" | "body";
  /** what stands in the table for payment.succeeded */
  entry: "name" | "call";
  /** is there a line for refunds */
  refund: boolean;
}

export const START = "08:00";
export interface Event { time: string; type: "payment.succeeded" | "refund.succeeded"; who: string }
export const EVENTS: Event[] = [
  { time: "09:15", type: "payment.succeeded", who: "ana" },
  { time: "14:30", type: "payment.succeeded", who: "ben" },
  { time: "16:05", type: "refund.succeeded", who: "ana" },
];

export interface Moment {
  time: string;
  title: string;
  /** what ran, one line each */
  ran: string[];
  result: string;
  ok: boolean;
  /** set for a booked payment */
  booked?: string;
  mailed?: string[];
}

export function source(c: Code): string[] {
  const def = c.defaults === "def"
    ? ["def mark_paid(event, at=now(), mail_to=[]):"]
    : ["def mark_paid(event, at=None, mail_to=None):", "    if at is None: at = now()", "    if mail_to is None: mail_to = []"];
  return [
    ...def,
    "    mail_to.append(event.customer)",
    "    ledger.book(event, at)",
    "    send_receipt(mail_to)",
    "",
    "HANDLERS = {",
    `    "payment.succeeded": mark_paid${c.entry === "call" ? "()" : ""},`,
    ...(c.refund ? ['    "refund.succeeded": book_refund,'] : []),
    "}",
  ];
}

/** The whole day, as a list of moments. It ends early if the service does not start. */
export function day(c: Code): Moment[] {
  const early = c.defaults === "def";
  const shared: string[] = [];
  const out: Moment[] = [];
  const ran = [`def mark_paid makes a function${early ? `, with at = ${START} and mail_to = [ ]` : ", with None for both defaults"}`];
  if (c.entry === "call") {
    ran.push("mark_paid() is called, to get a value for the table");
    return [{ time: START, title: "The file is loaded", ran, ok: false, result: "TypeError: mark_paid() missing 1 required positional argument: 'event'. The service does not start." }];
  }
  ran.push(`HANDLERS stores ${c.refund ? "two functions" : "the function"}. Nothing is called.`);
  out.push({ time: START, title: "The file is loaded", ran, ok: true, result: `Asks the provider for ${c.refund ? "payment and refund" : "payment"} events.` });
  for (const e of EVENTS) {
    const title = `${e.type}, ${e.who}`;
    if (e.type === "refund.succeeded") {
      out.push(c.refund
        ? { time: e.time, title, ran: ["The lookup finds book_refund", "book_refund(event) runs"], ok: true, result: `Refund booked at ${e.time}.` }
        : { time: e.time, title, ran: ["Nothing. The table has no line for it"], ok: false, result: "The provider was never asked for refund events, so this refund is not booked." });
      continue;
    }
    const mailTo = early ? shared : [];
    mailTo.push(e.who);
    const at = early ? START : e.time;
    const mailed = [...mailTo];
    const bad = at !== e.time;
    out.push({
      time: e.time, title, ok: !bad && mailed.length === 1, booked: at, mailed,
      ran: ["The lookup finds mark_paid", early ? "mark_paid(event) runs with the defaults made at 08:00" : `mark_paid(event) runs, reads the clock and makes a new list`],
      result: `Booked at ${at}. Receipt sent to ${mailed.join(" and ")}.`,
    });
  }
  return out;
}

export interface Tally { started: boolean; wrongTimes: number; payments: number; strangers: number; refunds: number }
export function tally(ms: Moment[]): Tally {
  const pays = ms.filter((m) => m.booked);
  return {
    started: !ms[0] || ms[0].ok,
    payments: pays.length,
    wrongTimes: pays.filter((m) => m.booked !== m.time).length,
    strangers: pays.reduce((n, m) => n + m.mailed!.length - 1, 0),
    refunds: ms.filter((m) => m.title.startsWith("refund") && m.ok).length,
  };
}

export type Guess = "call" | "start" | "error";
export interface State {
  code: Code;
  /** how many moments of the day have passed */
  at: number;
  guess: Guess | null;
  revealed: boolean;
  /** finished days, for the summary */
  early: Tally | null;
  late: Tally | null;
  crashed: boolean;
}
export type Action = { type: "next" } | { type: "all" } | { type: "code"; code: Partial<Code> } | { type: "guess"; guess: Guess } | { type: "reset" };

export function init(): State {
  return { code: { defaults: "def", entry: "name", refund: false }, at: 0, guess: null, revealed: false, early: null, late: null, crashed: false };
}

export const shown = (st: State) => day(st.code).slice(0, st.at);
export const over = (st: State) => st.at >= day(st.code).length;

function forward(st: State, at: number): State {
  const ms = day(st.code);
  at = Math.min(at, ms.length);
  const seen = ms.slice(0, at);
  const next = { ...st, at };
  if (st.code.defaults === "def" && seen.some((m) => m.time === "14:30")) next.revealed = true;
  if (!tally(seen).started) next.crashed = true;
  else if (at === ms.length) next[st.code.defaults === "def" ? "early" : "late"] = tally(ms);
  return next;
}

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "guess": return st.guess || st.revealed ? st : { ...st, guess: a.guess };
    case "code": return { ...st, code: { ...st.code, ...a.code }, at: 0 };
    case "next": return forward(st, st.at + 1);
    case "all": return forward(st, Infinity);
  }
}

export interface Challenge { id: string; text: string; met: (st: State) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: "time", text: "Get both payments booked at the time they came in.", met: (st) => !!st.late && st.late.wrongTimes === 0 },
  { id: "refund", text: "Get the refund booked without a change to handle().", met: (st) => !!(st.early?.refunds || st.late?.refunds) },
  { id: "crash", text: "Stop the service from starting with two characters.", met: (st) => st.crashed },
];
