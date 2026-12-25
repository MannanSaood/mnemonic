// Two macros and the code they turn into.
//
// Purpose. After this, the reader can answer: "What does the compiler get when I write this macro
// call, and how many times does my code turn up in it?" A macro pastes tokens, once for each place
// where its body names them. That is what you want when one line must become an enum variant, a
// list entry and two match arms. It is a bug when the argument charges a card.
//
// Job "list": adding a decline code by hand takes four edits. The compiler asks for one of them
// (E0004 for the missing arm in code()). Job "argument": the same check written as a function, as
// a macro that names $amount twice, and as a macro that binds it first.

export type Job = "list" | "argument";
export type Place = "enum" | "all" | "code" | "parse";
export type Way = "hand" | "macro";
export type Body = "fn" | "paste" | "let";
export type Guess = "once" | "twice" | "error";
export const ANSWER: Guess = "twice";
export const PLACES: Place[] = ["enum", "all", "code", "parse"];
export const LIMIT = 400;
export const ORDERS = [300, 500];

export const HAND_LINE: Record<Place, string> = {
  enum: "CardExpired,",
  all: "Decline::CardExpired,",
  code: 'Decline::CardExpired => "card_expired",',
  parse: '"card_expired" => Some(Decline::CardExpired),',
};
export const MACRO_LINE = 'CardExpired => "card_expired";';

export type Build = { ok: true; known: boolean; tiles: number } | { ok: false; code: "E0004" | "E0599"; text: string };

/** What rustc says about the places that have been filled in, and what the program then does. */
export function build(done: Place[]): Build {
  const has = (p: Place) => done.includes(p);
  if (!has("enum") && done.length > 0) return { ok: false, code: "E0599", text: "no variant named `CardExpired` found for enum `Decline`" };
  if (has("enum") && !has("code")) return { ok: false, code: "E0004", text: "non-exhaustive patterns: `Decline::CardExpired` not covered" };
  return { ok: true, known: has("parse"), tiles: has("all") ? 3 : 2 };
}

/** How many times the body names the argument, so how many times it is pasted. */
export const copies = (b: Body) => (b === "paste" ? 2 : 1);
/** How often charge(order) runs. The second copy sits inside the if. */
export const charges = (b: Body, order: number) => (b === "paste" && order > LIMIT ? 2 : 1);

export const BODY: Record<Body, { def: string[]; out: string[] }> = {
  fn: {
    def: ["fn warn_if_large(amount: u64) {", "    if amount > 400 { alert(amount); }", "}"],
    out: ["warn_if_large(charge(order))"],
  },
  paste: {
    def: ["macro_rules! warn_if_large {", "    ($amount:expr) => {", "        if $amount > 400 { alert($amount); }", "    };", "}"],
    out: ["if charge(order) > 400 { alert(charge(order)); }"],
  },
  let: {
    def: ["macro_rules! warn_if_large {", "    ($amount:expr) => {{", "        let amount = $amount;", "        if amount > 400 { alert(amount); }", "    }};", "}"],
    out: ["{", "    let amount = charge(order);", "    if amount > 400 { alert(amount); }", "}"],
  },
};

export interface Shot { id: number; way: Way; edits: number; build: Build }
export interface Run { id: string; body: Body; order: number; charges: number }
export interface State {
  job: Job; way: Way; hand: Place[]; macro: boolean; shot: Shot | null; shots: Shot[];
  body: Body; order: number; run: Run | null; runs: Run[]; guess: Guess | null; revealed: boolean; done: string[];
}
export type Action =
  | { type: "job"; job: Job } | { type: "way"; way: Way } | { type: "add"; place: Place } | { type: "line" } | { type: "webhook" }
  | { type: "body"; body: Body } | { type: "order"; order: number } | { type: "run" } | { type: "guess"; guess: Guess } | { type: "reset" };

export const CHALLENGES = [
  { id: "forgot", text: "Get a build that compiles and still does not know card_expired." },
  { id: "one", text: "Make the webhook known with a single line." },
  { id: "double", text: "Charge a card twice with one line of code." },
  { id: "safe", text: "Keep the macro and charge once, for the same order." },
];

export const init = (): State => ({ job: "list", way: "hand", hand: [], macro: false, shot: null, shots: [], body: "paste", order: 500, run: null, runs: [], guess: null, revealed: false, done: [] });

const add = (done: string[], ids: (string | false)[]) => [...new Set([...done, ...ids.filter((x): x is string => !!x)])];

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "job": return { ...s, job: a.job };
    case "way": return { ...s, way: a.way, shot: null };
    case "add": return { ...s, hand: s.hand.includes(a.place) ? s.hand.filter((p) => p !== a.place) : [...s.hand, a.place], shot: null };
    case "line": return { ...s, macro: !s.macro, shot: null };
    case "webhook": {
      const places = s.way === "hand" ? s.hand : s.macro ? PLACES : [];
      const b = build(places);
      const shot: Shot = { id: s.shots.length + 1, way: s.way, edits: s.way === "hand" ? s.hand.length : s.macro ? 1 : 0, build: b };
      return { ...s, shot, shots: [...s.shots, shot], done: add(s.done, [s.way === "hand" && s.hand.length > 0 && b.ok && !b.known && "forgot", s.way === "macro" && b.ok && b.known && "one"]) };
    }
    case "body": return { ...s, body: a.body, run: null };
    case "order": return { ...s, order: a.order, run: null };
    case "run": {
      const n = charges(s.body, s.order);
      const run: Run = { id: `${s.body} ${s.order}`, body: s.body, order: s.order, charges: n };
      return { ...s, run, runs: [...s.runs.filter((r) => r.id !== run.id), run], revealed: s.revealed || n === 2, done: add(s.done, [n === 2 && "double", s.body === "let" && s.order > LIMIT && "safe"]) };
    }
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "reset": return init();
  }
}
