// Purpose. After this, the reader can answer: "Why should a test perform one action, and what does
// a red test with several actions keep from me?"
//
// The model: a real Invoice class with four behaviours (due date, part payment, final payment,
// refund), each with a bug that can be switched on. Three suites check the same four behaviours:
//   long     one test, four act/assert pairs in a row; it stops at the first failed check
//   soft     the same long test, but a failed check does not stop it
//   focused  four tests, each arranging its own invoice and performing one action
// Every suite really runs the code. The reader ships bugs, runs CI, opens what the report names,
// fixes it, and runs CI again until it is green.
//
// Declared, not measured: a CI run takes CI_MINUTES, and opening code that is not broken costs
// LOOK_MINUTES.

export type Behaviour = "due" | "part" | "settle" | "refund";
export const BEHAVIOURS: Behaviour[] = ["due", "part", "settle", "refund"];
export type Mode = "long" | "soft" | "focused";
export const MODES: Mode[] = ["long", "soft", "focused"];
export const CI_MINUTES = 8;
export const LOOK_MINUTES = 10;

export const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export const INFO: Record<Behaviour, { name: string; act: string; check: string; bug: string; testName: string }> = {
  due: {
    name: "Due date", act: "invoice.issue(day 0)", check: "due on day 30",
    bug: "issue() sets the due date 14 days out", testName: "a new invoice is due in 30 days",
  },
  part: {
    name: "Part payment", act: "invoice.pay($40.50)", check: "$59.50 left to pay",
    bug: "pay() drops the cents of a payment", testName: "a part payment lowers the balance",
  },
  settle: {
    name: "Final payment", act: "invoice.pay(the rest)", check: "status is paid",
    bug: "pay() waits for a balance below zero", testName: "paying the balance settles the invoice",
  },
  refund: {
    name: "Refund", act: "invoice.refund()", check: "credit note for $100.00",
    bug: "refund() writes an empty credit note", testName: "a refund writes a credit note",
  },
};

// ---------------------------------------------------------------- the code under test

type Status = "draft" | "open" | "paid" | "refunded";

export class Invoice {
  status: Status = "draft";
  dueDay = 0;
  balance: number;
  creditNote = 0;
  readonly total: number;
  private bugs: ReadonlySet<Behaviour>;
  constructor(total: number, bugs: ReadonlySet<Behaviour>, start?: { status: Status; balance: number }) {
    this.total = total;
    this.bugs = bugs;
    this.balance = start?.balance ?? total;
    if (start) this.status = start.status;
  }
  issue(day: number) {
    this.dueDay = day + (this.bugs.has("due") ? 14 : 30);
    this.status = "open";
  }
  pay(cents: number) {
    if (this.status !== "open") throw new Error(`cannot pay a ${this.status} invoice`);
    this.balance -= this.bugs.has("part") ? Math.floor(cents / 100) * 100 : cents;
    if (this.bugs.has("settle") ? this.balance < 0 : this.balance <= 0) this.status = "paid";
  }
  refund() {
    if (this.status !== "paid") throw new Error(`cannot refund an ${this.status} invoice`);
    this.creditNote = this.bugs.has("refund") ? 0 : this.total;
    this.status = "refunded";
  }
}

const TOTAL = 100_00;

/** One action and its check. Returns a failure message, or null. */
const ACTS: Record<Behaviour, { act: (i: Invoice) => void; check: (i: Invoice) => string | null }> = {
  due: { act: (i) => i.issue(0), check: (i) => (i.dueDay === 30 ? null : `due on day ${i.dueDay}, want day 30`) },
  part: { act: (i) => i.pay(40_50), check: (i) => (i.balance === 59_50 ? null : `balance ${money(i.balance)}, want $59.50`) },
  settle: { act: (i) => i.pay(59_50), check: (i) => (i.status === "paid" ? null : `status ${i.status} with ${money(i.balance)} left, want paid`) },
  refund: { act: (i) => i.refund(), check: (i) => (i.creditNote === TOTAL ? null : `credit note ${money(i.creditNote)}, want $100.00`) },
};

// ---------------------------------------------------------------- the three suites

export type Result = "pass" | "fail" | "error" | "not-run";
export interface Line { behaviour: Behaviour; result: Result; message: string | null }

function runLong(bugs: ReadonlySet<Behaviour>, soft: boolean): Line[] {
  const inv = new Invoice(TOTAL, bugs);
  let stopped = false;
  return BEHAVIOURS.map((b): Line => {
    if (stopped) return { behaviour: b, result: "not-run", message: null };
    try {
      ACTS[b].act(inv);
    } catch (e) {
      stopped = true; // an exception ends the test even when failed checks do not
      return { behaviour: b, result: "error", message: (e as Error).message };
    }
    const m = ACTS[b].check(inv);
    if (m === null) return { behaviour: b, result: "pass", message: null };
    if (!soft) stopped = true;
    return { behaviour: b, result: "fail", message: m };
  });
}

/** Each focused test builds the invoice it needs, so no test depends on an earlier action. */
function runFocused(bugs: ReadonlySet<Behaviour>): Line[] {
  const arrange: Record<Behaviour, () => Invoice> = {
    due: () => new Invoice(TOTAL, bugs),
    part: () => new Invoice(TOTAL, bugs, { status: "open", balance: TOTAL }),
    settle: () => new Invoice(TOTAL, bugs, { status: "open", balance: 60_00 }),
    refund: () => new Invoice(TOTAL, bugs, { status: "paid", balance: 0 }),
  };
  return BEHAVIOURS.map((b): Line => {
    const inv = arrange[b]();
    if (b === "settle") inv.pay(60_00); else ACTS[b].act(inv);
    const m = ACTS[b].check(inv);
    return { behaviour: b, result: m === null ? "pass" : "fail", message: m };
  });
}

export function runSuite(mode: Mode, bugs: Iterable<Behaviour>): Line[] {
  const set = new Set(bugs);
  return mode === "focused" ? runFocused(set) : runLong(set, mode === "soft");
}

export const isRed = (l: Line) => l.result === "fail" || l.result === "error";

/** Does a red line point at a real bug in its own behaviour? It does only if the same message
 *  appears with every other bug fixed. Otherwise it is damage from an earlier step. */
export function pointsAtBug(mode: Mode, line: Line, bugs: Behaviour[]): boolean {
  if (!isRed(line) || !bugs.includes(line.behaviour)) return false;
  const alone = runSuite(mode, [line.behaviour]).find((l) => l.behaviour === line.behaviour)!;
  return alone.result === line.result && (alone.message === line.message || line.result === "fail");
}

// ---------------------------------------------------------------- state

export interface Look { behaviour: Behaviour; found: boolean }
export interface RunRecord { mode: Mode; shipped: number; ciRuns: number; wasted: number; hiddenFirst: number; minutes: number }

export interface State {
  mode: Mode;
  /** Bugs the reader ships in this merge. */
  planted: Behaviour[];
  /** Bugs still in the code. */
  open: Behaviour[];
  ciRuns: number;
  /** Red lines the first CI run left unreported because the test had stopped. */
  hiddenFirst: number;
  report: Line[] | null;
  looks: Look[];
  wasted: number;
  green: boolean;
  history: RunRecord[];
  predict: Predict | null;
}
export type Predict = "2" | "3" | "4";
export const DEFAULT_BUGS: Behaviour[] = ["due", "part", "refund"];
export const PREDICT_ANSWER: Predict = "4";

export type Action =
  | { type: "mode"; mode: Mode }
  | { type: "bug"; behaviour: Behaviour }
  | { type: "ci" }
  | { type: "open"; behaviour: Behaviour }
  | { type: "again" }
  | { type: "finish" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

function fresh(st: State, over: Partial<State> = {}): State {
  const planted = over.planted ?? st.planted;
  return { ...st, ...over, planted, open: [...planted], ciRuns: 0, hiddenFirst: 0, report: null, looks: [], wasted: 0, green: false };
}

export function init(): State {
  return {
    mode: "long", planted: [...DEFAULT_BUGS], open: [...DEFAULT_BUGS], ciRuns: 0, hiddenFirst: 0,
    report: null, looks: [], wasted: 0, green: false, history: [], predict: null,
  };
}

/** Red lines the reader has not opened yet. CI can run again once there are none. */
export const pending = (st: State): Line[] =>
  (st.report ?? []).filter((l) => isRed(l) && !st.looks.some((k) => k.behaviour === l.behaviour));

export const canRunCi = (st: State) => !st.green && pending(st).length === 0;

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return { ...st, predict: a.value };
    case "mode": return fresh(st, { mode: a.mode });
    case "again": return fresh(st);
    case "bug": {
      const has = st.planted.includes(a.behaviour);
      return fresh(st, { planted: BEHAVIOURS.filter((b) => (b === a.behaviour ? !has : st.planted.includes(b))) });
    }
    case "ci": {
      if (!canRunCi(st)) return st;
      const report = runSuite(st.mode, st.open);
      const ciRuns = st.ciRuns + 1;
      const green = !report.some(isRed);
      const hiddenFirst = st.ciRuns === 0
        ? report.filter((l) => l.result === "not-run" && st.open.includes(l.behaviour)).length
        : st.hiddenFirst;
      const next: State = { ...st, report, ciRuns, green, hiddenFirst, looks: [] };
      if (!green) return next;
      const rec: RunRecord = {
        mode: st.mode, shipped: st.planted.length, ciRuns, wasted: st.wasted, hiddenFirst,
        minutes: ciRuns * CI_MINUTES + st.wasted * LOOK_MINUTES,
      };
      return { ...next, history: [...st.history, rec] };
    }
    case "open": {
      const line = pending(st).find((l) => l.behaviour === a.behaviour);
      if (!line) return st;
      const found = pointsAtBug(st.mode, line, st.open);
      return {
        ...st,
        looks: [...st.looks, { behaviour: a.behaviour, found }],
        open: found ? st.open.filter((b) => b !== a.behaviour) : st.open,
        wasted: st.wasted + (found ? 0 : 1),
      };
    }
    case "finish": {
      let s = st;
      for (let guard = 0; !s.green && guard < 20; guard++) {
        for (const l of pending(s)) s = step(s, { type: "open", behaviour: l.behaviour });
        s = step(s, { type: "ci" });
      }
      return s;
    }
  }
}

/** Latest finished run of each suite for the same number of bugs as the newest run. */
export function comparable(st: State): RunRecord[] {
  const last = st.history[st.history.length - 1];
  if (!last) return [];
  return MODES.flatMap((m) => {
    const r = [...st.history].reverse().find((h) => h.mode === m && h.shipped === last.shipped);
    return r ? [r] : [];
  });
}

export const predictRevealed = (st: State) => st.history.some((h) => h.mode === "long" && h.shipped === 3);
