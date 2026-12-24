// Purpose. After this, the reader can answer: "Which database should my tests run against, how do I
// keep the tests from disturbing each other, and which bugs does each way of doing that hide?"
//
// The model: a very small database with two engines, and a refund service that is really executed
// against it.
//   - "memory" stands for SQLite in memory with its default settings: the length in varchar(80) is
//     ignored, foreign keys are not checked, and there is one connection
//   - "postgres": lengths and foreign keys are checked, a foreign key marked DEFERRABLE INITIALLY
//     DEFERRED is checked at commit, other connections see only committed rows, and a row lock is
//     held until the transaction ends
// Five tests cover the service. Each has a matching bug. A bug is caught when its test passes on the
// correct service and fails on the buggy one. A test that fails on the correct service is a false alarm.
//
// The seconds are declared, not measured.

export type Engine = "memory" | "postgres";
export type Isolation = "none" | "rollback" | "clean" | "schema";
export interface Config { engine: Engine; isolation: Isolation; workers: 1 | 4 }
export type BugId = "note" | "payment" | "ledger" | "commit" | "race";
export const BUGS: { id: BugId; test: string; bug: string }[] = [
  { id: "note", test: "saves a refund with a long note", bug: "A 200-character note goes into a varchar(80) column" },
  { id: "payment", test: "saves a refund for its payment", bug: "The order id is written where the payment id belongs" },
  { id: "ledger", test: "saves a refund with its ledger entry", bug: "The ledger entry that the refund points at is never written" },
  { id: "commit", test: "a saved refund can be read back", bug: "The transaction is never committed" },
  { id: "race", test: "two clicks at once refund once", bug: "The payment row is not locked before the check" },
];

// ---------------------------------------------------------------- the small database

interface Row { table: "payments" | "refunds" | "ledger"; id: string; note?: string; payment?: string; entry?: string }
class DbError extends Error {}
class Db {
  rows: Row[] = [];
  locks = new Map<string, Conn>();
  engine: Engine;
  constructor(engine: Engine) { this.engine = engine; }
}
class Conn {
  private own: Row[] = [];
  private depth = 0;
  private db: Db;
  constructor(db: Db) { this.db = db; }
  begin() { this.depth++; }
  all(table: Row["table"]) { return [...this.db.rows, ...this.own].filter((r) => r.table === table); }
  insert(r: Row) {
    if (this.db.engine === "postgres") {
      if (this.all(r.table).some((x) => x.id === r.id)) throw new DbError(`duplicate key in ${r.table}`);
      if ((r.note ?? "").length > 80) throw new DbError("value too long for type character varying(80)");
      if (r.payment !== undefined && !this.all("payments").some((p) => p.id === r.payment)) throw new DbError("foreign key violation, no such payment");
    }
    this.own.push(r);
    if (!this.depth) this.write();
  }
  /** SELECT ... FOR UPDATE. False means another connection holds the row, so the caller waits. */
  lock(id: string) {
    const holder = this.db.locks.get(id);
    if (holder && holder !== this) return false;
    this.db.locks.set(id, this);
    return true;
  }
  /** Inside an outer transaction this only releases a savepoint. Nothing is checked or published. */
  commit() { if (--this.depth === 0) this.write(); }
  private write() {
    if (this.db.engine === "postgres") {
      const missing = this.own.find((r) => r.entry !== undefined && !this.all("ledger").some((l) => l.id === r.entry));
      if (missing) { this.rollback(); throw new DbError("foreign key violation at commit, no such ledger entry"); }
    }
    this.db.rows.push(...this.own);
    this.end();
  }
  rollback() { this.end(); }
  private end() {
    this.own = []; this.depth = 0;
    for (const [k, c] of this.db.locks) if (c === this) this.db.locks.delete(k);
  }
  /** Empties every table. Used by the tests, outside any transaction. */
  clean() { this.db.rows = []; }
}

// ---------------------------------------------------------------- the refund service and its tests

const LONG = "Customer reports that the parcel arrived damaged and asks for the full amount back. ".repeat(3).slice(0, 200);

type Steps = Generator<void, void, void>;
/** One refund request. Yields after each statement, so another connection can run in between. */
function* refund(conn: Conn, payment: string, call: number, bug: BugId | null): Steps {
  conn.begin();
  if (bug !== "race") while (!conn.lock(payment)) yield;
  const done = conn.all("refunds").some((r) => r.payment === payment);
  yield;
  if (done) { conn.commit(); return; }
  const entry = `entry-${payment}-${call}`;
  if (bug !== "ledger") conn.insert({ table: "ledger", id: entry });
  conn.insert({ table: "refunds", id: `refund-${payment}-${call}`, note: bug === "note" ? LONG : LONG.slice(0, 80), payment: bug === "payment" ? "order-7" : payment, entry });
  yield;
  if (bug !== "commit") conn.commit();
}

interface Outcome { ok: boolean; why: string }
/** One test: arrange a payment, refund it, then expect exactly one refund row. */
function* runTest(db: Db, cfg: Config, id: BugId, bug: BugId | null, out: { r?: Outcome }): Steps {
  const wrapped = cfg.engine === "postgres" && cfg.isolation === "rollback";
  const single = cfg.engine === "memory" || wrapped;
  const test = new Conn(db);
  try {
    if (cfg.engine === "postgres" && (cfg.isolation === "clean" || cfg.isolation === "schema")) { test.clean(); yield; }
    if (wrapped) test.begin();
    const payment = `payment-${id}`;
    test.insert({ table: "payments", id: payment });
    yield;
    const conns = (id === "race" ? [0, 1] : [0]).map(() => (single ? test : new Conn(db)));
    const calls = conns.map((c, i) => refund(c, payment, i, bug));
    if (single) for (const c of calls) yield* c;
    else {
      const left = new Set(calls);
      while (left.size) { for (const c of [...left]) if (c.next().done) left.delete(c); yield; }
      conns.forEach((c) => c.rollback()); // the pool closes what the service left open
    }
    const found = test.all("refunds").length;
    out.r = { ok: found === 1, why: `expected 1 refund, found ${found}` };
  } catch (e) {
    if (!(e instanceof DbError)) throw e;
    out.r = { ok: false, why: e.message };
  }
  test.rollback();
}

const drain = (g: Steps) => { while (!g.next().done); };
const fresh = (cfg: Config) => new Db(cfg.engine);

/** The whole suite against the correct service, on the chosen number of workers. */
export function correctRun(cfg: Config): Record<BugId, Outcome> {
  const outs = BUGS.map(() => ({} as { r?: Outcome }));
  const shared = fresh(cfg);
  const own = Array.from({ length: cfg.workers }, () => fresh(cfg));
  const make = (i: number) => {
    const db = cfg.engine === "memory" ? fresh(cfg) : cfg.isolation === "schema" ? own[i % cfg.workers] : shared;
    return runTest(db, cfg, BUGS[i].id, null, outs[i]);
  };
  // each worker takes every fourth test, and the workers take turns, one statement at a time
  const queues = Array.from({ length: cfg.workers }, (_, w) => BUGS.map((_, i) => i).filter((i) => i % cfg.workers === w));
  const running: (Steps | null)[] = queues.map((q) => (q.length ? make(q.shift()!) : null));
  while (running.some(Boolean)) running.forEach((g, w) => { if (g?.next().done) running[w] = queues[w].length ? make(queues[w].shift()!) : null; });
  return Object.fromEntries(BUGS.map((b, i) => [b.id, outs[i].r!])) as Record<BugId, Outcome>;
}
/** One bug, with its own test run alone on empty tables. */
export function buggyRun(cfg: Config, bug: BugId): Outcome {
  const out: { r?: Outcome } = {};
  drain(runTest(fresh(cfg), cfg, bug, bug, out));
  return out.r!;
}

export const SUITE = 2000;
export const GOAL_SECONDS = 30;
/** Seconds for a suite of 2000 tests like these. */
export function seconds(cfg: Config): number {
  const perTest = cfg.engine === "memory" ? 1 : 10 + (cfg.isolation === "clean" || cfg.isolation === "schema" ? 15 : 1);
  const start = cfg.engine === "memory" ? 0 : 3 + (cfg.isolation === "schema" ? 0.5 * cfg.workers : 0);
  return Math.round(start + (SUITE * perTest) / 1000 / cfg.workers);
}

export type Verdict = "caught" | "missed" | "noise";
export interface Line { id: BugId; verdict: Verdict; correct: Outcome; buggy: Outcome }
export interface Report { cfg: Config; lines: Line[]; caught: number; missed: number; noise: number; seconds: number }
export function report(cfg: Config): Report {
  const correct = correctRun(cfg);
  const lines = BUGS.map((b): Line => {
    const buggy = buggyRun(cfg, b.id);
    return { id: b.id, correct: correct[b.id], buggy, verdict: !correct[b.id].ok ? "noise" : buggy.ok ? "missed" : "caught" };
  });
  const n = (v: Verdict) => lines.filter((l) => l.verdict === v).length;
  return { cfg: { ...cfg }, lines, caught: n("caught"), missed: n("missed"), noise: n("noise"), seconds: seconds(cfg) };
}

/** Why this line came out as it did. */
export function why(l: Line, cfg: Config): string {
  if (l.verdict === "caught") return `Red: ${l.buggy.why}.`;
  if (l.verdict === "noise") return cfg.isolation === "none"
    ? `Red on correct code (${l.correct.why}). An earlier test left its rows behind.`
    : `Red on correct code (${l.correct.why}). Another worker emptied or filled the same tables halfway through.`;
  if (cfg.engine === "memory") switch (l.id) {
    case "note": return "Green. SQLite ignores the length in varchar(80) and stores all 200 characters.";
    case "payment": return "Green. SQLite does not check foreign keys unless you turn that on.";
    case "ledger": return "Green. The missing entry is a broken foreign key too, and nothing checks it.";
    case "commit": return "Green. The test reads through the same connection, and a connection sees its own uncommitted rows.";
    case "race": return "Green. With one connection the two clicks run one after the other.";
  }
  switch (l.id) {
    case "ledger": return "Green. This foreign key is checked at commit, and the test rolls back without committing.";
    case "commit": return "Green. The test and the service share one transaction, so the test sees the uncommitted row.";
    case "race": return "Green. Both clicks share one connection, so they run one after the other.";
    default: return "Green.";
  }
}

// ---------------------------------------------------------------- state

export type Predict = "none" | "two" | "all";
export const PREDICT_ANSWER: Predict = "none";
export interface State { cfg: Config; last: Report | null; history: Report[]; predict: Predict | null }
export type Action =
  | { type: "engine"; value: Engine }
  | { type: "isolation"; value: Isolation }
  | { type: "workers"; value: 1 | 4 }
  | { type: "run" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({ cfg: { engine: "memory", isolation: "rollback", workers: 1 }, last: null, history: [], predict: null });
export const same = (a: Config, b: Config) => a.engine === b.engine && a.workers === b.workers && (a.engine === "memory" || a.isolation === b.isolation);

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return { ...st, predict: a.value };
    case "engine": return { ...st, last: null, cfg: { ...st.cfg, engine: a.value } };
    case "isolation": return { ...st, last: null, cfg: { ...st.cfg, isolation: a.value } };
    case "workers": return { ...st, last: null, cfg: { ...st.cfg, workers: a.value } };
    case "run": {
      const r = report(st.cfg);
      return { ...st, last: r, history: [...st.history.filter((h) => !same(h.cfg, r.cfg)), r] };
    }
  }
}

export const memoryRun = (st: State) => st.history.find((r) => r.cfg.engine === "memory") ?? null;
export const predictRevealed = (st: State) => !!memoryRun(st);
/** Most bugs caught, then fewest false alarms, then the quickest. */
export const best = (st: State) => st.history.reduce<Report | null>((b, r) =>
  !b || r.caught > b.caught || (r.caught === b.caught && (r.noise < b.noise || (r.noise === b.noise && r.seconds < b.seconds))) ? r : b, null);
export const wins = (r: Report) => r.caught === BUGS.length && r.noise === 0 && r.seconds < GOAL_SECONDS;

export function hint(r: Report): string {
  if (r.cfg.engine === "memory") return "Everything is green, with the bugs in and with the bugs out. The stand-in never refuses anything, so these tests cannot tell the two apart.";
  if (r.noise) return r.cfg.isolation === "none"
    ? "The real database catches things now, but the tests trip over each other's rows. A red test no longer means that the code is wrong."
    : "Four workers share one set of tables, and one worker's cleaning is another worker's missing data. Give each worker its own tables, or go back to one worker.";
  if (r.missed) return `The rules that Postgres checks at once are covered. The other ${r.missed} bugs show only when a transaction commits, or when there are two connections, and this setup has neither.`;
  return r.seconds < GOAL_SECONDS ? "Every bug is caught, nothing is red by accident, and it is quick enough to run before each merge." : `Every bug is caught and nothing is red by accident. One worker needs ${r.seconds} seconds for it. More workers would help, if they do not share tables.`;
}
