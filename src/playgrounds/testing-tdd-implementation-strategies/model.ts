// Purpose. After this, the reader can answer: "My new test is red. Do I return a fixed answer, write
// one rule, or write everything at once, and what do I do when the bar stays red after that?"
//
// The model: a card fee with four rules (2.9%, rounded to the nearest cent, at least $0.30, at most
// $40.00) and one example for each rule. The reader goes from red to green with a step of any size:
//   - fake: return the expected answer as a constant. No rule is written
//   - rule: write the rules the current examples ask for, usually one
//   - all: write every rule that is left, and all the examples
// The code is really executed against the examples. When the reader is new to the rule, two of the
// four lines have a slip in them, and the bar goes red unexpectedly. The suspects are the lines
// written since the last green bar. The reader clicks the line that looks wrong, or goes back.
// At the end the code gets five payments that no example mentioned.
//
// Declared, not measured: which lines have a slip. It changes with every new attempt.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Rule = "rate" | "round" | "min" | "cap";
export const RULES: Rule[] = ["rate", "round", "min", "cap"];
export const EXAMPLES: { cents: number; want: number; rule: Rule; name: string }[] = [
  { cents: 10_000, want: 290, rule: "rate", name: "2.9% of the payment" },
  { cents: 1_550, want: 45, rule: "round", name: "rounded to the nearest cent" },
  { cents: 200, want: 30, rule: "min", name: "never less than $0.30" },
  { cents: 200_000, want: 4_000, rule: "cap", name: "never more than $40.00" },
];
/** Payments from real customers that no example mentions. */
export const PAYMENTS = [4_000, 700, 99_900, 500_000, 2_735];
export const money = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;

export type Known = "well" | "new";
const SLIPS: Rule[][] = [["round", "cap"], ["rate", "min"], ["min", "cap"]];

export interface Code { rules: Rule[]; slips: Rule[]; fakes: number[] }

/** The code as it stands. The first constant is the plain return, later ones are special cases. */
export function fee(code: Code, cents: number): number {
  const fake = code.fakes.find((i) => EXAMPLES[i].cents === cents);
  if (fake !== undefined) return EXAMPLES[fake].want;
  const has = (r: Rule) => code.rules.includes(r), slip = (r: Rule) => code.slips.includes(r);
  if (!has("rate")) return code.fakes.length ? EXAMPLES[code.fakes[0]].want : 0;
  const mills = cents * (slip("rate") ? 19 : 29);
  let f = Math.floor((mills + (has("round") ? (slip("round") ? 5 : 500) : 0)) / 1000);
  if (has("min")) f = Math.max(f, slip("min") ? 3 : 30);
  if (has("cap")) f = Math.min(f, slip("cap") ? 400 : 4_000);
  return f;
}
export const rightFee = (cents: number) => fee({ rules: RULES, slips: [], fakes: [] }, cents);

// ---------------------------------------------------------------- state

export type Phase = "red" | "green" | "surprise" | "done";
export type Bar = "red" | "green" | "surprise";
export type Predict = "red" | "green";
export const PREDICT_ANSWER: Predict = "green";
export interface Finished { known: Known; runs: number; steps: number[]; surprises: number; most: number; looks: number; fakesLeft: number; wrong: number }
export interface State {
  known: Known; attempt: number; code: Code; tests: number; phase: Phase; bars: Bar[];
  /** Lines written since the last green bar and not looked at yet. */
  suspects: Rule[];
  /** Where to go back to: the code and the number of examples before the last step. */
  back: { rules: Rule[]; fakes: number[]; tests: number } | null;
  steps: number[]; most: number; looks: number; note: string; history: Finished[]; predict: Predict | null;
}
export type Action =
  | { type: "fake" } | { type: "rule" } | { type: "all" } | { type: "next" } | { type: "look"; rule: Rule } | { type: "back" }
  | { type: "ship" } | { type: "again"; known: Known } | { type: "predict"; value: Predict } | { type: "reset" };

const fresh = (known: Known, attempt: number, history: Finished[], predict: Predict | null): State => ({
  known, attempt, code: { rules: [], slips: known === "new" ? SLIPS[attempt % SLIPS.length] : [], fakes: [] }, tests: 1, phase: "red", bars: ["red"],
  suspects: [], back: null, steps: [], most: 0, looks: 0, note: "The first example is red, as it should be. How big a step do you want to take?", history, predict,
});
export const init = (): State => fresh("new", 0, [], null);

export const failing = (st: State) => EXAMPLES.slice(0, st.tests).filter((e) => fee(st.code, e.cents) !== e.want);
/** The rules that the examples written so far ask for and the code does not have. */
export const missing = (st: State) => EXAMPLES.slice(0, st.tests).map((e) => e.rule).filter((r) => !st.code.rules.includes(r));
export const left = (st: State) => RULES.filter((r) => !st.code.rules.includes(r));
export const surprises = (st: State) => st.bars.filter((b) => b === "surprise").length;
const lines = (n: number) => `${n} line${n === 1 ? "" : "s"}`;

function write(st: State, rules: Rule[], tests: number): State {
  const next: State = {
    ...st, tests, code: { ...st.code, rules: RULES.filter((r) => st.code.rules.includes(r) || rules.includes(r)), fakes: [] },
    back: { rules: st.code.rules, fakes: st.code.fakes, tests: st.tests }, steps: [...st.steps, rules.length],
  };
  if (failing(next).length === 0) return {
    ...next, phase: "green", bars: [...st.bars, "green"], suspects: [], back: null,
    note: rules.length > 1 ? `Green, with ${lines(rules.length)} in one go. When you know the rule, a big step costs you nothing.` : "Green, with a real rule in place of a gap.",
  };
  return {
    ...next, phase: "surprise", bars: [...st.bars, "surprise"], suspects: rules, most: Math.max(st.most, rules.length),
    note: rules.length > 1
      ? `You expected green and got red. The fault is in one or more of the ${rules.length} lines you just wrote. Read them and click the one you suspect, or go back and take a smaller step.`
      : "You expected green and got red. You wrote one line, so there is one place to look.",
  };
}

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return st.bars.length > 1 || st.history.length ? st : { ...st, predict: a.value };
    case "again": return st.phase === "done" || a.known !== st.known || st.bars.length > 1 ? fresh(a.known, st.attempt + (a.known === "new" && st.known === "new" && st.phase === "done" ? 1 : 0), st.history, st.predict) : st;
    case "fake": {
      if (st.phase !== "red") return st;
      const n = st.tests;
      return {
        ...st, code: { ...st.code, fakes: [...st.code.fakes, n - 1] }, phase: "green", bars: [...st.bars, "green"], suspects: [], back: null,
        note: st.code.fakes.length ? "Green again, with one more special case. The examples pass, and no other payment does." : "Green, with a constant. You know the test works, and you have a safe place to come back to. Now put the real rule in its place, or add an example that the constant cannot satisfy.",
      };
    }
    case "rule": return (st.phase === "red" || (st.phase === "green" && st.code.fakes.length > 0)) && missing(st).length ? write(st, missing(st), st.tests) : st;
    case "all": return st.phase === "red" && left(st).length ? write(st, left(st), EXAMPLES.length) : st;
    case "next": {
      if (st.phase !== "green" || st.tests >= EXAMPLES.length) return st;
      const next = { ...st, tests: st.tests + 1 };
      return failing(next).length
        ? { ...next, phase: "red", bars: [...st.bars, "red"], note: `The new example is red, as it should be. ${st.code.fakes.length ? "The constant cannot satisfy both examples." : "The code does not have this rule yet."}` }
        : { ...next, bars: [...st.bars, "green"], note: "Green at once." };
    }
    case "look": {
      if (st.phase !== "surprise" || !st.suspects.includes(a.rule)) return st;
      const looked = { ...st, looks: st.looks + 1, suspects: st.suspects.filter((r) => r !== a.rule) };
      if (!st.code.slips.includes(a.rule)) return { ...looked, note: `That line is right. ${lines(looked.suspects.length)} left to suspect.` };
      const fixed: State = { ...looked, code: { ...st.code, slips: st.code.slips.filter((r) => r !== a.rule) } };
      return failing(fixed).length
        ? { ...fixed, bars: [...st.bars, "surprise"], note: `You found one slip and fixed it. The bar is still red, so there is another one in ${lines(fixed.suspects.length)}.` }
        : { ...fixed, phase: "green", bars: [...st.bars, "green"], suspects: [], back: null, note: "Found and fixed. Green." };
    }
    case "back": {
      if (st.phase !== "surprise" || !st.back) return st;
      const { rules, fakes, tests } = st.back;
      const prev: State = { ...st, code: { ...st.code, rules, fakes }, tests, suspects: [], back: null };
      const ok = failing(prev).length === 0;
      return { ...prev, phase: ok ? "green" : "red", bars: [...st.bars, ok ? "green" : "red"], note: ok ? "Back on green, with the constant in place." : "Back where you were, with one red example. Take a smaller step this time." };
    }
    case "ship": {
      if (st.phase !== "green" || st.tests < EXAMPLES.length) return st;
      const wrong = PAYMENTS.filter((p) => fee(st.code, p) !== rightFee(p)).length;
      const f: Finished = { known: st.known, runs: st.bars.length, steps: st.steps, surprises: surprises(st), most: st.most, looks: st.looks, fakesLeft: st.code.fakes.length, wrong };
      return { ...st, phase: "done", history: [...st.history, f], note: wrong ? `Four green examples, and ${wrong} of 5 real payments get the wrong fee. A constant passes the example it was copied from and nothing else.` : "Four green examples, and all five real payments get the right fee." };
    }
  }
}

export const styleOf = (f: Finished) => {
  if (f.fakesLeft) return "Constants left in";
  const big = Math.max(...f.steps);
  return big === 4 ? "All four at once" : big === 1 ? "One rule at a time" : `Up to ${big} rules at once`;
};
export function challenges(st: State) {
  const h = st.history;
  return [
    { text: "New to the rule: reach the end with never more than one line to suspect.", done: h.some((f) => f.known === "new" && f.most <= 1 && f.wrong === 0) },
    { text: "Know the rule well: reach the end in two runs of the tests.", done: h.some((f) => f.known === "well" && f.runs === 2 && f.wrong === 0) },
    { text: "Ship four green examples and a wrong fee.", done: h.some((f) => f.wrong > 0) },
  ];
}
export function takeaway(h: Finished[]): string | null {
  const f = h.at(-1);
  if (!f) return null;
  if (f.wrong) return `All four examples were green, and ${f.wrong} of 5 payments got the wrong fee. Fake it to reach green, then replace the constant.`;
  const small = h.find((x) => x.known === "new" && x.most <= 1 && !x.wrong), big = h.find((x) => x.known === "new" && x.most > 1);
  if (small && big) return `New to the rule, your big step left ${big.most} lines to suspect after a red bar. Your small steps never left more than ${small.most === 1 ? "one" : "none"}. An unexpected red bar tells you to take a smaller step.`;
  if (f.known === "well") return `You knew the rule, so ${f.runs} runs were enough and nothing surprised you. The size of the step is yours to choose. Choose it by how sure you are.`;
  if (f.most > 1) return `Your biggest red step had ${f.most} suspect lines, and you looked at ${f.looks}. Try again with smaller steps and compare.`;
  return `${f.surprises} unexpected red bar${f.surprises === 1 ? "" : "s"}, and each time only one line to suspect. Now try to write everything at once and compare.`;
}

// ---------------------------------------------------------------- the code, per language

export type Lang = "go" | "python" | "typescript" | "rust";
export interface CodeLine { text: string; rule?: Rule }
export function codeLines(c: Code, lang: Lang): CodeLine[] {
  const s = (r: Rule, right: string, slip: string) => (c.slips.includes(r) ? slip : right);
  const has = (r: Rule) => c.rules.includes(r);
  const L = {
    go: { head: "func Fee(cents int) int {", end: "}", semi: "", iff: (a: number, b: number) => [`    if cents == ${a} {`, `        return ${b}`, "    }"] },
    python: { head: "def fee(cents: int) -> int:", end: "", semi: "", iff: (a: number, b: number) => [`    if cents == ${a}:`, `        return ${b}`] },
    typescript: { head: "function fee(cents: number): number {", end: "}", semi: ";", iff: (a: number, b: number) => [`    if (cents === ${a}) return ${b};`] },
    rust: { head: "fn fee(cents: i64) -> i64 {", end: "}", semi: ";", iff: (a: number, b: number) => [`    if cents == ${a} { return ${b}; }`] },
  }[lang];
  const out: CodeLine[] = [{ text: L.head }];
  if (!has("rate")) {
    for (const i of c.fakes.slice(1)) out.push(...L.iff(EXAMPLES[i].cents, EXAMPLES[i].want).map((text) => ({ text })));
    const v = c.fakes.length ? EXAMPLES[c.fakes[0]].want : 0;
    out.push({ text: lang === "rust" ? `    ${v}` : `    return ${v}${L.semi}` });
  } else {
    for (const i of c.fakes) out.push(...L.iff(EXAMPLES[i].cents, EXAMPLES[i].want).map((text) => ({ text })));
    const decl = { go: "mills := ", python: "mills = ", typescript: "const mills = ", rust: "let mills = " }[lang];
    const feeDecl = { go: "fee := ", python: "fee = ", typescript: "let fee = ", rust: "let mut fee = " }[lang];
    const sum = has("round") ? `(mills + ${s("round", "500", "5")})` : "mills";
    const div = { go: `${sum} / 1000`, python: `${sum} // 1000`, typescript: `Math.floor(${sum} / 1000)`, rust: `${sum} / 1000` }[lang];
    const cut = (fn: "max" | "min", n: string) => ({ go: `fee = ${fn}(fee, ${n})`, python: `fee = ${fn}(fee, ${n})`, typescript: `fee = Math.${fn}(fee, ${n})`, rust: `fee = fee.${fn}(${n})` }[lang]);
    out.push({ text: `    ${decl}cents * ${s("rate", "29", "19")}${L.semi}`, rule: "rate" });
    out.push({ text: `    ${feeDecl}${div}${L.semi}`, rule: has("round") ? "round" : undefined });
    if (has("min")) out.push({ text: `    ${cut("max", s("min", "30", "3"))}${L.semi}`, rule: "min" });
    if (has("cap")) out.push({ text: `    ${cut("min", s("cap", "4000", "400"))}${L.semi}`, rule: "cap" });
    out.push({ text: lang === "rust" ? "    fee" : `    return fee${L.semi}` });
  }
  if (L.end) out.push({ text: L.end });
  return out;
}
