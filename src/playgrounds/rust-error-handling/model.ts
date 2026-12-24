// Result, ? and panic playground: one settlement file, one parser, three fallible steps.
//
// Purpose. After this, the reader can answer: "When one line of input is bad, what happens to
// the lines after it, and who gets to decide?" With unwrap the bad line ends the program and the
// caller never hears about it. With ? the function's type changes to Result, the error goes one
// level up (converted with From), and the caller chooses between stopping and setting it aside.
//
// The reader breaks lines in the file, flips each step between .unwrap() and ?, writes the From
// impl the compiler asks for, and picks what the caller does. Compile errors follow rustc's rules:
// ? on a ParseIntError inside a function returning Result<_, LineError> needs
// From<ParseIntError> for LineError (E0277).
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Defect = "none" | "amount" | "column" | "currency";
export const DEFECTS: Defect[] = ["none", "amount", "column", "currency"];
export type StepId = "columns" | "cents" | "currency";
export const STEPS: StepId[] = ["columns", "cents", "currency"];
export type Handling = "unwrap" | "try";
export type Caller = "match" | "try";
export type Guess = "skip" | "stop" | "zero";
export const ANSWER: Guess = "stop";

export interface Design { steps: Record<StepId, Handling>; fromImpl: boolean; caller: Caller }

export type Status = "imported" | "rejected" | "stopped" | "unread";
export interface Outcome {
  compiles: boolean;
  /** Per line, in file order. Empty when the program does not compile. */
  lines: Status[];
  imported: number;
  rejected: number;
  unread: number;
  end: "compile-error" | "finished" | "returned-err" | "panicked";
  /** 1-based line that ended the run early. */
  at: number | null;
  message: string;
}

export interface State {
  file: Defect[];
  design: Design;
  guess: Guess | null;
  outcome: Outcome | null;
  runs: number;
  done: string[];
}

export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "breakLine"; line: number }
  | { type: "toggleStep"; step: StepId }
  | { type: "toggleFrom" }
  | { type: "caller"; caller: Caller }
  | { type: "run" }
  | { type: "reset" };

const CENTS = [4200, 990, 1250, 7800, 310, 5600];

/** The text of line i (0-based) with its defect applied. */
export function lineText(i: number, d: Defect): string {
  const id = `po_${i + 1}`;
  const cents = CENTS[i];
  if (d === "amount") return `${id},${(cents / 100).toFixed(2)},EUR`;
  if (d === "column") return `${id},${cents}`;
  if (d === "currency") return `${id},${cents},EURO`;
  return `${id},${cents},EUR`;
}

const FAILS_AT: Record<Exclude<Defect, "none">, StepId> = { amount: "cents", column: "columns", currency: "currency" };
const ERR: Record<Exclude<Defect, "none">, string> = {
  amount: "ParseIntError { kind: InvalidDigit }",
  column: 'Missing("currency")',
  currency: 'UnknownCurrency("EURO")',
};
/** What the caller holds after ? has converted the error. */
export const CONVERTED: Record<Exclude<Defect, "none">, string> = {
  amount: "Amount(ParseIntError { kind: InvalidDigit })",
  column: 'Missing("currency")',
  currency: 'Currency(UnknownCurrency("EURO"))',
};

export const returnsResult = (d: Design) => STEPS.some((s) => d.steps[s] === "try");
export const signature = (d: Design) => (returnsResult(d) ? "Result<Payout, LineError>" : "Payout");

export function run(file: Defect[], d: Design): Outcome {
  if (d.steps.cents === "try" && !d.fromImpl) {
    return { compiles: false, lines: [], imported: 0, rejected: 0, unread: 0, end: "compile-error", at: null, message: "error[E0277]: `?` couldn't convert the error to `LineError`. The trait `From<ParseIntError>` is not implemented for `LineError`." };
  }
  const lines: Status[] = file.map(() => "unread");
  let end: Outcome["end"] = "finished";
  let at: number | null = null;
  let message = "";
  for (let i = 0; i < file.length; i++) {
    const bad = file[i];
    if (bad === "none") { lines[i] = "imported"; continue; }
    if (d.steps[FAILS_AT[bad]] === "unwrap") {
      lines[i] = "stopped"; end = "panicked"; at = i + 1;
      message = "called `Result::unwrap()` on an `Err` value: " + ERR[bad];
      break;
    }
    if (d.caller === "try") {
      lines[i] = "stopped"; end = "returned-err"; at = i + 1;
      message = `import returned Err(${CONVERTED[bad]})`;
      break;
    }
    lines[i] = "rejected";
  }
  const count = (s: Status) => lines.filter((x) => x === s).length;
  if (end === "finished") message = count("rejected") ? `import returned Ok with ${count("rejected")} rejected` : "import returned Ok";
  return { compiles: true, lines, imported: count("imported"), rejected: count("rejected"), unread: count("unread"), end, at, message };
}

const all = (h: Handling): Record<StepId, Handling> => ({ columns: h, cents: h, currency: h });
/** The same file under the three designs worth comparing. */
export const DESIGNS: { id: string; label: string; design: Design }[] = [
  { id: "unwrap", label: "unwrap everywhere", design: { steps: all("unwrap"), fromImpl: false, caller: "match" } },
  { id: "stop", label: "? then ? in the caller", design: { steps: all("try"), fromImpl: true, caller: "try" } },
  { id: "keep", label: "? then match in the caller", design: { steps: all("try"), fromImpl: true, caller: "match" } },
];
export const compare = (file: Defect[]) => DESIGNS.map((d) => ({ ...d, outcome: run(file, d.design) }));

export const badLines = (file: Defect[]) => file.filter((d) => d !== "none").length;

export const CHALLENGES = [
  { id: "crash", text: "Crash the import with one bad line." },
  { id: "e0277", text: "Get the compiler to ask you for a From impl." },
  { id: "err", text: "Stop at the bad line without crashing." },
  { id: "keep", text: "Break two or more lines and still import every good one." },
];

export function init(): State {
  return {
    file: ["none", "none", "amount", "none", "none", "none"],
    design: { steps: all("unwrap"), fromImpl: false, caller: "match" },
    guess: null, outcome: null, runs: 0, done: [],
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess":
      return s.runs > 0 ? s : { ...s, guess: a.guess };
    case "breakLine":
      return { ...s, outcome: null, file: s.file.map((d, i) => (i === a.line ? DEFECTS[(DEFECTS.indexOf(d) + 1) % DEFECTS.length] : d)) };
    case "toggleStep":
      return { ...s, outcome: null, design: { ...s.design, steps: { ...s.design.steps, [a.step]: s.design.steps[a.step] === "try" ? "unwrap" : "try" } } };
    case "toggleFrom":
      return { ...s, outcome: null, design: { ...s.design, fromImpl: !s.design.fromImpl } };
    case "caller":
      return { ...s, outcome: null, design: { ...s.design, caller: a.caller } };
    case "run": {
      const o = run(s.file, s.design);
      const got = new Set(s.done);
      if (o.end === "panicked") got.add("crash");
      if (o.end === "compile-error") got.add("e0277");
      if (o.end === "returned-err") got.add("err");
      if (o.end === "finished" && o.rejected >= 2) got.add("keep");
      return { ...s, outcome: o, runs: s.runs + (o.compiles ? 1 : 0), done: [...got] };
    }
    case "reset":
      return init();
  }
}
