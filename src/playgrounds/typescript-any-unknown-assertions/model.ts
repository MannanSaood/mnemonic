// Purpose: after this, the reader can answer: "One value in my program is any. Which other lines
// stopped being checked, and what brings the checks back?"
//
// One insight: any is contagious. It travels through property reads, sums and object literals, so
// a mistake five lines later compiles. unknown refuses the first use. An annotation stops the
// spread from its own line on. An assertion restores every check, on the strength of a promise
// that nobody verified, and a changed message shows the difference.
//
// The compile errors below are plain rules. The tests build the real source for every combination
// and compare errors, types and run-time results with the TypeScript compiler and with Node.

export type Source = "any" | "unknown" | "assert" | "check";
export type Note = "none" | "payout" | "total";
export type LineId = "payout" | "cents" | "total" | "receipt" | "send";
export type Data = "promised" | "renamed";

export interface Setup { source: Source; note: Note; broken: LineId[]; data: Data }

export const LINE_IDS: LineId[] = ["payout", "cents", "total", "receipt", "send"];

export const SOURCE_TEXT: Record<Source, string> = {
  any: "const job = JSON.parse(message);",
  unknown: "const job: unknown = JSON.parse(message);",
  assert: "const job = JSON.parse(message) as PayoutJob;",
  check: "const job = readPayoutJob(JSON.parse(message));",
};

const GOOD: Record<LineId, string> = {
  payout: "job.payout",
  cents: "payout.amountCents",
  total: "cents + feeFor(payout.currency)",
  receipt: "{ to: payout.email, total }",
  send: "send(receipt.to, money(receipt.total));",
};
const BAD: Record<LineId, string> = {
  payout: "job.payuot",
  cents: "payout.amountCent",
  total: "cents + feeFor(payout)",
  receipt: "{ to: payout.mail, total }",
  send: "send(receipt.to, receipt.total);",
};
export const MISTAKE: Record<LineId, string> = {
  payout: "misspelled property",
  cents: "missing letter in a property",
  total: "whole payout passed as the currency",
  receipt: "wrong property name",
  send: "number sent as the text",
};

export function lineText(s: Setup, id: LineId): string {
  const expr = (s.broken.includes(id) ? BAD : GOOD)[id];
  if (id === "send") return expr;
  const note = s.note === id ? (id === "payout" ? ": Payout" : ": number") : "";
  return `const ${id}${note} = ${expr};`;
}

export const HEADER = [
  "type Payout = { id: string; amountCents: number; currency: string; email: string };",
  "type PayoutJob = { payout: Payout };",
];
/** The five lines and the one that brings the job in, as real TypeScript. */
export const program = (s: Setup): string[] => [SOURCE_TEXT[s.source], ...LINE_IDS.map((id) => lineText(s, id))];

/** Which names the compiler treats as any while it checks the later lines. */
function spread(s: Setup) {
  const bad = (id: LineId) => s.broken.includes(id);
  const jobAny = s.source === "any";
  const typedJob = s.source === "assert" || s.source === "check";
  // a line with an error gives its variable an unusable type, which behaves like any from there on
  const payout = s.note !== "payout" && (jobAny || !typedJob || bad("payout"));
  const cents = payout || bad("cents");
  const total = s.note !== "total" && cents;
  return { jobAny, payout, cents, total, to: payout || bad("receipt") };
}

/** The error on each line, or null. */
export function errors(s: Setup): Record<LineId, string | null> {
  const a = spread(s);
  const bad = (id: LineId) => s.broken.includes(id);
  return {
    payout: s.source === "unknown" ? "'job' is of type 'unknown'."
      : bad("payout") && !a.jobAny ? "Property 'payuot' does not exist on type 'PayoutJob'." : null,
    cents: bad("cents") && !a.payout ? "Property 'amountCent' does not exist on type 'Payout'." : null,
    total: bad("total") && !a.payout ? "Argument of type 'Payout' is not assignable to parameter of type 'string'." : null,
    receipt: bad("receipt") && !a.payout ? "Property 'mail' does not exist on type 'Payout'." : null,
    send: bad("send") && !a.total ? "Argument of type 'number' is not assignable to parameter of type 'string'." : null,
  };
}

export const builds = (s: Setup) => LINE_IDS.every((id) => errors(s)[id] === null);

/** What an editor shows on hover for each variable, for the program without mistakes. */
export function types(s: Setup): Record<"job" | Exclude<LineId, "send">, string> {
  const a = spread({ ...s, broken: [] });
  const total = a.total ? "any" : "number";
  return {
    job: s.source === "any" ? "any" : s.source === "unknown" ? "unknown" : "PayoutJob",
    payout: a.payout ? "any" : "Payout",
    cents: a.cents ? "any" : "number",
    total,
    receipt: `{ to: ${a.to ? "any" : "string"}; total: ${total}; }`,
  };
}

/** Lines where a mistake would compile and ship. This is what the source line has silenced. */
export const blind = (s: Setup): LineId[] => LINE_IDS.filter((id) => builds({ ...s, broken: [id] }));

/* ---------------- what happens when the program runs ---------------- */

export const MESSAGES: Record<Data, string> = {
  promised: '{"payout":{"id":"po_7","amountCents":5000,"currency":"EUR","email":"pay@shop.test"}}',
  renamed: '{"payout":{"id":"po_7","amountCents":5000,"currency":"EUR","contactEmail":"pay@shop.test"}}',
};

/** The functions the program calls. They behave like ordinary JavaScript: no types, no checks. */
export function helpers(sent: unknown[][]) {
  const FEES: Record<string, number> = { EUR: 125 };
  return {
    feeFor: (currency: string) => FEES[currency],
    money: (cents: number) => `${(cents / 100).toFixed(2)} EUR`,
    send: (to: unknown, text: unknown) => { sent.push([to, text]); },
    readPayoutJob: (value: unknown) => {
      const email = (value as { payout?: { email?: unknown } }).payout?.email;
      if (typeof email !== "string") throw new Error("payout.email: expected a string");
      return value;
    },
  };
}

export type Outcome =
  | { kind: "blocked"; count: number }
  | { kind: "threw"; line: LineId | "job"; message: string }
  | { kind: "sent"; to: unknown; text: unknown; good: boolean };

export function run(s: Setup): Outcome {
  const errs = errors(s);
  const count = LINE_IDS.filter((id) => errs[id]).length;
  if (count) return { kind: "blocked", count };
  const bad = (id: LineId) => s.broken.includes(id);
  const sent: unknown[][] = [];
  const h = helpers(sent);
  let at: LineId | "job" = "job";
  /* eslint-disable @typescript-eslint/no-explicit-any */
  try {
    let job: any = JSON.parse(MESSAGES[s.data]);
    if (s.source === "check") job = h.readPayoutJob(job);
    at = "payout"; const payout = bad("payout") ? job.payuot : job.payout;
    at = "cents"; const cents = bad("cents") ? payout.amountCent : payout.amountCents;
    at = "total"; const total = cents + (bad("total") ? h.feeFor(payout) : h.feeFor(payout.currency));
    at = "receipt"; const receipt = { to: bad("receipt") ? payout.mail : payout.email, total };
    at = "send"; h.send(receipt.to, bad("send") ? receipt.total : h.money(receipt.total));
  } catch (e) {
    return { kind: "threw", line: at, message: (e as Error).message };
  }
  const [to, text] = sent[0];
  return { kind: "sent", to, text, good: to === "pay@shop.test" && text === "51.25 EUR" };
}

/* ---------------- playground state ---------------- */

export type Predict = "yes" | "no" | "run";
export const PREDICT_ANSWER: Predict = "no";
export type ChallengeId = "leak" | "fence" | "lie" | "door";
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "leak", text: "Plant all five mistakes and still get a clean build." },
  { id: "fence", text: "Keep the any, and get four of the five lines checked again with one annotation." },
  { id: "lie", text: "Get a clean build, no mistakes in the code, and a receipt sent to undefined." },
  { id: "door", text: "Make the renamed message stop on the first line, before any other code runs." },
];

export interface State extends Setup { predict: Predict | null; revealed: boolean; done: ChallengeId[] }
export type Action =
  | { type: "source"; value: Source }
  | { type: "note"; value: Note }
  | { type: "data"; value: Data }
  | { type: "toggle"; id: LineId }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

function reached(s: Setup): ChallengeId[] {
  const out: ChallengeId[] = [];
  const r = run(s);
  if (s.broken.length === LINE_IDS.length && builds(s)) out.push("leak");
  if (s.source === "any" && blind(s).length === 1) out.push("fence");
  if (s.broken.length === 0 && r.kind === "sent" && r.to === undefined) out.push("lie");
  if (s.data === "renamed" && r.kind === "threw" && r.line === "job") out.push("door");
  return out;
}

export const init = (): State => ({ source: "any", note: "none", broken: [], data: "promised", predict: null, revealed: false, done: [] });

export function step(s: State, a: Action): State {
  let n: State = s;
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "source": n = { ...s, source: a.value }; break;
    case "note": n = { ...s, note: a.value }; break;
    case "data": n = { ...s, data: a.value }; break;
    case "toggle": n = { ...s, broken: LINE_IDS.filter((id) => (id === a.id ? !s.broken.includes(id) : s.broken.includes(id))) }; break;
  }
  // the prediction is about the receipt line: a mistake in a line that never mentions job
  const revealed = n.revealed || (n.source === "any" && n.note === "none" && n.broken.some((id) => id !== "payout"));
  return { ...n, revealed, done: [...new Set([...n.done, ...reached(n)])] };
}
