// Purpose. After this, the reader can answer: "This class cannot even be created in a test. How much
// of it do I have to change before I have one?" Run it and see where it stops. Break that one
// dependency with a small edit, record what the class does, and do the rest with the test watching.
//
// The model: a payout class that uses five things from outside. The reader runs it on a test
// machine, where the bank refuses the login and the other four work. Any of the five can be passed
// in instead. The edit that passes in the fee table contains a slip, as an edit sometimes does. Made
// before the first test, it is recorded as today's behaviour. Made after it, the test goes red.
//
// Plain data + pure functions, so it can be tested without a browser.

export type Dep = "settings" | "fees" | "log" | "clock";
export const DEPS: Dep[] = ["settings", "fees", "log", "clock"];
export type Bank = "real" | "nothing" | "recorder";
/** Lines of the class that must be edited to pass this in from outside. */
export const LINES: Record<Dep | "bank", number> = { settings: 3, fees: 4, log: 3, clock: 3, bank: 2 };

/** Payouts in cents, before the fee. */
export const DUE = [12_000, 800, 90];
/** 1%, and at least 0.30. The slip drops the minimum. */
export const fee = (cents: number, slip: boolean) => (slip ? Math.floor(cents / 100) : Math.max(Math.floor(cents / 100), 30));
export const amounts = (slip: boolean) => DUE.map((c) => c - fee(c, slip));

export interface Line { ok: boolean; text: string }
export interface Run {
  stop: "login" | "transfer" | null;
  trace: Line[];
  /** What the recorder saw. Null when the run did not get that far. */
  sent: number[] | null;
  /** Compared with what an earlier green run recorded. */
  red: boolean;
}
export interface State {
  guess: "one" | "some" | "all" | null;
  bank: Bank;
  passed: Dep[];
  /** The fee edit was made and nobody has repaired it. */
  slip: boolean;
  /** Lines edited before and after the first green test. */
  blind: number;
  watched: number;
  recorded: number[] | null;
  last: Run | null;
  caught: boolean;
  shipped: boolean;
}
export const init = (): State => ({
  guess: null, bank: "real", passed: [], slip: false, blind: 0, watched: 0, recorded: null, last: null, caught: false, shipped: false,
});

export type Action =
  | { type: "guess"; value: State["guess"] }
  | { type: "bank"; value: Bank }
  | { type: "pass"; dep: Dep }
  | { type: "passAll" }
  | { type: "run" }
  | { type: "repair" }
  | { type: "ship" }
  | { type: "reset" };

export function execute(s: State): Run {
  const trace: Line[] = [];
  const given = (d: Dep, real: string) => trace.push({ ok: true, text: s.passed.includes(d) ? `${NAME[d]}: passed in by the test` : real });
  given("settings", "settings: not set here, defaults are used");
  given("fees", "fee table: a constant in the program");
  given("log", "logger: writes to the terminal");
  if (s.bank === "real") {
    trace.push({ ok: false, text: "bank login: refused, this machine has no key" });
    return { stop: "login", trace, sent: null, red: false };
  }
  trace.push({ ok: true, text: s.bank === "nothing" ? "bank: nothing passed in, the object is created" : "bank: a recorder, the object is created" });
  given("clock", "clock: today's date, only used in the log");
  if (s.bank === "nothing") {
    trace.push({ ok: false, text: "first transfer: there is no bank to call" });
    return { stop: "transfer", trace, sent: null, red: false };
  }
  const sent = amounts(s.slip);
  trace.push({ ok: true, text: `${sent.length} transfers recorded` });
  return { stop: null, trace, sent, red: s.recorded !== null && s.recorded.some((x, i) => x !== sent[i]) };
}
export const NAME: Record<Dep, string> = { settings: "settings", fees: "fee table", log: "logger", clock: "clock" };

function edit(s: State, lines: number, next: Partial<State>): State {
  return { ...s, ...next, last: null, ...(s.recorded ? { watched: s.watched + lines } : { blind: s.blind + lines }) };
}
const pass = (s: State, dep: Dep): State =>
  s.passed.includes(dep) ? s : edit(s, LINES[dep], { passed: [...s.passed, dep], slip: s.slip || dep === "fees" });

export function step(s: State, a: Action): State {
  if (a.type === "reset") return init();
  if (a.type === "guess") return { ...s, guess: a.value };
  if (s.shipped) return s;
  switch (a.type) {
    case "bank": {
      if (a.value === s.bank || (s.recorded && a.value !== "recorder")) return s;
      if (a.value === "real") return { ...s, bank: "real", blind: s.blind - LINES.bank, last: null };
      // Passing nothing and passing a recorder need the same edit to the class.
      return s.bank === "real" ? edit(s, LINES.bank, { bank: a.value }) : { ...s, bank: a.value, last: null };
    }
    case "pass": return pass(s, a.dep);
    case "passAll": {
      const t = DEPS.reduce(pass, s);
      return t.bank === "recorder" ? t : step(t, { type: "bank", value: "recorder" });
    }
    case "run": {
      const last = execute(s);
      return { ...s, last, recorded: s.recorded ?? last.sent, caught: s.caught || last.red };
    }
    case "repair": return s.last?.red ? edit(s, 1, { slip: false }) : s;
    case "ship": return s.last?.sent && !s.last.red ? { ...s, shipped: true } : s;
  }
}

/** What went wrong in production, in cents per run. Zero when the class pays what it paid before. */
export const overpaid = (s: State) => amounts(s.slip).reduce((x, y) => x + y, 0) - amounts(false).reduce((x, y) => x + y, 0);
export const money = (cents: number) => (cents / 100).toFixed(2);
