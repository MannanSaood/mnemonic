// Purpose. After this, the reader can answer: "What is a test suite for, and why does a high
// coverage number not tell me whether it does that job?"
//
// The model: one pricing function, quote(order), that every invoice of a billing service goes
// through. A starting suite of six tests passes and covers 92% of its lines, above the team's 90%
// gate. Over seven weeks the team ships seven pull requests: four bring a real bug, three are pure
// refactorings that change no amount on any invoice. The reader predicts, week by week, whether
// the suite goes red, then sees what happened: bugs caught before merge, bugs that reached
// customers, and false alarms that cost time to fix tests that were not wrong. Coverage stays put
// the whole time. The reader can delete tests, write better ones, and run the seven weeks again.
//
// What is real and what is declared:
// - Bugs are real. quote() below is the real pricing code with a switch for each bug, every test
//   really runs it and really compares numbers, and coverage is measured by recording which
//   statements ran. A test catches a bug only if its own assertion fails.
// - Refactorings keep every number the same, so they are modelled by what each test pins: a test
//   fails on a refactoring if it names an internal detail that refactoring reshapes.
//
// Plain state + a pure step function, so it can be tested without a browser.

// ---------------------------------------------------------------- the code under test

export type Region = "east" | "west";
export interface OrderLine { sku: string; unitCents: number; qty: number }
export interface Order { lines: OrderLine[]; couponCents: number; region: Region; taxExempt?: boolean }
export interface Invoice {
  lines: { sku: string; qty: number; cents: number }[];
  subtotal: number; discount: number; coupon: number; tax: number; total: number;
}

/** Tax in basis points per region (example rates). Integer maths keeps the examples exact. */
export const TAX_BP: Record<Region, number> = { east: 825, west: 0 };

export type BugId = "c1" | "c3" | "c5" | "c6";
export type RefactorId = "r2" | "r4" | "r6";
export type ChangeId = BugId | RefactorId;
/** Statement ids s1..s12, the executable lines a line-coverage tool counts. */
export type Stmt = "s1" | "s2" | "s3" | "s4" | "s5" | "s6" | "s7" | "s8" | "s9" | "s10" | "s11" | "s12";
/** Branch outcomes a branch-coverage tool counts: each if, taken (T) or not (F). */
export type Branch = "s3T" | "s3F" | "s6T" | "s6F" | "s9T" | "s9F";

export interface Trace { stmts: Set<Stmt>; branches: Set<Branch> }
const newTrace = (): Trace => ({ stmts: new Set(), branches: new Set() });

export function roundCents(x: number, bug: BugId | null = null, tr?: Trace): number {
  tr?.stmts.add("s12");
  return bug === "c6" ? Math.floor(x) : Math.round(x);
}

/** The real pricing function. `bug` switches on one of the week's bugs. */
export function quote(order: Order, bug: BugId | null = null, tr?: Trace): Invoice {
  const hit = (s: Stmt) => tr?.stmts.add(s);
  const br = (b: Branch) => tr?.branches.add(b);
  hit("s1"); const subtotal = order.lines.reduce((sum, l) => sum + l.unitCents * l.qty, 0);
  hit("s2"); let discount = 0;
  hit("s3");
  const volume = bug === "c1" ? subtotal > 500_00 : subtotal >= 500_00;
  br(volume ? "s3T" : "s3F");
  if (volume) { hit("s4"); discount = roundCents(subtotal / 10, bug, tr); }
  hit("s5"); let coupon = 0;
  hit("s6");
  br(order.couponCents > 0 ? "s6T" : "s6F");
  if (order.couponCents > 0) { hit("s7"); coupon = bug === "c5" ? order.couponCents : Math.min(order.couponCents, subtotal - discount); }
  hit("s8");
  const base = bug === "c3" ? subtotal - discount : subtotal - discount - coupon;
  let tax = roundCents((base * TAX_BP[order.region]) / 10_000, bug, tr);
  hit("s9");
  br(order.taxExempt ? "s9T" : "s9F");
  if (order.taxExempt) { hit("s10"); tax = 0; }
  hit("s11");
  const lines = order.lines.map((l) => ({ sku: l.sku, qty: l.qty, cents: l.unitCents * l.qty }));
  return { lines, subtotal, discount, coupon, tax, total: subtotal - discount - coupon + tax };
}

/** The code as the playground shows it. `stmt` marks the executable lines. */
export const CODE: { text: string; stmt?: Stmt; branch?: boolean }[] = [
  { text: "function quote(order: Order): Invoice {" },
  { text: "  const subtotal = sumLines(order.lines);", stmt: "s1" },
  { text: "  let discount = 0;", stmt: "s2" },
  { text: "  if (subtotal >= 500_00) {", stmt: "s3", branch: true },
  { text: "    discount = roundCents(subtotal / 10);", stmt: "s4" },
  { text: "  }" },
  { text: "  let coupon = 0;", stmt: "s5" },
  { text: "  if (order.couponCents > 0) {", stmt: "s6", branch: true },
  { text: "    coupon = Math.min(order.couponCents, subtotal - discount);", stmt: "s7" },
  { text: "  }" },
  { text: "  let tax = roundCents((subtotal - discount - coupon) * TAX_BP[order.region] / 10_000);", stmt: "s8" },
  { text: "  if (order.taxExempt) {", stmt: "s9", branch: true },
  { text: "    tax = 0;", stmt: "s10" },
  { text: "  }" },
  { text: "  return invoice(order.lines, subtotal, discount, coupon, tax);", stmt: "s11" },
  { text: "}" },
  { text: "" },
  { text: "function roundCents(cents: number): number {" },
  { text: "  return Math.round(cents);", stmt: "s12" },
  { text: "}" },
];
export const STMTS: Stmt[] = CODE.flatMap((l) => (l.stmt ? [l.stmt] : []));
export const BRANCHES: Branch[] = ["s3T", "s3F", "s6T", "s6F", "s9T", "s9F"];

export const money = (c: number) => (c < 0 ? "−" : "") + "$" + (Math.abs(c) / 100).toFixed(2);

// ---------------------------------------------------------------- the weeks

/** Internal details a test can pin, and a refactoring can reshape. */
export type Detail = "sumLines" | "roundCents" | "json-text";

export interface Change {
  kind: "bug" | "refactor";
  title: string;
  what: string;
  /** Statements the pull request edits (highlighted in the code). */
  stmts: Stmt[];
  /** Bugs: what customers get if it ships. */
  escape?: string;
  /** Refactorings: the internal details reshaped. */
  reshapes?: Detail[];
}

export const CHANGES: Record<ChangeId, Change> = {
  c1: {
    kind: "bug", title: "Tidy the discount check", stmts: ["s3"],
    what: "A tidy-up turns >= 500_00 into > 500_00.",
    escape: "Orders of exactly $500.00 lose their 10% volume discount. Finance refunds $50 on each one.",
  },
  r6: {
    kind: "refactor", title: "Inline sumLines", stmts: ["s1"], reshapes: ["sumLines"],
    what: "The subtotal becomes a reduce over the lines. Same number on every invoice.",
  },
  c3: {
    kind: "bug", title: "Rework coupon handling", stmts: ["s8"],
    what: "Tax is now worked out before the coupon comes off.",
    escape: "Every taxed invoice with a coupon charges too much tax. Support opens a ticket a day.",
  },
  r4: {
    kind: "refactor", title: "Build lines with lineItem()", stmts: ["s11"], reshapes: ["json-text"],
    what: "Each invoice line comes from a shared helper. Same fields and values; the JSON key order changes.",
  },
  c5: {
    kind: "bug", title: "Simplify the coupon line", stmts: ["s7"],
    what: "Someone drops the Math.min that caps a coupon at the order amount.",
    escape: "A $50 coupon on a $30 order makes an invoice of −$20.00, and billing pays it out as a credit.",
  },
  r2: {
    kind: "refactor", title: "Introduce a Money type", stmts: ["s1", "s4", "s8", "s12"], reshapes: ["sumLines", "roundCents"],
    what: "Money owns summing and rounding; sumLines and roundCents go away. Every amount is unchanged.",
  },
  c6: {
    kind: "bug", title: "Match the ledger export", stmts: ["s12"],
    what: "roundCents switches from Math.round to Math.floor.",
    escape: "Tax rounds down, so invoices are often a cent short and the quarterly tax report does not reconcile.",
  },
};

/** Seven weeks, one pull request each. */
export const WEEKS: ChangeId[] = ["c1", "r6", "c3", "r4", "c5", "r2", "c6"];
export const BUG_COUNT = WEEKS.filter((w) => CHANGES[w].kind === "bug").length;
export const REFACTOR_COUNT = WEEKS.length - BUG_COUNT;
/** Minutes to investigate a red test, confirm nothing broke and rewrite it. */
export const FIX_MINUTES = 20;

// ---------------------------------------------------------------- the tests

export type TestId = "t1" | "t2" | "t3" | "t4" | "t5" | "t6" | "n1" | "n2" | "n3" | "n4";

export interface TestCase {
  id: TestId;
  name: string;
  /** The assertion, as the test reads. */
  code: string;
  /** What its assertions look at: nothing, which internal calls happened, or results. */
  checks: "nothing" | "calls" | "results";
  /** Internal details the test names. */
  pins: Detail[];
  /** Runs the test against the code with `bug` switched on. Returns a failure message, or null if it passes. */
  run: (bug: BugId | null, tr?: Trace) => string | null;
  /** Written by the reader, not in the starting suite. */
  candidate?: boolean;
}

const BIG: Order = { lines: [{ sku: "SEAT", unitCents: 50_00, qty: 10 }, { sku: "PLAN-PRO", unitCents: 250_00, qty: 1 }], couponCents: 20_00, region: "east" };
const SNAPSHOT = JSON.stringify(quote(BIG));

function expectTotal(order: Order, want: number, bug: BugId | null, tr?: Trace): string | null {
  const got = quote(order, bug, tr).total;
  return got === want ? null : `total was ${money(got)}, want ${money(want)}`;
}

export const TESTS: TestCase[] = [
  {
    id: "t1", name: "quote runs for a big order", code: "expect(quote(bigOrder)).toBeDefined()", checks: "nothing", pins: [],
    run: (bug, tr) => { quote(BIG, bug, tr); return null; },
  },
  {
    id: "t2", name: "big order matches the snapshot", code: "expect(JSON.stringify(quote(bigOrder))).toMatchSnapshot()", checks: "results", pins: ["json-text"],
    run: (bug, tr) => {
      const got = JSON.stringify(quote(BIG, bug, tr));
      if (got === SNAPSHOT) return null;
      const inv = quote(BIG, bug);
      return `snapshot differs: total ${money(inv.total)}, stored ${money(quote(BIG).total)}`;
    },
  },
  {
    id: "t3", name: "uses the helpers", code: "expect(sumLines).toHaveBeenCalledOnce(); expect(roundCents).toHaveBeenCalledTimes(2)", checks: "calls", pins: ["sumLines", "roundCents"],
    run: (bug, tr) => { quote(BIG, bug, tr); return null; },
  },
  {
    id: "t4", name: "$600 order gets 10% off", code: "expect(quote(order600West).total).toBe(540_00)", checks: "results", pins: [],
    run: (bug, tr) => expectTotal({ lines: [{ sku: "SEAT", unitCents: 60_00, qty: 10 }], couponCents: 0, region: "west" }, 540_00, bug, tr),
  },
  {
    id: "t5", name: "tax is on the amount after the coupon", code: "$600 east, $20 coupon: expect total 562_90", checks: "results", pins: [],
    run: (bug, tr) => expectTotal({ lines: [{ sku: "SEAT", unitCents: 60_00, qty: 10 }], couponCents: 20_00, region: "east" }, 562_90, bug, tr),
  },
  {
    id: "t6", name: "roundCents rounds half up", code: "expect(roundCents(5403.75)).toBe(5404)", checks: "results", pins: ["roundCents"],
    run: (bug, tr) => { const got = roundCents(5403.75, bug, tr); return got === 5404 ? null : `roundCents(5403.75) was ${got}, want 5404`; },
  },
  {
    id: "n1", name: "exactly $500.00 gets the discount", code: "$500.00 west: expect total 450_00", checks: "results", pins: [], candidate: true,
    run: (bug, tr) => expectTotal({ lines: [{ sku: "SEAT", unitCents: 50_00, qty: 10 }], couponCents: 0, region: "west" }, 450_00, bug, tr),
  },
  {
    id: "n2", name: "a coupon never makes the total negative", code: "$30 order, $50 coupon: expect total 0", checks: "results", pins: [], candidate: true,
    run: (bug, tr) => expectTotal({ lines: [{ sku: "ADDON", unitCents: 30_00, qty: 1 }], couponCents: 50_00, region: "west" }, 0, bug, tr),
  },
  {
    id: "n3", name: "tax rounds to the nearest cent", code: "$10.30 east: expect tax 85 (84.975 rounds up)", checks: "results", pins: [], candidate: true,
    run: (bug, tr) => {
      const got = quote({ lines: [{ sku: "ADDON", unitCents: 10_30, qty: 1 }], couponCents: 0, region: "east" }, bug, tr).tax;
      return got === 85 ? null : `tax was ${money(got)}, want $0.85`;
    },
  },
  {
    id: "n4", name: "a tax-exempt customer pays no tax", code: "$100 east, exempt: expect tax 0", checks: "results", pins: [], candidate: true,
    run: (bug, tr) => {
      const got = quote({ lines: [{ sku: "SEAT", unitCents: 100_00, qty: 1 }], couponCents: 0, region: "east", taxExempt: true }, bug, tr).tax;
      return got === 0 ? null : `tax was ${money(got)}, want $0.00`;
    },
  },
];

export const testById = (id: TestId) => TESTS.find((t) => t.id === id)!;
export const START: TestId[] = ["t1", "t2", "t3", "t4", "t5", "t6"];
export const SMOKE_ONLY: TestId[] = ["t1"];

// ---------------------------------------------------------------- running

export interface Coverage { stmts: Set<Stmt>; branches: Set<Branch>; line: number; branch: number }

/** Line and branch coverage of a suite, measured by running it on today's code. */
export function coverage(suite: TestId[]): Coverage {
  const tr = newTrace();
  for (const id of suite) testById(id).run(null, tr);
  return {
    stmts: tr.stmts, branches: tr.branches,
    line: Math.round((100 * tr.stmts.size) / STMTS.length),
    branch: Math.round((100 * tr.branches.size) / BRANCHES.length),
  };
}

export interface TestRun { id: TestId; red: boolean; reason: string }

/** Run one test against one week's change. */
export function runTest(id: TestId, change: ChangeId): TestRun {
  const t = testById(id);
  const c = CHANGES[change];
  if (c.kind === "refactor") {
    const hit = t.pins.filter((p) => c.reshapes!.includes(p));
    return hit.length
      ? { id, red: true, reason: `Pins ${hit.join(" and ")}, which this refactoring reshaped. No amount changed.` }
      : { id, red: false, reason: "Names no detail this refactoring touched." };
  }
  const tr = newTrace();
  const msg = t.run(change as BugId, tr);
  if (msg) return { id, red: true, reason: msg };
  const ranBug = c.stmts.some((s) => tr.stmts.has(s));
  const reason = t.checks === "nothing"
    ? "Ran the broken line and checked nothing."
    : t.checks === "calls"
      ? "Ran the broken line; it only checks which helpers were called."
      : ranBug ? "Ran the broken line, but its inputs never hit the broken case." : "Never ran the broken line.";
  return { id, red: false, reason };
}

export type Outcome = "caught" | "escaped" | "false-alarm" | "clean";
export interface WeekResult { week: number; change: ChangeId; tests: TestRun[]; red: boolean; failing: number; outcome: Outcome; minutes: number }

export function playWeek(suite: TestId[], week: number): WeekResult {
  const change = WEEKS[week];
  const tests = suite.map((id) => runTest(id, change));
  const failing = tests.filter((t) => t.red).length;
  const bug = CHANGES[change].kind === "bug";
  const outcome: Outcome = bug ? (failing ? "caught" : "escaped") : failing ? "false-alarm" : "clean";
  return { week, change, tests, red: failing > 0, failing, outcome, minutes: outcome === "false-alarm" ? failing * FIX_MINUTES : 0 };
}

export interface RunSummary {
  suite: TestId[]; line: number; branch: number;
  caught: number; escaped: number; falseAlarms: number; testFixes: number; minutes: number;
}

export function summarise(suite: TestId[], log: WeekResult[]): RunSummary {
  const cov = coverage(suite);
  return {
    suite: [...suite], line: cov.line, branch: cov.branch,
    caught: log.filter((w) => w.outcome === "caught").length,
    escaped: log.filter((w) => w.outcome === "escaped").length,
    falseAlarms: log.filter((w) => w.outcome === "false-alarm").length,
    testFixes: log.reduce((n, w) => n + (w.outcome === "false-alarm" ? w.failing : 0), 0),
    minutes: log.reduce((n, w) => n + w.minutes, 0),
  };
}

/** Each test's ledger over a run: bugs it caught and refactorings it broke on. */
export function ledger(log: WeekResult[], id: TestId) {
  let caught = 0, alarms = 0;
  for (const w of log) {
    const r = w.tests.find((t) => t.id === id);
    if (!r?.red) continue;
    if (CHANGES[w.change].kind === "bug") caught++; else alarms++;
  }
  return { caught, alarms, minutes: alarms * FIX_MINUTES };
}

// ---------------------------------------------------------------- state

export type Guess = "red" | "green";
export type Predict = "all" | "two" | "none";
/** The starting suite catches two of the four bugs. */
export const PREDICT_ANSWER: Predict = "two";

export interface State {
  suite: TestId[];
  /** Weeks played in the current run (0..7). */
  week: number;
  log: WeekResult[];
  /** The reader's guess for the next week, and the guesses for weeks played. */
  guess: Guess | null;
  guesses: (Guess | null)[];
  /** Completed runs, oldest first. */
  history: RunSummary[];
  predict: Predict | null;
}

export type Action =
  | { type: "toggle"; test: TestId }
  | { type: "preset"; suite: TestId[] }
  | { type: "guess"; value: Guess }
  | { type: "play" }
  | { type: "playAll" }
  | { type: "restart" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export function init(): State {
  return { suite: [...START], week: 0, log: [], guess: null, guesses: [], history: [], predict: null };
}

export const runOver = (st: State) => st.week >= WEEKS.length;
/** The suite can be edited before the first week or after the last one. */
export const canEdit = (st: State) => st.week === 0 || runOver(st);

const order = (ids: TestId[]) => TESTS.map((t) => t.id).filter((id) => ids.includes(id));

function editSuite(st: State, suite: TestId[]): State {
  if (!canEdit(st)) return st;
  return { ...st, suite: order(suite), week: 0, log: [], guess: null, guesses: [] };
}

function play(st: State): State {
  if (runOver(st)) return st;
  const r = playWeek(st.suite, st.week);
  const log = [...st.log, r];
  const next = { ...st, week: st.week + 1, log, guesses: [...st.guesses, st.guess], guess: null };
  return runOver(next) ? { ...next, history: [...next.history, summarise(next.suite, log)] } : next;
}

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return { ...st, predict: a.value };
    case "guess": return runOver(st) ? st : { ...st, guess: a.value };
    case "toggle":
      return editSuite(st, st.suite.includes(a.test) ? st.suite.filter((t) => t !== a.test) : [...st.suite, a.test]);
    case "preset": return editSuite(st, a.suite);
    case "play": return play(st);
    case "playAll": { let s = st; while (!runOver(s)) s = play(s); return s; }
    case "restart": return { ...st, week: 0, log: [], guess: null, guesses: [] };
  }
}

const same = (a: TestId[], b: TestId[]) => a.length === b.length && a.every((x) => b.includes(x));

/** The top prediction is revealed once the starting suite has played all seven weeks. */
export const predictRevealed = (st: State) => st.history.some((r) => same(r.suite, START));

export function guessScore(st: State) {
  let made = 0, right = 0;
  st.log.forEach((w, i) => {
    const g = st.guesses[i];
    if (!g) return;
    made++;
    if ((g === "red") === w.red) right++;
  });
  return { made, right };
}

export function challenges(st: State) {
  const h = st.history;
  return [
    { id: "start", text: "Play all seven weeks with the starting suite.", done: predictRevealed(st) },
    { id: "smoke", text: "Break it: keep only the smoke test and play again. Watch coverage, then the bugs.", done: h.some((r) => same(r.suite, SMOKE_ONLY)) },
    { id: "better", text: "Find a suite at the same 92% line coverage that catches all four bugs with no false alarms.", done: h.some((r) => r.line === coverage(START).line && r.caught === BUG_COUNT && r.falseAlarms === 0) },
    { id: "exempt", text: "Add the tax-exempt test. Coverage reaches 100%. Did it catch anything this time?", done: h.some((r) => r.suite.includes("n4")) },
  ];
}
