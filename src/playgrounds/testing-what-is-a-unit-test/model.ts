// Purpose. After this, the reader can answer: "Isolated from what? Which walls should a unit test
// have, and what does each wall cost me when I refactor?"
//
// The model: one payout service, three tests of what it pays, and one test of the fee schedule. The
// service is really executed. Two kinds of wall can be put up:
//   - around a class: the fee schedule or the reserve rule is replaced by a strict mock that accepts
//     only the calls the service made on the day the test was written
//   - around a test: each test gets its own payout store, in place of one table that all tests share
// The bank is outside the program, so a mock there stops real money from moving.
// Three things then happen to the suite: a refactoring that changes no payout, a rounding bug in the
// fee schedule, and a different test order.
//
// Amounts are in cents. The fee (2.9% + 30 cents, rounded half up) and the 10% reserve on a first
// payout are example rules.

export type Wall = "real" | "double";
export type Store = "shared" | "own";
export interface Setup { fees: Wall; reserve: Wall; bank: Wall; store: Store }
export type Part = keyof Setup;
export type EventId = "refactor" | "bug" | "order";
export const EVENTS: EventId[] = ["refactor", "bug", "order"];

export const PRESETS: { id: string; label: string; setup: Setup }[] = [
  { id: "classes", label: "Wall around every class", setup: { fees: "double", reserve: "double", bank: "double", store: "own" } },
  { id: "tests", label: "Wall around every test", setup: { fees: "real", reserve: "real", bank: "double", store: "own" } },
  { id: "none", label: "No walls", setup: { fees: "real", reserve: "real", bank: "real", store: "shared" } },
];

interface Fees { fee(cents: number): number; total(cents: number[]): number }
interface Reserve { hold(net: number, first: boolean): number }

const exact = (cents: number) => cents * 0.029 + 30;
/** The real fee schedule. The planted bug rounds down where the rule says half up. */
export function feeSchedule(buggy = false): Fees {
  const fee = (c: number) => (buggy ? Math.floor(exact(c) + 1e-9) : Math.round(exact(c)));
  return { fee, total: (cs) => cs.reduce((n, c) => n + fee(c), 0) };
}
const reserveRule: Reserve = { hold: (net, first) => (first ? Math.round(net * 0.1) : 0) };

const money = (c: number) => `$${(c / 100).toFixed(2)}`;

interface Case { name: string; merchant: string; payments: number[]; earlier: number; paid: number; fees: number[]; net: number; hold: number }
/** What each test sets up and expects. Fees, net and hold are what the mocks were told on day one. */
export const CASES: Case[] = [
  { name: "holds back 10% of a first payout", merchant: "m_1", payments: [10000, 2500], earlier: 0, fees: [320, 103], net: 12077, hold: 1208, paid: 10869 },
  { name: "holds nothing back on a later payout", merchant: "m_1", payments: [10000], earlier: 1, fees: [320], net: 9680, hold: 0, paid: 9680 },
  { name: "takes the fee on a $1.00 payment", merchant: "m_2", payments: [100], earlier: 0, fees: [33], net: 67, hold: 7, paid: 60 },
];
export const OWN_TEST = "fee schedule: rounds half a cent up";

export interface TestRun { name: string; of: "payout" | "fees"; ok: boolean; why: string }
export interface Run {
  setup: Setup; event: EventId | null; tests: TestRun[]; red: number;
  /** Cents that really left the bank account during this run. */
  sent: number;
}

/** Calls the tests spell out in advance, over all three payout tests. */
export const expectedCalls = (s: Setup) =>
  CASES.reduce((n, c) => n + (s.fees === "double" ? c.payments.length : 0) + (s.reserve === "double" ? 1 : 0), 0);

export function run(setup: Setup, event: EventId | null): Run {
  const table = new Map<string, number>(); // the shared payouts table, emptied before the run
  let sent = 0;
  const one = (c: Case): TestRun => {
    const store = setup.store === "shared" ? table : new Map<string, number>();
    const mockFees: Fees = {
      fee: (cents) => {
        const i = c.payments.indexOf(cents);
        if (i < 0) throw new Error(`mock fees: unexpected call fee(${money(cents)})`);
        return c.fees[i];
      },
      total: () => { throw new Error("mock fees: unexpected call total(payments), it expected fee(payment)"); },
    };
    const mockReserve: Reserve = {
      hold: (net, first) => {
        if (net !== c.net || first !== !c.earlier) throw new Error(`mock reserve: expected hold(${money(c.net)}, first: ${!c.earlier}), got hold(${money(net)}, first: ${first})`);
        return c.hold;
      },
    };
    const fees = setup.fees === "double" ? mockFees : feeSchedule(event === "bug");
    const reserve = setup.reserve === "double" ? mockReserve : reserveRule;
    if (c.earlier) store.set(c.merchant, (store.get(c.merchant) ?? 0) + c.earlier);
    try {
      // the payout service
      const gross = c.payments.reduce((n, p) => n + p, 0);
      const fee = event === "refactor" ? fees.total(c.payments) : c.payments.reduce((n, p) => n + fees.fee(p), 0);
      const net = gross - fee;
      const paid = net - reserve.hold(net, !store.get(c.merchant));
      if (setup.bank === "real") sent += paid;
      store.set(c.merchant, (store.get(c.merchant) ?? 0) + 1);
      return { name: c.name, of: "payout", ok: paid === c.paid, why: paid === c.paid ? `paid ${money(paid)}` : `paid ${money(paid)}, expected ${money(c.paid)}` };
    } catch (e) {
      return { name: c.name, of: "payout", ok: false, why: (e as Error).message };
    }
  };
  const order = event === "order" ? [1, 0, 2] : [0, 1, 2];
  const tests = order.map((i) => one(CASES[i]));
  const own = feeSchedule(event === "bug").fee(2500);
  tests.push({ name: OWN_TEST, of: "fees", ok: own === 103, why: own === 103 ? "fee on $25.00 is $1.03" : `fee on $25.00 is ${money(own)}, expected $1.03` });
  return { setup: { ...setup }, event, tests, red: tests.filter((t) => !t.ok).length, sent };
}

/** One line on what a run means. */
export function reading(r: Run): string {
  const payoutRed = r.tests.filter((t) => t.of === "payout" && !t.ok).length;
  switch (r.event) {
    case null: return "Everything is green on today's code.";
    case "refactor": return payoutRed
      ? `Every payout is still correct to the cent, and ${payoutRed} tests are red. Their mocks were told that the service calls fee(payment), and it no longer does.`
      : "Every payout is the same, and so is every result. These tests never mention how the fee is fetched, so there is nothing to edit.";
    case "bug": return payoutRed
      ? `The bug is caught, and ${r.red} tests are red for one fault. The fee schedule's own test names the place. The payout tests show that merchants were paid wrongly.`
      : "The bug is caught by exactly one test, and that test names the place. This is what a wall around each class is good at. The payout tests stay green, because their mock still gives the old fee.";
    case "order": return payoutRed
      ? "The code did not change. The later-payout test ran first and left a row for m_1 in the shared table, so the first payout no longer looks like a first one."
      : "Same results in any order. Each test starts with its own store, so no test can see what another one left.";
  }
}

export type Predict = "classes" | "tests" | "both" | "neither";
export const PREDICT_ANSWER: Predict = "classes";
export interface State { setup: Setup; last: Run; history: Run[]; predict: Predict | null }
export type Action =
  | { type: "set"; part: Part; value: Wall | Store }
  | { type: "preset"; setup: Setup }
  | { type: "event"; event: EventId }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({ setup: { ...PRESETS[0].setup }, last: run(PRESETS[0].setup, null), history: [], predict: null });
export const same = (a: Setup, b: Setup) => a.fees === b.fees && a.reserve === b.reserve && a.bank === b.bank && a.store === b.store;

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return { ...st, predict: a.value };
    case "set": case "preset": {
      const setup = a.type === "set" ? ({ ...st.setup, [a.part]: a.value } as Setup) : { ...a.setup };
      return { ...st, setup, last: run(setup, null) };
    }
    case "event": {
      const r = run(st.setup, a.event);
      return { ...st, last: r, history: [...st.history.filter((h) => !(h.event === r.event && same(h.setup, r.setup))), r] };
    }
  }
}

const refactors = (st: State, fees: Wall) => st.history.find((r) => r.event === "refactor" && r.setup.fees === fees) ?? null;
export const compared = (st: State) => ({ mocked: refactors(st, "double"), real: refactors(st, "real") });
export const predictRevealed = (st: State) => { const c = compared(st); return !!c.mocked && !!c.real; };

/** One row per setup the reader has tried, newest last. */
export function board(st: State): { setup: Setup; red: Record<EventId, number | null>; sent: number }[] {
  const rows: ReturnType<typeof board> = [];
  for (const r of st.history) {
    let row = rows.find((x) => same(x.setup, r.setup));
    if (!row) rows.push((row = { setup: r.setup, red: { refactor: null, bug: null, order: null }, sent: 0 }));
    row.red[r.event!] = r.red;
    row.sent += r.sent;
  }
  return rows;
}
/** The challenge: only the bug turns tests red, and no money moves. */
export const solved = (st: State) => board(st).some((r) => r.red.refactor === 0 && r.red.order === 0 && (r.red.bug ?? 0) > 0 && r.sent === 0);
export const nameOf = (s: Setup) => PRESETS.find((p) => same(p.setup, s))?.label ?? "Your own mix";
