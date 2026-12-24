// Purpose: after this, the reader can answer "why do checks spread through the code still miss
// a bad value, and what does one barricade change?"
// Insight: validate at the boundary and trust inside it. Scattered checks have to be right on
// every path, including the path added next month; a barricade is one place every path crosses.
//
// The model sends refund requests through real paths, function by function. Each function first
// runs the checks it has, then does its work. A bad value stopped after some work was done is
// "half done"; one that reaches the payment provider moved money.

export type DoorId = "api" | "csv" | "replay" | "support";
export type RuleId = "amount" | "currency" | "order";
export type FnId = DoorId | "create" | "ledger";
export type Mode = "scattered" | "barricade";
export type Outcome = "clean" | "half" | "leaked";

export const RULES: Record<RuleId, { label: string; bad: string; harm: string }> = {
  amount: { label: "amount > 0", bad: "amount: -5000", harm: "the customer is charged 5000 cents instead of refunded" },
  currency: { label: "currency known", bad: "currency: \"EURO\"", harm: "the provider guesses or fails, and the books disagree" },
  order: { label: "order id set", bad: "order: \"\"", harm: "money goes out that belongs to no order" },
};
export const RULE_IDS = Object.keys(RULES) as RuleId[];

export const FNS: Record<FnId, { label: string; work: string }> = {
  api: { label: "apiHandler", work: "" },
  csv: { label: "importRow", work: "" },
  replay: { label: "replayJob", work: "" },
  support: { label: "supportTool", work: "" },
  create: { label: "createRefund", work: "emails the customer" },
  ledger: { label: "postLedger", work: "writes the ledger entry" },
};
/** Which functions a request passes on its way to the provider, per door. */
export const PATHS: Record<DoorId, FnId[]> = {
  api: ["api", "create", "ledger"],
  csv: ["csv", "create", "ledger"],
  replay: ["replay", "ledger"],
  support: ["support"], // calls the provider directly to resend a stuck refund
};
export const DOORS: Record<DoorId, string> = { api: "Public API", csv: "CSV upload", replay: "Queue replay", support: "Support tool" };

export type Checks = Partial<Record<FnId, RuleId[]>>;
/** Six checks a team really might have: the oldest door is careful, the newer ones assume it. */
export const START: Checks = { api: ["amount", "currency"], create: ["amount", "order"], ledger: ["currency"], csv: ["order"] };

export interface State {
  mode: Mode;
  checks: Checks;
  /** Rules inside the one parse function that every door calls in barricade mode. */
  parse: RuleId[];
  support: boolean;
  /** What the last Send showed. Null until the reader sends, and again after any change. */
  sent: Result[] | null;
  /** Best result so far per mode, for the closing sentence. */
  seen: Partial<Record<Mode, Tally & { doors: number }>>;
}
export interface Result { door: DoorId; rule: RuleId; outcome: Outcome; at: string; did: string[] }
export interface Tally { checks: number; clean: number; half: number; leaked: number }

export type Action =
  | { type: "mode"; mode: Mode }
  | { type: "check"; fn: FnId; rule: RuleId }
  | { type: "parse"; rule: RuleId }
  | { type: "support" }
  | { type: "send" }
  | { type: "reset" };

export const init = (): State => ({ mode: "scattered", checks: START, parse: [...RULE_IDS], support: false, sent: null, seen: {} });
export const doorsOf = (s: Pick<State, "support">): DoorId[] => (s.support ? ["api", "csv", "replay", "support"] : ["api", "csv", "replay"]);

const flip = (list: RuleId[], r: RuleId) => (list.includes(r) ? list.filter((x) => x !== r) : RULE_IDS.filter((x) => x === r || list.includes(x)));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "mode": return { ...s, mode: a.mode, sent: null };
    case "check": return { ...s, checks: { ...s.checks, [a.fn]: flip(s.checks[a.fn] ?? [], a.rule) }, sent: null };
    case "parse": return { ...s, parse: flip(s.parse, a.rule), sent: null };
    case "support": return { ...s, support: !s.support, sent: null };
    case "send": {
      const sent = sendAll(s);
      return { ...s, sent, seen: { ...s.seen, [s.mode]: { ...tally(s, sent), doors: doorsOf(s).length } } };
    }
    case "reset": return init();
  }
}

/** One bad request through one door. */
export function send(s: Pick<State, "mode" | "checks" | "parse">, door: DoorId, rule: RuleId): Result {
  const did: string[] = [];
  if (s.mode === "barricade" && s.parse.includes(rule)) return { door, rule, outcome: "clean", at: "parseRefund", did };
  for (const fn of PATHS[door]) {
    if (s.mode === "scattered" && s.checks[fn]?.includes(rule)) return { door, rule, outcome: did.length ? "half" : "clean", at: FNS[fn].label, did };
    if (FNS[fn].work) did.push(FNS[fn].work);
  }
  return { door, rule, outcome: "leaked", at: "provider", did: [...did, "moves the money"] };
}

export const sendAll = (s: State): Result[] => doorsOf(s).flatMap((d) => RULE_IDS.map((r) => send(s, d, r)));

export function checkCount(s: State): number {
  if (s.mode === "barricade") return s.parse.length;
  return (Object.keys(s.checks) as FnId[]).filter((f) => f !== "support" || s.support).reduce((n, f) => n + (s.checks[f]?.length ?? 0), 0);
}
export function tally(s: State, sent: Result[]): Tally {
  const count = (o: Outcome) => sent.filter((r) => r.outcome === o).length;
  return { checks: checkCount(s), clean: count("clean"), half: count("half"), leaked: count("leaked") };
}
