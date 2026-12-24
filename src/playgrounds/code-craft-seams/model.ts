// Purpose. After this, the reader can answer: "This function charges real cards and has no tests.
// How do I get a test around it before I change it?" Find the places where a test can decide what
// runs without editing the code there (seams), and take the ones that change the fewest untested
// lines. A test flag inside the function is cheap too, but it leaves the test blind.
//
// The model: renew() asks the clock, charges a card and sends an email. For each of the three the
// reader picks a way to get control. Then two test cases really run renew() with that wiring.
// Whatever was left alone reaches the real world, and each check says pass, fail or "cannot check".
// After that comes the change request, whose first version has a slip that one check can see.
//
// Plain data + pure functions, so it can be tested without a browser.

export type Dep = "clock" | "card" | "mail";
export type Move = "leave" | "flag" | "swap" | "arg" | "type";
export const DEPS: Dep[] = ["clock", "card", "mail"];
export const MOVES: Move[] = ["leave", "flag", "swap", "arg", "type"];
export type World = "dynamic" | "compiled";
export type Version = "old" | "slip" | "right";

/** Places that call renew() and would have to pass new arguments to a required parameter. */
export const CALLERS = 5;

/* ---------------- the function under test, really executed ---------------- */

export const TEST_DAY = 60; // 1 March, counted in days
const PERIOD = 30, RETRY = 3;
export const PRICE = 2900;
export interface Sub { status: "active" | "cancelled"; next: number; failures: number }
interface Wiring { now: () => number; charge: (cents: number) => boolean; send: (text: string) => void }

export function renew(sub: Sub, w: Wiring, version: Version): Sub {
  const today = w.now();
  if (today < sub.next) return sub;
  if (w.charge(PRICE)) {
    w.send("receipt");
    return { ...sub, next: today + PERIOD, failures: 0 };
  }
  if (version !== "old" && sub.failures < 2) {
    w.send("we will try again");
    return { ...sub, failures: sub.failures + 1, next: today + (version === "slip" ? PERIOD : RETRY) };
  }
  w.send("cancelled");
  return { ...sub, status: "cancelled" };
}

/* ---------------- getting control ---------------- */

export type Moves = Record<Dep, Move>;
/** Does this move keep the test away from the real thing? */
export const separated = (m: Move) => m !== "leave";
/** Can the test decide what comes back, and see what was sent? A flag can only pin the date. */
export const controlled = (d: Dep, m: Move) => m === "swap" || m === "arg" || m === "type" || (m === "flag" && d === "clock");

export interface Cost { lines: number; callers: number }
/** Existing, untested lines that must change before the first test can run. */
export function cost(moves: Moves): Cost {
  const has = (m: Move) => DEPS.filter((d) => moves[d] === m).length;
  const typed = has("type") > 0;
  const signature = has("arg") > 0 || typed ? 1 : 0;
  return { lines: has("flag") + has("arg") + has("type") + signature, callers: typed ? CALLERS : 0 };
}

/* ---------------- the test run ---------------- */

export interface Check { name: string; status: "pass" | "fail" | "blind"; detail: string }
export interface Run { version: Version; checks: Check[]; charged: number; mailed: number }

const day = (n: number) => {
  const d = new Date(Date.UTC(2026, 0, 1 + n));
  return `${d.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]}`;
};
export const dayName = (n: number) => day(n - 1);
/** The day the reader happens to run the test, when nothing pins the clock. */
const REAL_DAY = 200;
const BLIND: Record<Dep, string> = {
  clock: "the date depends on the day you run it",
  card: "the test cannot make the card decline",
  mail: "nothing recorded what was sent",
};

export function runTests(moves: Moves, version: Version): Run {
  let charged = 0, mailed = 0;
  const play = (accept: boolean) => {
    const sent: string[] = [], charges: number[] = [];
    const wiring: Wiring = {
      now: () => (separated(moves.clock) ? TEST_DAY : REAL_DAY),
      charge: (c) => {
        if (!separated(moves.card)) { charged++; return true; }
        if (!controlled("card", moves.card)) return true; // the flag skips the call
        charges.push(c);
        return accept;
      },
      send: (t) => {
        if (!separated(moves.mail)) mailed++;
        else if (controlled("mail", moves.mail)) sent.push(t);
      },
    };
    return { sub: renew({ status: "active", next: TEST_DAY, failures: 0 }, wiring, version), sent, charges };
  };
  const ok = play(true), no = play(false);
  const wantNew = version !== "old";
  const check = (name: string, needs: Dep[], got: string, want: string): Check => {
    const missing = needs.find((d) => !controlled(d, moves[d]));
    if (missing) return { name, status: "blind", detail: BLIND[missing] };
    return got === want ? { name, status: "pass", detail: got } : { name, status: "fail", detail: `expected ${want}, got ${got}` };
  };
  return {
    version, charged, mailed,
    checks: [
      check("Accepted: charged once", ["card"], ok.charges.map((c) => (c / 100).toFixed(2)).join(), "29.00"),
      check("Accepted: next charge date", ["clock"], dayName(ok.sub.next), dayName(TEST_DAY + PERIOD)),
      check("Declined: plan status", ["card"], no.sub.status, wantNew ? "active" : "cancelled"),
      check("Declined: next charge date", ["card", "clock"], dayName(no.sub.next), dayName(wantNew ? TEST_DAY + RETRY : TEST_DAY)),
      check("Declined: email", ["card", "mail"], no.sent.join(), wantNew ? "we will try again" : "cancelled"),
    ],
  };
}

/* ---------------- the session ---------------- */

export interface State {
  world: World;
  moves: Moves;
  version: Version;
  last: Run | null;
  runs: number;
  charged: number;
  mailed: number;
  shipped: boolean;
}
export const init = (): State => ({
  world: "dynamic", moves: { clock: "leave", card: "leave", mail: "leave" }, version: "old",
  last: null, runs: 0, charged: 0, mailed: 0, shipped: false,
});

export type Action =
  | { type: "world"; world: World }
  | { type: "move"; dep: Dep; move: Move }
  | { type: "run" }
  | { type: "change" }
  | { type: "correct" }
  | { type: "ship" }
  | { type: "reset" };

/** Safe: the last run touched nothing real and could make every check. */
export const safe = (s: State) => !!s.last && s.last.charged + s.last.mailed === 0 && s.last.checks.every((c) => c.status !== "blind");
export const caught = (s: State) => s.version === "slip" && !!s.last && s.last.checks.some((c) => c.status === "fail");

export function step(s: State, a: Action): State {
  if (a.type === "reset") return init();
  if (a.type === "world") {
    // A compiled program has already been linked to its libraries, so the test cannot swap them.
    const moves = { ...s.moves };
    if (a.world === "compiled") for (const d of DEPS) if (moves[d] === "swap") moves[d] = "leave";
    return { ...init(), world: a.world, moves };
  }
  if (s.shipped) return s;
  switch (a.type) {
    case "move":
      if (a.move === "swap" && s.world === "compiled") return s;
      return { ...s, moves: { ...s.moves, [a.dep]: a.move }, last: null };
    case "run": {
      const last = runTests(s.moves, s.version);
      return { ...s, last, runs: s.runs + 1, charged: s.charged + last.charged, mailed: s.mailed + last.mailed };
    }
    case "change":
      return s.version === "old" ? { ...s, version: "slip", last: null } : s;
    case "correct":
      return caught(s) ? { ...s, version: "right", last: null } : s;
    case "ship":
      return s.version === "old" ? s : { ...s, shipped: true };
  }
}

/** The fewest untested lines that still give a safe test where every check works. */
export function smallest(world: World): Cost {
  let best: Cost = { lines: Infinity, callers: Infinity };
  for (const clock of MOVES) for (const card of MOVES) for (const mail of MOVES) {
    const moves: Moves = { clock, card, mail };
    if (world === "compiled" && DEPS.some((d) => moves[d] === "swap")) continue;
    if (!DEPS.every((d) => separated(moves[d]) && controlled(d, moves[d]))) continue;
    const c = cost(moves);
    if (c.lines + c.callers < best.lines + best.callers) best = c;
  }
  return best;
}

/* ---------------- the code on screen ---------------- */

export interface CodeLine { text: string; mark: "" | "edited" | "new"; dep?: Dep }
const CALL: Record<Dep, (m: Move) => string> = {
  clock: (m) => `  const today = ${m === "flag" ? "TESTING ? TEST_DAY : clock.now()" : m === "arg" ? "now()" : m === "type" ? "deps.clock.now()" : "clock.now()"};`,
  card: (m) => `  const paid = ${m === "flag" ? "TESTING || cardGateway.charge(sub)" : m === "arg" ? "charge(sub)" : m === "type" ? "deps.cards.charge(sub)" : "cardGateway.charge(sub)"};`,
  mail: (m) => `  ${m === "flag" ? "if (!TESTING) mailer.send(sub, text)" : m === "arg" ? "send(sub, text)" : m === "type" ? "deps.mail.send(sub, text)" : "mailer.send(sub, text)"};`,
};
const ARG: Record<Dep, string> = { clock: "now = clock.now", card: "charge = cardGateway.charge", mail: "send = mailer.send" };

export function code(s: State): CodeLine[] {
  const params = ["sub", ...(DEPS.some((d) => s.moves[d] === "type") ? ["deps"] : []), ...DEPS.filter((d) => s.moves[d] === "arg").map((d) => ARG[d])];
  const call = (dep: Dep): CodeLine => ({ dep, text: CALL[dep](s.moves[dep]), mark: ["flag", "arg", "type"].includes(s.moves[dep]) ? "edited" : "" });
  const plain = (text: string, mark: CodeLine["mark"] = ""): CodeLine => ({ text, mark });
  const days = s.version === "slip" ? "PERIOD_DAYS" : "RETRY_DAYS";
  return [
    plain(`function renew(${params.join(", ")}) {`, params.length > 1 ? "edited" : ""),
    call("clock"),
    plain("  if (today < sub.next) return;"),
    call("card"),
    plain("  if (paid) {"),
    plain("    sub.next = today + PERIOD_DAYS;"),
    ...(s.version === "old" ? [] : [
      plain("  } else if (sub.failures < 2) {", "new"),
      plain("    sub.failures += 1;", "new"),
      plain(`    sub.next = today + ${days};`, "new"),
    ]),
    plain("  } else {"),
    plain('    sub.status = "cancelled";'),
    plain("  }"),
    plain("  const text = emailFor(sub);"),
    call("mail"),
    plain("}"),
  ];
}
