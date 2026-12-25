// Purpose. After this, the reader can answer: "What belongs in a comment?" A comment that repeats
// what the code does turns false when the code changes, and nobody is told. A comment that says why
// stays true, and it stops an edit that looks harmless. An example that runs tells you by itself.
//
// The model: a function that adds up the tax on an invoice. A reviewer (the reader) decides on the
// same four edits twice: once in a file whose comment repeats the code, once in a file with the
// reason and a runnable example. The function is really executed after each edit. Whether a
// statement in the comment is still true is worked out from the code as it stands.
//
// Amounts are whole cents.

export type Style = "what" | "why";
export const STYLES: Style[] = ["what", "why"];

/** The code as it stands. */
export interface Code { loop: boolean; rate: number; freeUnder: number; perLine: boolean }
export const START: Code = { loop: true, rate: 20, freeUnder: 0, perLine: true };

const round = (n: number) => Math.floor((n + 50) / 100);
export function invoiceTax(c: Code, lines: number[]): number {
  const taxed = lines.filter((l) => l >= c.freeUnder);
  return c.perLine
    ? taxed.reduce((sum, l) => sum + round(l * c.rate), 0)
    : round(taxed.reduce((sum, l) => sum + l, 0) * c.rate);
}

export type EditId = "sum" | "rate" | "free" | "total";
export interface Edit {
  id: EditId; from: string; text: string; patch: Partial<Code>;
  /** true when the change is asked for or harmless, false when it breaks the tax office's rule */
  good: boolean;
}
export const EDITS: Edit[] = [
  { id: "sum", from: "A colleague", text: "Replace the loop with sum(). Same result.", patch: { loop: false }, good: true },
  { id: "rate", from: "Finance", text: "From 1 March the tax rate is 21%.", patch: { rate: 21 }, good: true },
  { id: "total", from: "A colleague", text: "Simplify: add up the lines first and round once, on the total.", patch: { perLine: false }, good: false },
  { id: "free", from: "Finance", text: "Lines under 1.00 carry no tax.", patch: { freeUnder: 100 }, good: true },
];

/* ---------------- the two files ---------------- */

/** The statements in the comment that repeats the code. */
export const CLAIMS: { text: string; holds: (c: Code) => boolean }[] = [
  { text: "Loops over all lines,", holds: (c) => c.loop },
  { text: "takes 20% of", holds: (c) => c.rate === 20 },
  { text: "every line,", holds: (c) => c.freeUnder === 0 },
  { text: "rounds each one,", holds: (c) => c.perLine },
  { text: "and returns the sum.", holds: () => true },
];
export const WHY = "Round each line on its own: the tax office adds up the lines printed on the invoice.";
/** The runnable example in the second file: two lines of 1.03. */
export const EXAMPLE = [103, 103];

export const INVOICES: number[][] = [[103, 103], [1000, 250], [333, 333, 333], [80, 1999], [1012, 1012, 1012, 1012], [5000]];

export interface File {
  code: Code;
  /** what the example expects; a wanted change updates it when the example goes red */
  expect: number;
  verdicts: ("merge" | "reject")[];
}
export type State = { style: Style; files: Record<Style, File> };
const file = (): File => ({ code: START, expect: invoiceTax(START, EXAMPLE), verdicts: [] });
export const init = (): State => ({ style: "what", files: { what: file(), why: file() } });

export const current = (f: File): Edit | null => EDITS[f.verdicts.length] ?? null;
/** What the example would report if this edit were merged. */
export function exampleRun(f: File, e: Edit) {
  const got = invoiceTax({ ...f.code, ...e.patch }, EXAMPLE);
  return { got, want: f.expect, ok: got === f.expect };
}

export type Action = { type: "decide"; verdict: "merge" | "reject" } | { type: "style"; style: Style } | { type: "reset" };
export function step(s: State, a: Action): State {
  if (a.type === "reset") return init();
  if (a.type === "style") return { ...s, style: a.style };
  const f = s.files[s.style], e = current(f);
  if (!e) return s;
  const code = a.verdict === "merge" ? { ...f.code, ...e.patch } : f.code;
  return { ...s, files: { ...s.files, [s.style]: { code, expect: invoiceTax(code, EXAMPLE), verdicts: [...f.verdicts, a.verdict] } } };
}

/** The code the business wants after the edits decided so far. */
const wantedCode = (n: number): Code => EDITS.slice(0, n).reduce<Code>((c, e) => (e.good ? { ...c, ...e.patch } : c), START);

export interface Report { falseClaims: number; wrongInvoices: number; refused: number; done: boolean; redRuns: number }
export function report(style: Style, f: File): Report {
  const want = wantedCode(f.verdicts.length);
  let walk = file(), redRuns = 0;
  f.verdicts.forEach((v, i) => {
    const e = EDITS[i];
    if (!exampleRun(walk, e).ok) redRuns++;
    const code = v === "merge" ? { ...walk.code, ...e.patch } : walk.code;
    walk = { code, expect: invoiceTax(code, EXAMPLE), verdicts: [] };
  });
  return {
    falseClaims: style === "what" ? CLAIMS.filter((c) => !c.holds(f.code)).length : f.code.perLine ? 0 : 1,
    wrongInvoices: INVOICES.filter((i) => invoiceTax(f.code, i) !== invoiceTax(want, i)).length,
    refused: f.verdicts.filter((v, i) => v === "reject" && EDITS[i].good).length,
    done: f.verdicts.length === EDITS.length,
    redRuns: style === "why" ? redRuns : 0,
  };
}
