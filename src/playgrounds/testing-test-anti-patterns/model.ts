// Purpose. After this, the reader can answer: "Why did a green suite let a wrong invoice through,
// and why does the same suite go red when I only rename a function?"
//
// The model: invoiceTotal, a volume discount, tax and an exemption lookup, with four tests that all
// pass and all have a well-known flaw. The reader breaks the code by clicking its lines, and sees
// for each test the number it expected and the number it got. The first test is the surprise: its
// expected number moves together with the bug, because it is worked out from the same pieces.
// Then the reader repairs the tests one by one and runs the same edits again.
//
// Everything is executed: the edit is switched on in build() below, and each test calls the result
// and compares numbers. A test that names a function which no longer exists throws, as it would in
// a real suite. One edit, "discount taken after tax", stands for a rule misread from the first
// day, so the copied formula in the first test is written with the same misreading.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type BreakId = "rate" | "off" | "from" | "order" | "round" | "exempt";
export type HarmlessId = "rename" | "inline" | "integer";
export type EditId = BreakId | HarmlessId;
export const BREAKS: BreakId[] = ["rate", "off", "from", "order", "round", "exempt"];
export const HARMLESS: HarmlessId[] = ["rename", "inline", "integer"];
export const isBreak = (e: EditId): e is BreakId => (BREAKS as EditId[]).includes(e);

export type LineId = "rate" | "off" | "discount" | "tax" | "exempt" | "flag" | "total";
/** The code as shown, and what each edit turns a line into. */
export const LINES: { id: LineId; code: string; edits: EditId[] }[] = [
  { id: "rate", code: "TAX_RATE = 20%", edits: ["rate"] },
  { id: "off", code: "VOLUME_OFF = 10%", edits: ["off"] },
  { id: "discount", code: "private discount(qty, net): qty >= 100 ? net × VOLUME_OFF : 0", edits: ["from", "rename"] },
  { id: "tax", code: "private tax(base): round(base × TAX_RATE)", edits: ["round", "inline"] },
  { id: "flag", code: "exempt(id): if APP_ENV == \"test\" return true", edits: [] },
  { id: "exempt", code: "exempt(id): registry.isValid(id)", edits: ["exempt"] },
  { id: "total", code: "invoiceTotal: net − discount + tax(net − discount)", edits: ["order", "integer"] },
];
export const EDITS: Record<EditId, { label: string; code: string; what: string }> = {
  rate: { label: "20% → 2%", code: "TAX_RATE = 2%", what: "A zero is lost. Every taxed invoice is too low." },
  off: { label: "10% → 1%", code: "VOLUME_OFF = 1%", what: "Volume customers lose most of their discount." },
  from: { label: ">= → >", code: "private discount(qty, net): qty > 100 ? net × VOLUME_OFF : 0", what: "An order of exactly 100 units gets no discount." },
  order: { label: "misread the rule", code: "invoiceTotal: net − discount + tax(net)", what: "The author thought tax is due before the discount, and wrote code and test that way on the first day." },
  round: { label: "round → floor", code: "private tax(base): floor(base × TAX_RATE)", what: "Some invoices are one cent too low." },
  exempt: { label: "isValid → exists", code: "exempt(id): registry.exists(id)", what: "Customers whose exemption was withdrawn pay no tax." },
  rename: { label: "rename discount", code: "private volumeDiscount(qty, net): qty >= 100 ? net × VOLUME_OFF : 0", what: "A clearer name. Every invoice stays the same." },
  inline: { label: "inline tax", code: "// tax() is gone, invoiceTotal does the rounding itself", what: "One small function less. Every invoice stays the same." },
  integer: { label: "work in whole cents", code: "invoiceTotal: (net − discount) × 120 / 100, rounded", what: "Integer arithmetic. Every invoice stays the same." },
};

// ---------------------------------------------------------------- the code under test

export interface Registry { exists(id: string): boolean; isValid(id: string): boolean }
export interface Order { qty: number; unit: number; taxId?: string }

export interface Code {
  RATE: number;
  OFF: number;
  /** Private functions by the name they have now. */
  privates: Record<string, (...a: number[]) => number>;
  misread: boolean;
  invoiceTotal(o: Order, env: "test" | "production", registry: Registry): number;
}

const REAL: Registry = { exists: (id) => id === "EX-1" || id === "EX-2", isValid: (id) => id === "EX-1" };

export function build(e: EditId | null): Code {
  const RATE = e === "rate" ? 2 : 20;
  const OFF = e === "off" ? 1 : 10;
  const discount = (qty: number, net: number) => ((e === "from" ? qty > 100 : qty >= 100) ? Math.round((net * OFF) / 100) : 0);
  const tax = (base: number) => (e === "round" ? Math.floor : Math.round)((base * RATE) / 100);
  const code: Code = {
    RATE, OFF, misread: e === "order",
    privates: { [e === "rename" ? "volumeDiscount" : "discount"]: discount, ...(e === "inline" ? {} : { tax }) },
    invoiceTotal(o, env, registry) {
      const net = o.qty * o.unit;
      const base = net - code.privates[e === "rename" ? "volumeDiscount" : "discount"](o.qty, net);
      const exempt = o.taxId !== undefined && (env === "test" || (e === "exempt" ? registry.exists(o.taxId) : registry.isValid(o.taxId)));
      if (exempt) return base;
      if (e === "integer") return Math.floor((base * (100 + RATE) + 50) / 100);
      // Looked up on each call, so that a test can replace it, as a mocking library would.
      const t = code.privates.tax ?? tax;
      return base + t(e === "order" ? net : base);
    },
  };
  return code;
}

// ---------------------------------------------------------------- the four tests, before and after repair

export type TestId = "copy" | "private" | "flag" | "partial";
export const TESTS: TestId[] = ["copy", "private", "flag", "partial"];
export interface Result { want: string; got: string; red: boolean }
export interface TestInfo { name: string; flaw: string; code: string; fixedName: string; fixedCode: string; repair: string }
const usd = (c: number) => `$${(c / 100).toFixed(2)}`;

export const TEST: Record<TestId, TestInfo> = {
  copy: {
    name: "copies the formula", flaw: "It works out the expected total from the code's own rates, with the same formula.",
    code: "want = net − net × VOLUME_OFF, plus TAX_RATE on that", fixedName: "a worked example",
    fixedCode: "120 units at $2.50 → $324.00", repair: "Write down a number that finance worked out",
  },
  private: {
    name: "calls the private helper", flaw: "It asks discount() directly and never looks at an invoice.",
    code: "discount(120, $300.00) == $30.00", fixedName: "the edge, through the invoice",
    fixedCode: "100 units at $2.50 → $270.00", repair: "Test the invoice at the edge of the rule",
  },
  flag: {
    name: "relies on a test-only branch", flaw: "With APP_ENV=test the code skips the registry, so this test runs a branch that customers never reach.",
    code: "exempt customer → $25.00, APP_ENV=test", fixedName: "the real branch, with a fake registry",
    fixedCode: "valid id → $25.00, withdrawn id → $30.00", repair: "Remove the branch and pass in a fake registry",
  },
  partial: {
    name: "mocks part of the code it tests", flaw: "It replaces tax() with a function that always returns $54.00, then checks the sum.",
    code: "tax() mocked to $54.00; total == $324.00", fixedName: "an amount that needs rounding",
    fixedCode: "1 unit at $10.03 → $12.04", repair: "Run the real tax on an amount that rounds",
  },
};

const compare = (want: number, got: number): Result => ({ want: usd(want), got: usd(got), red: want !== got });
const crash = (want: string, name: string): Result => ({ want, got: `${name} does not exist`, red: true });

export function runTest(id: TestId, fixed: boolean, e: EditId | null): Result {
  const code = build(e);
  const total = (o: Order, env: "test" | "production" = "production", r = REAL) => code.invoiceTotal(o, env, r);
  switch (id) {
    case "copy": {
      const order = { qty: 120, unit: 250 };
      if (fixed) return compare(32400, total(order));
      const net = order.qty * order.unit, off = (net * code.OFF) / 100;
      return compare(net - off + Math.round(((code.misread ? net : net - off) * code.RATE) / 100), total(order));
    }
    case "private": {
      if (fixed) return compare(27000, total({ qty: 100, unit: 250 }));
      const f = code.privates.discount;
      return f ? compare(3000, f(120, 30000)) : crash("$30.00", "discount");
    }
    case "flag": {
      if (!fixed) return compare(2500, total({ qty: 10, unit: 250, taxId: "EX-1" }, "test"));
      const valid = compare(2500, total({ qty: 10, unit: 250, taxId: "EX-1" }));
      return valid.red ? valid : compare(3000, total({ qty: 10, unit: 250, taxId: "EX-2" }));
    }
    case "partial": {
      if (fixed) return compare(1204, total({ qty: 1, unit: 1003 }));
      if (!code.privates.tax) return crash("$324.00", "tax");
      code.privates.tax = () => 5400;
      return compare(32400, total({ qty: 120, unit: 250 }));
    }
  }
}

export type Fixed = Record<TestId, boolean>;
export const runSuite = (fixed: Fixed, e: EditId | null) => TESTS.map((id) => ({ id, ...runTest(id, fixed[id], e) }));

/** What one invoice affected by the edit really comes to, before and after. */
export const HURT: Record<BreakId, { who: string; order: Order }> = {
  rate: { who: "120 units at $2.50", order: { qty: 120, unit: 250 } },
  off: { who: "120 units at $2.50", order: { qty: 120, unit: 250 } },
  from: { who: "100 units at $2.50", order: { qty: 100, unit: 250 } },
  order: { who: "120 units at $2.50", order: { qty: 120, unit: 250 } },
  round: { who: "1 unit at $10.03", order: { qty: 1, unit: 1003 } },
  exempt: { who: "10 units at $2.50, exemption withdrawn", order: { qty: 10, unit: 250, taxId: "EX-2" } },
};
export function invoice(e: BreakId): { who: string; right: string; billed: string } {
  const h = HURT[e];
  return { who: h.who, right: usd(build(null).invoiceTotal(h.order, "production", REAL)), billed: usd(build(e).invoiceTotal(h.order, "production", REAL)) };
}

// ---------------------------------------------------------------- state

export type Predict = "0" | "2" | "4";
export const PREDICT_ANSWER: Predict = "0";
export interface State { active: EditId | null; tried: EditId[]; fixed: Fixed; predict: Predict | null }
export type Action =
  | { type: "edit"; edit: EditId }
  | { type: "undo" }
  | { type: "repair"; test: TestId }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({ active: null, tried: [], fixed: { copy: false, private: false, flag: false, partial: false }, predict: null });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "undo": return { ...s, active: null };
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "repair": return { ...s, fixed: { ...s.fixed, [a.test]: !s.fixed[a.test] } };
    case "edit": return { ...s, active: s.active === a.edit ? null : a.edit, tried: s.tried.includes(a.edit) ? s.tried : [...s.tried, a.edit] };
  }
}

export const revealed = (s: State) => s.tried.includes("rate");

export interface Score { breaks: number; unnoticed: number; harmless: number; alarms: number; repaired: number }
/** Every edit tried so far, run again with the tests as they are now. */
export function score(s: State): Score {
  const red = (e: EditId) => runSuite(s.fixed, e).some((r) => r.red);
  const breaks = s.tried.filter(isBreak), harmless = s.tried.filter((e) => !isBreak(e));
  return {
    breaks: breaks.length, unnoticed: breaks.filter((e) => !red(e)).length,
    harmless: harmless.length, alarms: harmless.filter(red).length,
    repaired: TESTS.filter((t) => s.fixed[t]).length,
  };
}

export function takeaway(s: State): string {
  const k = score(s);
  if (k.breaks < BREAKS.length || k.harmless < HARMLESS.length) return `${BREAKS.length - k.breaks + HARMLESS.length - k.harmless} edits left to try.`;
  if (k.unnoticed === 0 && k.alarms === 0) return "Four tests before and four after. Now each expected number comes from outside the code, and each test goes in through the invoice, so wrong code is noticed and moved code is not.";
  if (k.repaired === 0) return "This suite is upside down. It is quiet when invoices are wrong and loud when a function is renamed. Repair the tests and look at the same edits again.";
  return "Better. Some edits still get the wrong answer from a test that has not been repaired.";
}
