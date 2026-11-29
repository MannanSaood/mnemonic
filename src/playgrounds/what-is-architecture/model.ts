// Purpose: after this, the reader can answer: "Which option is the right architecture for this
// billing product?" with "it depends on which quality attributes matter, and when", and can say
// what each choice made worse and what it would cost to reverse.
//
// Core insight: architecture is the set of decisions that are expensive to change. Every option
// buys some quality attributes and pays with others (no free lunch). Score options against
// measurable quality-attribute scenarios, not against a diagram, and record the trade-off,
// because the attributes that matter change and reversing a decision later costs weeks.
//
// A subscription-billing product (checkout, invoicing, and a slow, sometimes-down tax portal that
// every invoice must be registered with). Four decisions arrive one at a time: deployment unit,
// checkout-to-invoicing integration, data ownership, and who runs the database and queue. For each,
// the reader picks an option and predicts which scenario it makes worse, then sees every option's
// effect. At launch the team is 6 engineers; "a year later" it is 45 engineers in 5 teams at 30x
// the traffic. The reader can reverse decisions then, paying engineer-weeks, and each reversal
// supersedes an ADR in the decision log.
//
// The numbers are an illustrative model, not a benchmark. They are chosen so the trade-offs have
// the direction and rough size seen in practice.
//
// Plain state + pure functions, so it can be tested without a browser.

export type Unit = "monolith" | "modular" | "services";
export type Integration = "sync" | "async";
export type Data = "shared" | "split";
export type Ops = "managed" | "selfrun";
export interface Design { unit: Unit; integration: Integration; data: Data; ops: Ops }
export type Decision = keyof Design;
export const DECISIONS: Decision[] = ["unit", "integration", "data", "ops"];

/** What you get if nobody decides: one deployable, direct calls, one database, managed services. */
export const DEFAULT_DESIGN: Design = { unit: "monolith", integration: "sync", data: "shared", ops: "managed" };

export const OPTIONS: { [D in Decision]: { value: Design[D]; label: string; note: string }[] } = {
  unit: [
    { value: "monolith", label: "Monolith", note: "one codebase, one deployable" },
    { value: "modular", label: "Modular monolith", note: "one deployable, modules with enforced boundaries" },
    { value: "services", label: "Services", note: "checkout, invoicing and payments deploy separately" },
  ],
  integration: [
    { value: "sync", label: "Synchronous call", note: "checkout waits for invoicing, which waits for the portal" },
    { value: "async", label: "Async via outbox", note: "checkout commits an event; invoicing catches up" },
  ],
  data: [
    { value: "shared", label: "One shared database", note: "every module reads and writes the same schema" },
    { value: "split", label: "Database per service", note: "each owns its tables; others ask or subscribe" },
  ],
  ops: [
    { value: "managed", label: "Managed (cloud)", note: "pay the provider to run Postgres and the queue" },
    { value: "selfrun", label: "Self-run", note: "run Postgres and the queue on your own machines" },
  ],
};

export const STAGES: { decision: Decision; title: string; requirement: string }[] = [
  { decision: "unit", title: "Launch", requirement: "Six engineers, one team, and three months to launch subscription billing. How is the code deployed?" },
  { decision: "integration", title: "Tax portal", requirement: "Every invoice must be registered with the tax authority's portal. It answers in 900 ms at p99 and has outages. How does checkout reach invoicing?" },
  { decision: "data", title: "Data", requirement: "Payments, invoices and orders all need storing, and Finance runs month-end reports. Who owns which tables?" },
  { decision: "ops", title: "Operations", requirement: "Two engineers share on-call and nobody is a database specialist. Who runs Postgres and the message queue?" },
];

export type When = "launch" | "later";
export const CONTEXT: Record<When, { label: string; engineers: number; teams: number; ordersPerMin: number; budget: number }> = {
  launch: { label: "At launch", engineers: 6, teams: 1, ordersPerMin: 20, budget: 3500 },
  later: { label: "A year later", engineers: 45, teams: 5, ordersPerMin: 600, budget: 40000 },
};

export type ScenarioId = "change" | "latency" | "outage" | "autonomy" | "cost";
export const SCENARIO_IDS: ScenarioId[] = ["change", "latency", "outage", "autonomy", "cost"];
export const SCENARIOS: Record<ScenarioId, { attribute: string; text: string; target: string }> = {
  change: { attribute: "Modifiability", text: "A new payment method ships in 5 working days or less.", target: "≤ 5 days" },
  latency: { attribute: "Latency", text: "Checkout p99 stays under 300 ms at peak.", target: "< 300 ms" },
  outage: { attribute: "Availability", text: "A 30-minute tax-portal outage loses no orders.", target: "0 lost" },
  autonomy: { attribute: "Team autonomy", text: "The invoicing team deploys without waiting for another team.", target: "≤ 20% wait" },
  cost: { attribute: "Cost", text: "Infrastructure plus upkeep hours (at $100/h) stay within budget.", target: "≤ budget" },
};

/* ---------------- the measures ---------------- */

const CHANGE_DAYS: Record<When, Record<Unit, number>> = {
  launch: { monolith: 3, modular: 3.5, services: 6 },
  later: { monolith: 9, modular: 4.5, services: 3.5 },
};
const INFRA: Record<When, Record<Unit, number>> = {
  launch: { monolith: 1200, modular: 1200, services: 2800 },
  later: { monolith: 20000, modular: 20000, services: 26000 },
};
const DB_INFRA: Record<When, number> = { launch: 800, later: 6000 };
const QUEUE_INFRA: Record<When, number> = { launch: 200, later: 1500 };
const TOIL: Record<Unit, number> = { monolith: 8, modular: 8, services: 20 };
const BLOCKED: Record<Unit, number> = { monolith: 100, modular: 60, services: 10 };

const BASE_MS = 110;
const INVOICING_MS = 60;
const PORTAL_P99_MS = 900;
const OUTAGE_MIN = 30;

/** Days to ship a new payment method: it touches checkout, invoicing and the reports. */
export function changeDays(d: Design, w: When): number {
  let days = CHANGE_DAYS[w][d.unit];
  if (d.data === "split") days += 1; // the change lands in two schemas and an event contract
  if (d.data === "shared" && w === "later") days += 1; // five teams review every shared-schema change
  if (d.integration === "async") days += 0.5; // one more event type to version
  return days;
}

/** Checkout p99 at peak, in ms. */
export function latencyMs(d: Design, w: When): number {
  let ms = BASE_MS;
  if (d.integration === "sync") ms += INVOICING_MS + PORTAL_P99_MS + (d.unit === "services" ? 25 : 2);
  else ms += 6; // one more insert in the same local transaction
  if (d.data === "shared" && w === "later") ms += 200; // month-end reports and five teams' queries on one database
  return ms;
}

/** Orders that fail during a 30-minute tax-portal outage. */
export function ordersLost(d: Design, w: When): number {
  return d.integration === "sync" ? CONTEXT[w].ordersPerMin * OUTAGE_MIN : 0;
}

/** Share of the invoicing team's deploys that wait on another team, in percent. */
export function blockedPct(d: Design, w: When): number {
  if (CONTEXT[w].teams === 1) return 0; // one team: nobody to wait for
  let pct = BLOCKED[d.unit];
  if (d.data === "shared") pct += 30; // shared-schema migrations need every team's sign-off
  if (d.integration === "sync") pct += 10; // API changes ship in lockstep with the caller
  return Math.min(100, pct);
}

/** Infrastructure and upkeep hours. */
export function costParts(d: Design, w: When): { infra: number; hours: number } {
  let infra = INFRA[w][d.unit] + (d.data === "split" ? DB_INFRA[w] : 0) + (d.integration === "async" ? QUEUE_INFRA[w] : 0);
  let hours = (TOIL[d.unit] + (d.data === "split" ? 16 : 0) + (d.integration === "async" ? 10 : 0)) * (w === "later" ? 2.5 : 1);
  if (d.ops === "selfrun") infra *= 0.7;
  else hours *= 0.25;
  return { infra: Math.round(infra), hours: Math.round(hours * 4) / 4 };
}

/** Monthly cost in dollars: infrastructure plus upkeep hours at $100. */
export function costPerMonth(d: Design, w: When): number {
  const { infra, hours } = costParts(d, w);
  return Math.round(infra + hours * 100);
}

export function measure(d: Design, w: When): Record<ScenarioId, number> {
  return {
    change: changeDays(d, w),
    latency: latencyMs(d, w),
    outage: ordersLost(d, w),
    autonomy: blockedPct(d, w),
    cost: costPerMonth(d, w),
  };
}

export function passes(id: ScenarioId, value: number, w: When): boolean {
  switch (id) {
    case "change": return value <= 5;
    case "latency": return value < 300;
    case "outage": return value === 0;
    case "autonomy": return value <= 20;
    case "cost": return value <= CONTEXT[w].budget;
  }
}

export interface Score { id: ScenarioId; value: number; pass: boolean }
export function score(d: Design, w: When): Score[] {
  const m = measure(d, w);
  return SCENARIO_IDS.map((id) => ({ id, value: m[id], pass: passes(id, m[id], w) }));
}
export const passCount = (d: Design, w: When) => score(d, w).filter((s) => s.pass).length;

export function formatValue(id: ScenarioId, v: number): string {
  switch (id) {
    case "change": return `${v} days`;
    case "latency": return `${v} ms`;
    case "outage": return `${v.toLocaleString("en-US")} lost`;
    case "autonomy": return `${v}% wait`;
    case "cost": return `$${v.toLocaleString("en-US")}`;
  }
}

/** Every design, for exhaustive checks. */
export function allDesigns(): Design[] {
  const out: Design[] = [];
  for (const unit of OPTIONS.unit) for (const integration of OPTIONS.integration)
    for (const data of OPTIONS.data) for (const ops of OPTIONS.ops)
      out.push({ unit: unit.value, integration: integration.value, data: data.value, ops: ops.value });
  return out;
}

/**
 * Scenarios where `option` is worse than at least one alternative for the same decision, with the
 * other decisions as in `d`. Lower is better for every measure.
 */
export function hurts<D extends Decision>(decision: D, option: Design[D], d: Design, w: When): ScenarioId[] {
  const mine = measure({ ...d, [decision]: option }, w);
  const others = OPTIONS[decision].filter((o) => o.value !== option).map((o) => measure({ ...d, [decision]: o.value }, w));
  return SCENARIO_IDS.filter((id) => others.some((m) => m[id] < mine[id]));
}

/* ---------------- reversing a decision a year in ---------------- */

/** Engineer-weeks to move from one option to another once a year of code, data and teams depend on it. */
export const REVERSAL: { [D in Decision]: Record<string, number> } = {
  unit: {
    "monolith>modular": 6, "monolith>services": 24,
    "modular>monolith": 1, "modular>services": 8,
    "services>monolith": 14, "services>modular": 12,
  },
  integration: { "sync>async": 6, "async>sync": 3 },
  data: { "shared>split": 20, "split>shared": 8 },
  ops: { "managed>selfrun": 6, "selfrun>managed": 3 },
};

export function reversalWeeks<D extends Decision>(decision: D, from: Design[D], to: Design[D]): number {
  if (from === to) return 0;
  return REVERSAL[decision][`${from}>${to}`] ?? 0;
}

/** The most it can cost to reverse this choice later. */
export function worstReversal<D extends Decision>(decision: D, from: Design[D]): number {
  return Math.max(...OPTIONS[decision].map((o) => reversalWeeks(decision, from, o.value)));
}

/* ---------------- the playground state ---------------- */

export type Guess = ScenarioId | "none";
export interface Prediction { decision: Decision; option: string; guess: Guess; hurt: ScenarioId[]; correct: boolean }
export interface Adr {
  n: number;
  decision: Decision;
  option: string;
  when: When;
  hurt: ScenarioId[];
  supersedes?: number;
  supersededBy?: number;
  weeks: number;
}

export interface State {
  /** 0..3: deciding STAGES[stage]; 4: every decision made. */
  stage: number;
  design: Design;
  pending: string | null;
  guess: Guess | null;
  predictions: Prediction[];
  /** The decision whose options table is shown, after deciding it. */
  reveal: Decision | null;
  later: boolean;
  /** Passing scenarios a year later, before any reversal. */
  laterBaseline: number | null;
  adrs: Adr[];
  weeks: number;
}

export type Action =
  | { type: "choose"; option: string }
  | { type: "guess"; guess: Guess }
  | { type: "decide" }
  | { type: "forward" }
  | { type: "reverse"; decision: Decision; option: string }
  | { type: "reset" };

export function init(): State {
  return { stage: 0, design: { ...DEFAULT_DESIGN }, pending: null, guess: null, predictions: [], reveal: null, later: false, laterBaseline: null, adrs: [], weeks: 0 };
}

const isOption = (decision: Decision, option: string) => OPTIONS[decision].some((o) => o.value === option);
export const currentStage = (s: State) => (s.stage < STAGES.length ? STAGES[s.stage] : null);
export const canDecide = (s: State) => s.stage < STAGES.length && s.pending !== null && s.guess !== null;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset":
      return init();
    case "choose": {
      const st = currentStage(s);
      if (!st || !isOption(st.decision, a.option)) return s;
      return { ...s, pending: a.option };
    }
    case "guess":
      if (s.stage >= STAGES.length) return s;
      return { ...s, guess: a.guess };
    case "decide": {
      const st = currentStage(s);
      if (!st || !canDecide(s)) return s;
      const decision = st.decision;
      const option = s.pending as string;
      const design = { ...s.design, [decision]: option } as Design;
      const hurt = hurts(decision, option as Design[typeof decision], s.design, "launch");
      const guess = s.guess as Guess;
      const correct = guess === "none" ? hurt.length === 0 : hurt.includes(guess);
      return {
        ...s,
        stage: s.stage + 1,
        design,
        pending: null,
        guess: null,
        reveal: decision,
        predictions: [...s.predictions, { decision, option, guess, hurt, correct }],
        adrs: [...s.adrs, { n: s.adrs.length + 1, decision, option, when: "launch", hurt, weeks: 0 }],
      };
    }
    case "forward":
      if (s.stage < STAGES.length || s.later) return s;
      return { ...s, later: true, reveal: null, laterBaseline: passCount(s.design, "later") };
    case "reverse": {
      if (!s.later || !isOption(a.decision, a.option)) return s;
      const from = s.design[a.decision];
      if (from === a.option) return s;
      const weeks = reversalWeeks(a.decision, from, a.option as never);
      const prev = [...s.adrs].reverse().find((r) => r.decision === a.decision && r.supersededBy === undefined);
      const n = s.adrs.length + 1;
      const design = { ...s.design, [a.decision]: a.option } as Design;
      const hurt = hurts(a.decision, a.option as never, s.design, "later");
      const adrs = s.adrs.map((r) => (r === prev ? { ...r, supersededBy: n } : r));
      adrs.push({ n, decision: a.decision, option: a.option, when: "later", hurt, supersedes: prev?.n, weeks });
      return { ...s, design, adrs, weeks: s.weeks + weeks };
    }
  }
}

/* ---------------- challenges and summary ---------------- */

export const CHALLENGES = [
  { id: "launch", text: "Make four decisions that pass all five scenarios at launch." },
  { id: "later", text: "A year later, reverse decisions until all five pass again." },
  { id: "cheap", text: "Reset and get to all five passing a year later for 10 engineer-weeks or less." },
] as const;
export type ChallengeId = (typeof CHALLENGES)[number]["id"];

/** Passing scenarios at launch for the decisions as first made. */
export function launchDesign(s: State): Design {
  const d = { ...DEFAULT_DESIGN };
  for (const r of s.adrs) if (r.when === "launch") (d as Record<Decision, string>)[r.decision] = r.option;
  return d;
}

export function challengeDone(s: State, id: ChallengeId): boolean {
  const decided = s.stage >= STAGES.length;
  switch (id) {
    case "launch": return decided && passCount(launchDesign(s), "launch") === 5;
    case "later": return s.later && passCount(s.design, "later") === 5;
    case "cheap": return s.later && passCount(s.design, "later") === 5 && s.weeks <= 10;
  }
}

export interface Summary {
  launchPass: number;
  laterBaseline: number;
  laterNow: number;
  reversals: number;
  weeks: number;
  predicted: number;
  predictions: number;
}
export function summarize(s: State): Summary {
  return {
    launchPass: passCount(launchDesign(s), "launch"),
    laterBaseline: s.laterBaseline ?? passCount(s.design, "later"),
    laterNow: passCount(s.design, "later"),
    reversals: s.adrs.filter((r) => r.when === "later").length,
    weeks: s.weeks,
    predicted: s.predictions.filter((p) => p.correct).length,
    predictions: s.predictions.length,
  };
}

/** The prediction question at every stage: which scenario does your choice make worse at launch? */
export const GUESS_OPTIONS: { value: Guess; label: string }[] = [
  ...SCENARIO_IDS.map((id) => ({ value: id as Guess, label: SCENARIOS[id].attribute })),
  { value: "none", label: "None yet" },
];
