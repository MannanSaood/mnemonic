// Purpose. After this, the reader can answer: "Given a few minutes of build time, how should I split
// it between unit, integration and end-to-end tests, and which bugs get through if I split it badly?"
//
// The model: one sign-up flow. Three pieces of code (sign-up page, sign-up service, email worker) and
// the four connections between them and the outside (HTTP, database, queue, email provider). 22 bugs
// are waiting: 12 in the rules inside a piece, 8 in the connections, 2 that need the whole deployed
// product. The reader buys tests with a time budget and ships:
//   - unit test k runs rule case k inside one piece, with every connection mocked
//   - integration test k runs one real connection scenario (CONNECTION[k]); the piece around it also
//     runs one ordinary rule case
//   - end-to-end test k walks one real journey (JOURNEYS[k]) through every connection
// A bug is caught only if a bought test runs its spot. Tests run one after another.
//
// Declared, not measured: seconds per test, the number of rule cases, where the bugs sit, and the
// chance that an end-to-end test fails for no reason. Change them and the best mix moves.

export type Kind = "unit" | "integration" | "e2e";
export const KINDS: Kind[] = ["unit", "integration", "e2e"];
export type Mix = Record<Kind, number>;
export const SECONDS: Mix = { unit: 0.1, integration: 8, e2e: 40 };
export const MAX: Mix = { unit: 300, integration: 12, e2e: 6 };
export const STEP: Mix = { unit: 10, integration: 1, e2e: 1 };
export const BUDGETS = [120, 180, 300] as const;
/** Chance that one end-to-end test fails although nothing is broken. */
export const E2E_FLAKE = 0.02;

export type Piece = "page" | "service" | "worker";
export type Wire = "http" | "db" | "queue" | "mail";
export type Place = Piece | Wire | "product";
export const PLACE_NAME: Record<Place, string> = {
  page: "Sign-up page", service: "Sign-up service", worker: "Email worker",
  http: "HTTP", db: "Database", queue: "Queue", mail: "Email API", product: "Deployed product",
};

export interface Bug { id: string; place: Place; kind: "rule" | "wiring" | "journey"; text: string; case?: number }

/** 60 rule cases exist; unit tests cover them in order of risk. Bugs sit at these cases. */
export const RULE_CASES = 60;
const RULE_BUGS: [number, Piece, string][] = [
  [2, "service", "An email with capitals makes a second account"],
  [6, "page", "A 71-character password is cut to 70"],
  [9, "worker", "A name with an apostrophe breaks the greeting"],
  [14, "service", "A trial started on 31 January ends on 3 March"],
  [18, "page", "A space after the email is rejected"],
  [23, "service", "An expired invite still joins the team"],
  [27, "worker", "A missing locale sends an empty subject"],
  [33, "service", "The free plan allows one seat too many"],
  [38, "service", "A blocked domain passes with a subdomain"],
  [44, "page", "The company name limit is off by one"],
  [51, "worker", "The retry delay never grows"],
  [58, "service", "A referral credit is given twice"],
];

export const CONNECTION: { wire: Wire; bug: string }[] = [
  { wire: "db", bug: "INSERT leaves out the new locale column" },
  { wire: "http", bug: "Page sends company_name, service reads companyName" },
  { wire: "queue", bug: "Service publishes to a topic nobody reads" },
  { wire: "mail", bug: "Worker sends the template id in the wrong field" },
  { wire: "db", bug: "A duplicate email returns 500, not 409" },
  { wire: "db", bug: "The account is saved but its event is not, after a crash" },
  { wire: "queue", bug: "A message delivered twice sends two emails" },
  { wire: "mail", bug: "A rate-limit reply from the email API is treated as sent" },
];

/** Each journey: which connection scenarios it passes through, and which product bug it can see. */
export const JOURNEYS: { name: string; wires: number[]; product: number | null }[] = [
  { name: "New customer signs up and opens the email", wires: [0, 1, 2, 3], product: 0 },
  { name: "Sign up from the invite link", wires: [0, 1, 2, 3], product: 1 },
  { name: "Sign up with an email that is taken", wires: [1, 4], product: null },
  { name: "Sign up on a phone", wires: [0, 1, 2, 3], product: null },
  { name: "Sign up with single sign-on", wires: [0, 1, 2, 3], product: null },
  { name: "Sign up, then change the password", wires: [0, 1, 2, 3], product: null },
];
const PRODUCT_BUGS = ["The production security policy blocks the sign-up script", "The invite link points at the staging host"];

export const BUGS: Bug[] = [
  ...RULE_BUGS.map(([c, place, text], i): Bug => ({ id: `r${i}`, place, kind: "rule", text, case: c })),
  ...CONNECTION.map((c, i): Bug => ({ id: `w${i}`, place: c.wire, kind: "wiring", text: c.bug })),
  ...PRODUCT_BUGS.map((text, i): Bug => ({ id: `p${i}`, place: "product", kind: "journey", text })),
];
export const COUNT = { rule: RULE_BUGS.length, wiring: CONNECTION.length, journey: PRODUCT_BUGS.length };

export const seconds = (m: Mix) => Math.round(KINDS.reduce((n, k) => n + m[k] * SECONDS[k], 0) * 10) / 10;

/** The kinds of test in this mix that would fail because of this bug. */
export function catchers(m: Mix, b: Bug): Kind[] {
  const i = Number(b.id.slice(1));
  const out: Kind[] = [];
  if (b.kind === "rule") {
    if (b.case! < m.unit) out.push("unit");
    // integration and end-to-end tests run ordinary cases too, one each, starting with the commonest
    if (b.case! < m.integration) out.push("integration");
    if (b.case! < m.e2e) out.push("e2e");
  } else {
    if (b.kind === "wiring" && i < m.integration) out.push("integration");
    if (JOURNEYS.slice(0, m.e2e).some((j) => (b.kind === "wiring" ? j.wires.includes(i) : j.product === i))) out.push("e2e");
  }
  return out;
}

export interface Outcome {
  mix: Mix; budget: number; seconds: number;
  caught: string[]; escaped: string[];
  escapedBy: Record<Bug["kind"], number>;
  /** Bugs that only an end-to-end test caught: the failure names a journey, not a place. */
  vague: number;
  /** Chance that a build with no bugs goes red anyway, in percent. */
  falseRed: number;
}

export function ship(m: Mix, budget: number): Outcome {
  const caught = BUGS.filter((b) => catchers(m, b).length);
  const escaped = BUGS.filter((b) => !catchers(m, b).length);
  const by = (k: Bug["kind"]) => escaped.filter((b) => b.kind === k).length;
  return {
    mix: { ...m }, budget, seconds: seconds(m),
    caught: caught.map((b) => b.id), escaped: escaped.map((b) => b.id),
    escapedBy: { rule: by("rule"), wiring: by("wiring"), journey: by("journey") },
    vague: caught.filter((b) => b.kind !== "journey" && catchers(m, b).join() === "e2e").length,
    falseRed: Math.round(100 * (1 - (1 - E2E_FLAKE) ** m.e2e)),
  };
}

/** Why this bug got through, in one line. */
export function whyEscaped(b: Bug, m: Mix): string {
  if (b.kind === "rule") return m.unit === 0
    ? "No unit tests, and the slower tests only run the most ordinary cases."
    : `It sits at rule case ${b.case! + 1}. Your unit tests stop at case ${Math.min(m.unit, RULE_CASES)}.`;
  if (b.kind === "wiring") return m.integration === 0
    ? "Unit tests mock this connection, so the mock agreed with the code. Nothing ran the real one."
    : `Your ${m.integration} integration ${m.integration === 1 ? "test does" : "tests do"} not reach this connection scenario.`;
  return "Only the deployed product has this setting. An end-to-end test on this journey would see it.";
}

export const PRESETS: { id: string; label: string; mix: Mix }[] = [
  { id: "units", label: "Only unit tests", mix: { unit: 300, integration: 0, e2e: 0 } },
  { id: "hourglass", label: "Hourglass", mix: { unit: 60, integration: 0, e2e: 4 } },
  { id: "cone", label: "Mostly end-to-end", mix: { unit: 10, integration: 2, e2e: 4 } },
];

// ---------------------------------------------------------------- state

export type Predict = "none" | "half" | "most";
export const PREDICT_ANSWER: Predict = "none";
export interface State { mix: Mix; budget: number; shipped: Outcome | null; history: Outcome[]; predict: Predict | null; picked: string | null }
export type Action =
  | { type: "set"; kind: Kind; value: number }
  | { type: "preset"; mix: Mix }
  | { type: "budget"; value: number }
  | { type: "ship" }
  | { type: "pick"; bug: string | null }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({ mix: { ...PRESETS[0].mix }, budget: 180, shipped: null, history: [], predict: null, picked: null });
export const over = (st: State) => seconds(st.mix) > st.budget;

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return { ...st, predict: a.value };
    case "set": return { ...st, shipped: null, picked: null, mix: { ...st.mix, [a.kind]: Math.max(0, Math.min(MAX[a.kind], Math.round(a.value))) } };
    case "preset": return { ...st, shipped: null, picked: null, mix: { ...a.mix } };
    case "budget": return { ...st, shipped: null, picked: null, budget: a.value };
    case "pick": return { ...st, picked: a.bug };
    case "ship": {
      if (over(st) || st.shipped) return st;
      const shipped = ship(st.mix, st.budget);
      return { ...st, shipped, history: [...st.history, shipped], picked: null };
    }
  }
}

export const isUnitOnly = (o: Outcome) => o.mix.unit >= RULE_CASES && !o.mix.integration && !o.mix.e2e;
export const predictRevealed = (st: State) => st.history.some(isUnitOnly);
/** The release that let the fewest bugs through (the quickest one on a tie). */
export const best = (st: State): Outcome | null =>
  st.history.reduce<Outcome | null>((b, o) => (!b || o.escaped.length < b.escaped.length || (o.escaped.length === b.escaped.length && o.seconds < b.seconds) ? o : b), null);

/** Fewest escapes any mix can reach inside a budget. Used by the tests. */
export function optimum(budget: number): Outcome {
  let top: Outcome | null = null;
  for (let u = 0; u <= MAX.unit; u += STEP.unit) for (let i = 0; i <= MAX.integration; i++) for (let e = 0; e <= MAX.e2e; e++) {
    const m = { unit: u, integration: i, e2e: e };
    if (seconds(m) > budget) continue;
    const o = ship(m, budget);
    if (!top || o.escaped.length < top.escaped.length || (o.escaped.length === top.escaped.length && o.seconds < top.seconds)) top = o;
  }
  return top!;
}

/** What the bought tests run for real: rule cases overall, and connection scenarios per wire. */
export function reach(m: Mix): { cases: number; wires: Record<Wire, { run: number; of: number }> } {
  const wires = { http: { run: 0, of: 0 }, db: { run: 0, of: 0 }, queue: { run: 0, of: 0 }, mail: { run: 0, of: 0 } };
  CONNECTION.forEach((c, i) => {
    wires[c.wire].of++;
    if (i < m.integration || JOURNEYS.slice(0, m.e2e).some((j) => j.wires.includes(i))) wires[c.wire].run++;
  });
  return { cases: Math.min(RULE_CASES, Math.max(m.unit, m.integration, m.e2e)), wires };
}
