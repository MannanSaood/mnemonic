// Safe wrapper playground: a table of four fee rates that belongs to a C library, and one line of
// unsafe that reads from it. The reader designs the wrapper around that line and then lets four
// callers loose on it. All of them are other modules; what comes after the table in memory belongs
// to somebody else.
//
// Purpose. After this, the reader can answer: "Can anybody misuse this without writing unsafe
// themselves?" The line needs `card < count` to be true. Either the function checks it, and then
// `count` must be private too, or the function is unsafe and its callers have to promise it.
//
// The error codes come from rustc 1.90. What an overrun reads is one possible result. The behaviour
// is undefined, so anything else may happen as well.

export type Sig = "safe" | "unsafe";
export type Check = "none" | "count";
export type Fields = "pub" | "private";
export type Caller = "plain" | "careless" | "meddler" | "alias";
export type Guess = "no" | "yes" | "unsafe";
export const ANSWER: Guess = "yes";

export const RATES = [140, 250, 290, 180];
/** What follows in memory: here, digits of a card number that belong to another part of the program. */
export const NEXT = [4929, 1177, 8302, 6641];
export const CELLS = [...RATES, ...NEXT];
export const CALLERS: Caller[] = ["plain", "careless", "meddler", "alias"];

export interface Design { sig: Sig; check: Check; fields: Fields }
export type Kind = "right" | "none" | "refused" | "overrun";
export interface Result { caller: Caller; kind: Kind; value: number | null; cell: number | null; text: string }

/** What `rate(card)` does at run time if the wrapper believes that there are `count` rates. */
function read(d: Design, card: number, count: number): Omit<Result, "caller" | "text"> {
  if (d.check === "count" && card >= count) return { kind: "none", value: null, cell: null };
  return { kind: card < RATES.length ? "right" : "overrun", value: CELLS[card], cell: card };
}

export function attack(d: Design, caller: Caller): Result {
  const refused = (text: string): Result => ({ caller, kind: "refused", value: null, cell: null, text });
  const done = (r: Omit<Result, "caller" | "text">, text: string): Result => ({ caller, ...r, text });
  const say = (r: Omit<Result, "caller" | "text">) =>
    r.kind === "none" ? "gets None, and has to decide what to do." : r.kind === "overrun" ? `charges ${(r.value! / 100).toFixed(2)} %. That number was never a rate.` : `gets ${r.value}, the right rate.`;
  switch (caller) {
    case "plain": {
      // With an unsafe fn this caller writes `unsafe` and promises that 2 is below the count. It is.
      const r = read(d, 2, RATES.length);
      return done(r, d.sig === "unsafe" ? `has to write unsafe and promise that 2 is below the count. It is, and the call ${say(r)}` : say(r));
    }
    case "careless": {
      if (d.sig === "unsafe") return refused("error[E0133]: call to unsafe function `Rates::rate` is unsafe and requires unsafe function or block");
      const r = read(d, 6, RATES.length);
      return done(r, say(r));
    }
    case "meddler": {
      if (d.fields === "private") return refused("error[E0616]: field `count` of struct `Rates` is private");
      // With an unsafe fn, somebody else keeps the promise in good faith: 6 is below the count of 9.
      const r = read(d, 6, 9);
      return done(r, d.sig === "unsafe" ? `sets count to 9. Then a careful caller checks 6 < count, writes unsafe, and ${say(r)}` : say(r));
    }
    case "alias": return refused("error[E0499]: cannot borrow `rates` as mutable more than once at a time");
  }
}
export const attacks = (d: Design): Result[] => CALLERS.map((c) => attack(d, c));
export const overruns = (d: Design): number => attacks(d).filter((r) => r.kind === "overrun").length;
/** Sound: no caller can cause an overrun unless their own unsafe block breaks its promise. */
export const sound = (d: Design): boolean => overruns(d) === 0;

export interface Row { id: string; design: Design; overruns: number }
export interface State extends Design { ran: boolean; rows: Row[]; runs: number; guess: Guess | null; revealed: boolean; done: string[] }
export type Action =
  | { type: "guess"; guess: Guess } | { type: "sig"; sig: Sig } | { type: "check"; check: Check } | { type: "fields"; fields: Fields }
  | { type: "run" } | { type: "reset" };

export const CHALLENGES = [
  { id: "overrun", text: "Let a caller without a single unsafe read past the end of the table." },
  { id: "checked", text: "Do it once more, although the function checks the number." },
  { id: "sound", text: "Close every way in, and keep the function safe to call." },
  { id: "passed", text: "Find a design that has no check and is still sound." },
];

export const init = (): State => ({ sig: "safe", check: "count", fields: "pub", ran: false, rows: [], runs: 0, guess: null, revealed: false, done: [] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "sig": return { ...s, sig: a.sig, ran: false };
    case "check": return { ...s, check: a.check, ran: false };
    case "fields": return { ...s, fields: a.fields, ran: false };
    case "run": {
      const design: Design = { sig: s.sig, check: s.check, fields: s.fields };
      const n = overruns(design);
      const id = `${s.sig} ${s.check} ${s.fields}`;
      const won = [
        n > 0 && s.sig === "safe" && "overrun",
        n > 0 && s.sig === "safe" && s.check === "count" && "checked",
        n === 0 && s.sig === "safe" && "sound",
        n === 0 && s.check === "none" && "passed",
      ].filter((x): x is string => !!x);
      return {
        ...s, ran: true, runs: s.runs + 1, rows: [...s.rows.filter((r) => r.id !== id), { id, design, overruns: n }],
        revealed: s.revealed || (s.sig === "safe" && s.check === "count" && s.fields === "pub"), done: [...new Set([...s.done, ...won])],
      };
    }
    case "reset": return init();
  }
}
