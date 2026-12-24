// Purpose: after this, the reader can answer "how can I find a bug by reading only the names,
// and why does a false name hide one?"
// Insight: a name is a claim. When it states what the value is and its unit, a wrong line
// contradicts itself on the page. A vague name gives nothing to check, and a false name makes
// the wrong line look right (or a right line look wrong).
//
// Each line uses one value where a certain kind is needed. A names-only reader compares the
// kind the name claims with the kind the line needs. Running the line uses the real value.

export type VarId = "timeout" | "fee" | "amount" | "token" | "age";
export type Kind = "seconds" | "milliseconds" | "percent" | "basis points" | "cents" | "dollars" | "true if expired" | "true if usable";
export type Style = "vague" | "false" | "honest";
export type Verdict = "silent" | "agrees" | "contradicts";

export interface Line {
  id: VarId;
  /** Code around the name. */
  pre: string; post: string;
  /** What the value really is, what the line needs, and where the reader can look it up. */
  is: Kind; needs: Kind; fact: string;
  names: Record<Style, string>;
  claims: Record<Style, Kind | null>;
  /** What happens when the line runs with the real value, computed below. */
  run: () => string;
}

const TIMEOUT = 30;          // seconds, from the config file
const FEE = 250;             // basis points, 2.5%
const AMOUNT = 1_200;        // cents, 12.00
const LIMIT_DOLLARS = 500;
const TOKEN_EXPIRED = true;
const AGE = 120;             // seconds
const MAX_AGE_SECONDS = 300;
export const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export const LINES: Line[] = [
  {
    id: "timeout", pre: "provider.charge(card, { timeoutMs: ", post: " })", is: "seconds", needs: "milliseconds",
    fact: "The config file says: wait 30 seconds for the provider.",
    names: { vague: "timeout", false: "timeoutMillis", honest: "timeoutSeconds" },
    claims: { vague: null, false: "milliseconds", honest: "seconds" },
    run: () => `Every charge gives up after ${TIMEOUT} ms. The provider needs about 400 ms to answer.`,
  },
  {
    id: "fee", pre: "const feeCents = saleCents * ", post: " / 100", is: "basis points", needs: "percent",
    fact: "The merchant table stores 250 for a fee of 2.5%, so the unit is hundredths of a percent.",
    names: { vague: "fee", false: "feePercent", honest: "feeBasisPoints" },
    claims: { vague: null, false: "percent", honest: "basis points" },
    run: () => `On a ${dollars(20_000)} sale the merchant pays ${dollars((20_000 * FEE) / 100)} instead of ${dollars((20_000 * FEE) / 10_000)}.`,
  },
  {
    id: "amount", pre: "if (", post: ` > REVIEW_LIMIT_DOLLARS) holdForReview()`, is: "cents", needs: "dollars",
    fact: "Amounts are stored in cents. This sale is 1200, which is 12 dollars.",
    names: { vague: "amount", false: "amountDollars", honest: "amountCents" },
    claims: { vague: null, false: "dollars", honest: "cents" },
    run: () => `${AMOUNT > LIMIT_DOLLARS ? `A ${dollars(AMOUNT)} sale is held for review` : "The sale passes"}, although the limit is $${LIMIT_DOLLARS}.`,
  },
  {
    id: "token", pre: "if (", post: ") capturePayment()", is: "true if expired", needs: "true if usable",
    fact: "The helper returns true when the token is past its expiry time.",
    names: { vague: "tokenCheck", false: "tokenIsValid", honest: "tokenIsExpired" },
    claims: { vague: null, false: "true if usable", honest: "true if expired" },
    run: () => `Payments are captured ${TOKEN_EXPIRED ? "only with expired tokens" : "never"}, and good tokens are skipped.`,
  },
  {
    id: "age", pre: "if (", post: " > MAX_AGE_SECONDS) rejectEvent()", is: "seconds", needs: "seconds",
    fact: "The event age is computed in seconds.",
    names: { vague: "age", false: "ageMillis", honest: "ageSeconds" },
    claims: { vague: null, false: "milliseconds", honest: "seconds" },
    run: () => `An event ${AGE} s old is ${AGE > MAX_AGE_SECONDS ? "rejected" : "accepted"}, as intended.`,
  },
];
export const isWrong = (l: Line) => l.is !== l.needs;
export const WRONG = LINES.filter(isWrong).length;

export interface Score { hits: number; falseAlarms: number; missed: number }
export interface State {
  names: Record<VarId, Style>;
  flags: VarId[];
  /** Score of the reader's own flags, taken before any name was improved. Null until submitted. */
  first: Score | null;
  picked: VarId | null;
  ran: boolean;
}
export type Action =
  | { type: "flag"; id: VarId }
  | { type: "submit" }
  | { type: "pick"; id: VarId }
  | { type: "rename"; id: VarId; style: Style }
  | { type: "all"; style: Style }
  | { type: "run" }
  | { type: "reset" };

const everywhere = (style: Style) => Object.fromEntries(LINES.map((l) => [l.id, style])) as Record<VarId, Style>;
export const init = (): State => ({ names: everywhere("vague"), flags: [], first: null, picked: null, ran: false });

export function scoreFlags(flags: VarId[]): Score {
  const hits = LINES.filter((l) => isWrong(l) && flags.includes(l.id)).length;
  return { hits, falseAlarms: flags.length - hits, missed: WRONG - hits };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "flag": return s.first ? s : { ...s, flags: s.flags.includes(a.id) ? s.flags.filter((x) => x !== a.id) : [...s.flags, a.id] };
    case "submit": return s.first ? s : { ...s, first: scoreFlags(s.flags) };
    // Names can be changed only after the reader has committed to their flags.
    case "pick": return s.first ? { ...s, picked: a.id } : s;
    case "rename": return s.first ? { ...s, names: { ...s.names, [a.id]: a.style } } : s;
    case "all": return s.first ? { ...s, names: everywhere(a.style) } : s;
    case "run": return s.first ? { ...s, ran: true } : s;
    case "reset": return init();
  }
}

/** What a reader can conclude from the names on this line, without looking anything up. */
export function verdict(l: Line, style: Style): Verdict {
  const claim = l.claims[style];
  return claim === null ? "silent" : claim === l.needs ? "agrees" : "contradicts";
}

export interface Reading { found: number; reassured: number; falseAlarms: number; silent: number }
export function readNames(names: Record<VarId, Style>): Reading {
  const r: Reading = { found: 0, reassured: 0, falseAlarms: 0, silent: 0 };
  for (const l of LINES) {
    const v = verdict(l, names[l.id]);
    if (v === "silent") r.silent++;
    else if (v === "contradicts") { if (isWrong(l)) r.found++; else r.falseAlarms++; }
    else if (isWrong(l)) r.reassured++;
  }
  return r;
}
