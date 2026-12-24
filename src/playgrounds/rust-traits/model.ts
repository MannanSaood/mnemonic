// Trait bounds and dispatch playground: wire event types to sinks and count what gets compiled.
//
// Purpose. After this, the reader can answer: "How many copies of this function will the compiler
// make, and what do I pay if I ask for fewer?" A generic function is compiled once per
// combination of concrete types used with it. A dyn parameter takes one compiled function and
// adds a vtable lookup per method call. The bound says what the body may use, so a missing bound
// fails in the function and a missing impl fails at the call.
//
// The reader clicks call sites in an events x sinks grid and picks one of three signatures. The
// counts follow rustc's rule for generics (one instance per set of type arguments). Sizes are in
// source lines of the sample in the lesson: 4 to encode, 8 to send. The optimiser may inline or
// merge copies later; the model counts what it is asked to compile.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type EventId = "OrderPaid" | "RefundIssued" | "LoginFailed" | "LegacyRow";
export type SinkId = "File" | "Http" | "Queue" | "S3";
export const EVENTS: EventId[] = ["OrderPaid", "RefundIssued", "LoginFailed", "LegacyRow"];
export const SINKS: SinkId[] = ["File", "Http", "Queue", "S3"];
export type Design = "generic" | "mixed" | "dyn";
export const DESIGNS: Design[] = ["generic", "mixed", "dyn"];
export type Guess = "one" | "sum" | "product";
export const ANSWER: Guess = "product";

export const ENCODE_LINES = 4;
export const SEND_LINES = 8;
export const BATCH = 1000;

export type Pair = `${EventId}|${SinkId}`;
export interface State {
  calls: Pair[];
  design: Design;
  bound: boolean;
  legacyImpl: boolean;
  guess: Guess | null;
  revealed: boolean;
  done: string[];
}

export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "toggleCall"; event: EventId; sink: SinkId }
  | { type: "wireAll" }
  | { type: "design"; design: Design }
  | { type: "toggleBound" }
  | { type: "toggleImpl" }
  | { type: "reset" };

export interface CompileError { code: "E0599" | "E0277"; where: "function" | "call"; text: string }
export interface Fn { name: string; lines: number }
export interface Build { error: CompileError | null; fns: Fn[]; lines: number; lookups: number }

export const pair = (e: EventId, s: SinkId): Pair => `${e}|${s}`;
const eventOf = (p: Pair) => p.split("|")[0] as EventId;
const sinkOf = (p: Pair) => p.split("|")[1] as SinkId;
const uniq = <T,>(xs: T[]) => [...new Set(xs)];

/** Vtable lookups to export one batch that succeeds first time: one encode per event, one write, one flush. */
export function lookups(d: Design, events = BATCH): number {
  return d === "generic" ? 0 : d === "mixed" ? 2 : events + 2;
}

/** What the compiler produces for these call sites under one signature. */
export function build(calls: Pair[], design: Design, bound = true, legacyImpl = false): Build {
  const fail = (error: CompileError): Build => ({ error, fns: [], lines: 0, lookups: 0 });
  // The body is checked against its bounds before anyone calls it.
  if (design !== "dyn" && !bound) {
    return fail({ code: "E0599", where: "function", text: "error[E0599]: no method named `encode` found for reference `&E`. The function never said that E can encode." });
  }
  if (!legacyImpl && calls.some((c) => eventOf(c) === "LegacyRow")) {
    return fail({ code: "E0277", where: "call", text: "error[E0277]: the trait bound `LegacyRow: Event` is not satisfied. The function is fine. The type passed to it is missing the impl." });
  }
  let fns: Fn[] = [];
  if (calls.length > 0) {
    if (design === "generic") fns = calls.map((c) => ({ name: `export::<${eventOf(c)}, ${sinkOf(c)}>`, lines: ENCODE_LINES + SEND_LINES }));
    if (design === "mixed") fns = [...uniq(calls.map(eventOf)).map((e) => ({ name: `export::<${e}>`, lines: ENCODE_LINES })), { name: "send", lines: SEND_LINES }];
    if (design === "dyn") fns = [{ name: "export", lines: ENCODE_LINES + SEND_LINES }];
  }
  return { error: null, fns, lines: fns.reduce((n, f) => n + f.lines, 0), lookups: calls.length ? lookups(design) : 0 };
}

export const current = (s: State) => build(s.calls, s.design, s.bound, s.legacyImpl);

export const CHALLENGES = [
  { id: "twelve", text: "Make the compiler produce 12 or more copies of export." },
  { id: "few", text: "Keep 12 or more calls, with at most 5 compiled functions and no lookup per event." },
  { id: "e0599", text: "Break the function without touching a call." },
  { id: "legacy", text: "Get LegacyRow rejected, then exported." },
];

export function init(): State {
  return { calls: [], design: "generic", bound: true, legacyImpl: false, guess: null, revealed: false, done: [] };
}

function settle(prev: State, s: State): State {
  const b = current(s);
  const got = new Set(s.done);
  let revealed = s.revealed;
  if (b.error?.code === "E0599") got.add("e0599");
  if (!b.error && s.design === "generic" && b.fns.length >= 12) { got.add("twelve"); revealed = true; }
  if (!b.error && s.calls.length >= 12 && b.fns.length <= 5 && b.lookups < BATCH) got.add("few");
  if (current(prev).error?.code === "E0277" && !b.error && s.calls.some((c) => eventOf(c) === "LegacyRow")) got.add("legacy");
  return { ...s, revealed, done: [...got] };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess":
      return s.revealed ? s : { ...s, guess: a.guess };
    case "toggleCall": {
      const p = pair(a.event, a.sink);
      return settle(s, { ...s, calls: s.calls.includes(p) ? s.calls.filter((c) => c !== p) : [...s.calls, p] });
    }
    case "wireAll":
      return settle(s, { ...s, calls: uniq([...s.calls, ...EVENTS.filter((e) => e !== "LegacyRow").flatMap((e) => SINKS.map((k) => pair(e, k)))]) });
    case "design":
      return settle(s, { ...s, design: a.design });
    case "toggleBound":
      return settle(s, { ...s, bound: !s.bound });
    case "toggleImpl":
      return settle(s, { ...s, legacyImpl: !s.legacyImpl });
    case "reset":
      return init();
  }
}
