// Operator playground: whom does Python ask for a + b, and what do they say?
//
// Purpose. After this, the reader can answer: "Both classes know how to add. Why do I get a
// TypeError, and which method do I change?"
// Returning NotImplemented passes the question to the other operand. Raising ends it. A subclass
// on the right that overrides __radd__ is asked first.
//
// The order of the calls, the results and the error texts were compared with these classes in
// CPython 3.13, for all 16 settings and all six lines.
// Plain state + a pure step function, so it can be tested without a browser.

export interface Settings {
  /** what Money.__add__ does with a type it does not know */
  refuse: "raise" | "decline";
  /** Vat has __radd__ */
  vat: boolean;
  /** Money has __radd__, which accepts 0 */
  money: boolean;
  /** Estimate, a subclass of Money, has its own __radd__ */
  estimate: boolean;
}

export type LineId = "vat" | "zero" | "shipping" | "estimate" | "text" | "rates";
export const LINES: { id: LineId; code: string; note: string }[] = [
  { id: "vat", code: "net + Vat(19)", note: "a rate from the tax package" },
  { id: "zero", code: "0 + net", note: "the first step of sum()" },
  { id: "shipping", code: "net + Money(5)", note: "two amounts" },
  { id: "estimate", code: "net + Estimate(5)", note: "Estimate is a subclass of Money" },
  { id: "text", code: 'net + "5"', note: "a real mistake" },
  { id: "rates", code: "Vat(19) + Vat(7)", note: "the same type twice" },
];
export const lineOf = (id: LineId) => LINES.find((l) => l.id === id)!;

export type Answer = "result" | "declines" | "raises" | "missing";
export interface Ask {
  /** which operand was asked */
  side: "left" | "right";
  call: string;
  answer: Answer;
  says: string;
}
export interface Run {
  key: string;
  line: LineId;
  asks: Ask[];
  /** the value, or the error that stopped it */
  outcome: string;
  ok: boolean;
  /** set when the right operand could have answered and was not asked */
  ignored: boolean;
}

export const keyOf = (line: LineId, s: Settings) => `${line}|${s.refuse}|${s.vat}|${s.money}|${s.estimate}`;

export function run(line: LineId, s: Settings): Run {
  const asks: Ask[] = [];
  const ask = (side: Ask["side"], call: string, answer: Answer, says: string) => asks.push({ side, call, answer, says });
  const end = (outcome: string, ok: boolean, ignored = false): Run => ({ key: keyOf(line, s), line, asks, outcome, ok, ignored });
  const unsupported = (l: string, r: string) => end(`TypeError: unsupported operand type(s) for +: '${l}' and '${r}'`, false);
  /** Money.__add__ with a type it does not know. Returns true if it raised. */
  const stranger = (type: string): boolean => {
    if (s.refuse === "raise") ask("left", `Money.__add__(${type})`, "raises", "TypeError. The conversation is over.");
    else ask("left", `Money.__add__(${type})`, "declines", "NotImplemented. Ask the other side.");
    return s.refuse === "raise";
  };
  switch (line) {
    case "vat":
      if (stranger("Vat")) return end("TypeError: cannot add Vat to Money", false, s.vat);
      if (!s.vat) { ask("right", "Vat.__radd__", "missing", "There is no such method."); return unsupported("Money", "Vat"); }
      ask("right", "Vat.__radd__(Money)", "result", "Money 119.00");
      return end("Money 119.00", true);
    case "zero":
      ask("left", "int.__add__(Money)", "declines", "NotImplemented. Ask the other side.");
      if (!s.money) { ask("right", "Money.__radd__", "missing", "There is no such method."); return unsupported("int", "Money"); }
      ask("right", "Money.__radd__(int)", "result", "Money 100.00");
      return end("Money 100.00", true);
    case "shipping":
      ask("left", "Money.__add__(Money)", "result", "Money 105.00");
      return end("Money 105.00", true);
    case "estimate":
      if (s.estimate) { ask("right", "Estimate.__radd__(Money)", "result", "Estimate 105.00"); return end("Estimate 105.00", true); }
      ask("left", "Money.__add__(Estimate)", "result", "Money 105.00");
      return end("Money 105.00", true);
    case "text":
      if (stranger("str")) return end("TypeError: cannot add str to Money", false);
      ask("right", "str.__radd__", "missing", "There is no such method.");
      return unsupported("Money", "str");
    case "rates":
      ask("left", "Vat.__add__", "missing", "There is no such method. The right side has the same type, so it is not asked.");
      return unsupported("Vat", "Vat");
  }
}

export type Guess = "money" | "error" | "none";
export interface State {
  settings: Settings;
  line: LineId;
  guess: Guess | null;
  revealed: boolean;
  last: Run | null;
  runs: Run[];
}
export type Action =
  | { type: "set"; settings: Partial<Settings> }
  | { type: "line"; line: LineId }
  | { type: "run" }
  | { type: "guess"; guess: Guess }
  | { type: "reset" };

export const init = (): State => ({
  settings: { refuse: "raise", vat: true, money: false, estimate: false },
  line: "vat", guess: null, revealed: false, last: null, runs: [],
});

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "guess": return st.guess || st.revealed ? st : { ...st, guess: a.guess };
    case "set": return { ...st, settings: { ...st.settings, ...a.settings }, last: null };
    case "line": return { ...st, line: a.line, last: null };
    case "run": {
      const last = run(st.line, st.settings);
      const runs = st.runs.some((r) => r.key === last.key) ? st.runs : [...st.runs, last];
      return { ...st, last, runs, revealed: st.revealed || (st.line === "vat" && st.settings.refuse === "raise") };
    }
  }
}

export interface Challenge { id: string; text: string; met: (st: State) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: "vat", text: "Get 119.00 from net + Vat(19).", met: (st) => st.runs.some((r) => r.line === "vat" && r.ok) },
  { id: "sum", text: "Make the first step of sum() work.", met: (st) => st.runs.some((r) => r.line === "zero" && r.ok) },
  { id: "first", text: "Get the right operand asked first.", met: (st) => st.runs.some((r) => r.asks[0].side === "right") },
];

export interface Summary { runs: number; questions: number; ignored: number }
export function summary(st: State): Summary | null {
  const raised = st.runs.some((r) => r.line === "vat" && r.ignored);
  const answered = st.runs.some((r) => r.line === "vat" && r.ok);
  if (!raised || !answered) return null;
  return { runs: st.runs.length, questions: st.runs.reduce((n, r) => n + r.asks.length, 0), ignored: st.runs.filter((r) => r.ignored).length };
}
