// Purpose. After this, the reader can answer: "A 12-row file fails and I have some ideas why.
// What should I do first?" Shrink the input and say what each idea predicts. One small run can rule
// out several ideas, a run that every idea predicts teaches nothing, and the smallest failing input
// usually shows the cause that nobody had thought of.
//
// The model: a payments importer that is really executed. It skips rows the bank sent twice, and
// builds its key by gluing the reference to the amount, so "INV-48" + 1250 and "INV-481" + 250
// become the same key and one payment is lost. The reader picks which rows to run. Every guess is a
// predicate that says pass or fail for the picked rows, and a run that contradicts it rules it out.
// The four guesses the team starts with are all wrong. The fifth appears when two rows are left.
//
// Plain data + pure functions, so it can be tested without a browser.

export interface Row { ref: string; payee: string; amount: string }
export const ROWS: Row[] = [
  { ref: "INV-31", payee: "Northline Ltd", amount: "80.00" },
  { ref: "INV-32", payee: "Harbour & Co", amount: "1,204.00" },
  { ref: "INV-35", payee: "Oakfield", amount: "2.50" },
  { ref: "INV-36", payee: "Café Lumière", amount: "46.00" },
  { ref: "INV-40", payee: "Brightwell", amount: "-19.90" },
  { ref: "INV-44", payee: "Tidewater", amount: "310.00" },
  { ref: "INV-48", payee: "Kestrel Print", amount: "12.50" },
  { ref: "INV-52", payee: "Marlow Tools", amount: "2,750.00" },
  { ref: "INV-57", payee: "Redgate", amount: "64.20" },
  { ref: "INV-481", payee: "Kestrel Print", amount: "2.50" },
  { ref: "INV-60", payee: "Ashdown", amount: "-8.00" },
  { ref: "INV-63", payee: "Fenwick", amount: "2.50" },
];

/* ---------------- the program under test ---------------- */

const cents = (s: string) => Math.round(Number(s.replaceAll(",", "")) * 100);
export const keyOf = (r: Row, separator: string) => `${r.ref}${separator}${cents(r.amount)}`;

/** Add up the rows, skipping any the bank sent twice. */
export function importTotal(rows: Row[], separator = ""): number {
  const seen = new Set<string>();
  let total = 0;
  for (const r of rows) {
    const key = keyOf(r, separator);
    if (seen.has(key)) continue;
    seen.add(key);
    total += cents(r.amount);
  }
  return total;
}
/** What the bank says the total should be. No row is really sent twice in this file. */
export const bankTotal = (rows: Row[]) => rows.reduce((t, r) => t + cents(r.amount), 0);

/* ---------------- guesses that can be wrong ---------------- */

export type GuessId = "comma" | "accent" | "negative" | "size" | "key";
export interface GuessSpec {
  id: GuessId;
  text: string;
  /** would these rows fail if the guess were true? */
  predictsFail: (rows: Row[]) => boolean;
}
export const GUESSES: GuessSpec[] = [
  { id: "comma", text: "Amounts with a comma are misread", predictsFail: (rs) => rs.some((r) => r.amount.includes(",")) },
  { id: "accent", text: "Accented names break the parser", predictsFail: (rs) => rs.some((r) => /[^\x00-\x7f]/.test(r.payee)) },
  { id: "negative", text: "Refunds are handled wrongly", predictsFail: (rs) => rs.some((r) => r.amount.startsWith("-")) },
  { id: "size", text: "Files over 8 rows are cut off", predictsFail: (rs) => rs.length > 8 },
  { id: "key", text: "Two payments get the same key, so one is skipped", predictsFail: (rs) => new Set(rs.map((r) => keyOf(r, ""))).size < rs.length },
];
const spec = (id: GuessId) => GUESSES.find((g) => g.id === id)!;

/* ---------------- the session ---------------- */

export const SECONDS_PER_ROW = 10;
export const FIX_MINUTES = 15;

export interface Run { kind: "run"; rows: number[]; failed: boolean; short: number; ruledOut: GuessId[]; shrunk: boolean; seconds: number }
export interface Fix { kind: "fix"; guess: GuessId; worked: boolean; seconds: number }
export interface State {
  picked: number[];
  /** the smallest failing input so far */
  smallest: number[];
  ruledOut: GuessId[];
  log: (Run | Fix)[];
  fixed: boolean;
}
const ALL = ROWS.map((_, i) => i);
export const init = (): State => ({ picked: ALL, smallest: ALL, ruledOut: [], log: [], fixed: false });

export const rowsOf = (ids: number[]) => ids.map((i) => ROWS[i]);
/** The fifth guess is something you read off the last two rows, so it needs them. */
export const keyVisible = (s: State) => s.smallest.length === 2;
export const listed = (s: State) => GUESSES.filter((g) => g.id !== "key" || keyVisible(s));
export const alive = (s: State) => listed(s).filter((g) => !s.ruledOut.includes(g.id));
export const seconds = (s: State) => s.log.reduce((t, e) => t + e.seconds, 0);

export type Preset = "all" | "smallest" | "first" | "second";
export function preset(s: State, p: Preset): number[] {
  if (p === "all") return ALL;
  if (p === "smallest") return s.smallest;
  const half = Math.ceil(s.smallest.length / 2);
  return p === "first" ? s.smallest.slice(0, half) : s.smallest.slice(half);
}

export type Action =
  | { type: "toggle"; row: number }
  | { type: "pick"; preset: Preset }
  | { type: "run" }
  | { type: "fix"; guess: GuessId }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  if (a.type === "reset") return init();
  if (s.fixed) return s;
  switch (a.type) {
    case "toggle":
      return { ...s, picked: s.picked.includes(a.row) ? s.picked.filter((i) => i !== a.row) : [...s.picked, a.row].sort((x, y) => x - y) };
    case "pick":
      return { ...s, picked: preset(s, a.preset) };
    case "run": {
      if (!s.picked.length) return s;
      const rows = rowsOf(s.picked);
      const short = bankTotal(rows) - importTotal(rows);
      const failed = short !== 0;
      const ruledOut = alive(s).filter((g) => g.predictsFail(rows) !== failed).map((g) => g.id);
      const shrunk = failed && s.picked.length < s.smallest.length;
      const run: Run = { kind: "run", rows: s.picked, failed, short, ruledOut, shrunk, seconds: rows.length * SECONDS_PER_ROW };
      return { ...s, smallest: shrunk ? s.picked : s.smallest, ruledOut: [...s.ruledOut, ...ruledOut], log: [...s.log, run] };
    }
    case "fix": {
      if (!listed(s).some((g) => g.id === a.guess)) return s;
      // Each wrong fix changes code that already worked, so the full file fails exactly as before.
      const after = importTotal(ROWS, a.guess === "key" ? "|" : "");
      const worked = after === bankTotal(ROWS);
      const fix: Fix = { kind: "fix", guess: a.guess, worked, seconds: FIX_MINUTES * 60 };
      return { ...s, fixed: worked, ruledOut: worked || s.ruledOut.includes(a.guess) ? s.ruledOut : [...s.ruledOut, a.guess], log: [...s.log, fix] };
    }
  }
}

/** What the picked rows could teach: how many live guesses expect a failure and how many a pass. */
export function forecast(s: State): { fail: number; pass: number } {
  const rows = rowsOf(s.picked);
  const fail = alive(s).filter((g) => g.predictsFail(rows)).length;
  return { fail, pass: alive(s).length - fail };
}
export const guessText = (id: GuessId) => spec(id).text;

/** Trying the four starting guesses as fixes, one after another. */
export const HUNCH_MINUTES = (GUESSES.length - 1) * FIX_MINUTES;
