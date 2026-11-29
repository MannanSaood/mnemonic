import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CUSTOMER_ORDERS, EXPERIMENTS, PAGE, SIZES, fmtBytes, indexHeight, init, optionsFor, simulateDb, simulateFile, step, summary, tally,
  type Action, type Experiment, type Settings, type State,
} from "../src/playgrounds/what-a-database-does/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const exp = (e: Experiment, ...rest: Action[]) => run(init(), { type: "exp", exp: e }, ...rest, { type: "run" });

test("what-a-database-does: two instances at once lose an order in the file, never in the database", () => {
  const s = exp("race");
  const r = s.current!;
  assert.equal(r.file.outcome, "lost");
  assert.equal(r.file.acked, 2);
  assert.equal(r.file.kept, 1, "the last writer's whole-file copy replaced the first");
  assert.equal(r.file.stockRight, false);
  assert.equal(r.db.outcome, "intact");
  assert.equal(r.db.kept, 2);
  assert.ok(r.db.steps.some((x) => x.kind === "wait" && x.who === "B"), "B waits for A's row lock");
  assert.ok(r.db.disk.some((d) => d.includes("sku-7 = 38")));
  // careful writes do not help with two writers
  const c = exp("race", { type: "careful", on: true }).current!;
  assert.equal(c.file.outcome, "lost");
});

test("what-a-database-does: a kill mid-write corrupts the plain file, splits the careful one, and the database rolls back", () => {
  const plain = exp("crash").current!;
  assert.equal(plain.file.outcome, "unreadable");
  assert.equal(plain.file.readable, false);
  assert.equal(plain.db.outcome, "intact");
  assert.equal(plain.db.acked, 0);
  const careful = exp("crash", { type: "careful", on: true }).current!;
  assert.equal(careful.file.outcome, "stockOff", "each file is whole, but the two files disagree");
  assert.equal(careful.file.readable, true);
  assert.equal(careful.db.outcome, "intact");
});

test("what-a-database-does: power after the reply loses the unsynced file; the WAL fsync keeps the order", () => {
  assert.equal(exp("power").current!.file.outcome, "lost");
  assert.equal(exp("power", { type: "careful", on: true }).current!.file.outcome, "intact");
  assert.equal(exp("power").current!.db.outcome, "intact");
  const async = exp("power", { type: "walFsync", on: false }).current!.db;
  assert.equal(async.outcome, "lost", "synchronous_commit off can lose the last commit");
  assert.equal(async.stockRight, true, "but never half of it");
});

test("what-a-database-does: the database never corrupts or disagrees with itself, in any combination", () => {
  for (const e of EXPERIMENTS.map((x) => x.value)) {
    for (const size of SIZES) for (const careful of [false, true]) for (const walFsync of [false, true]) for (const index of [false, true]) {
      const st: Settings = { size, careful, walFsync, index };
      const db = simulateDb(e, st);
      assert.ok(db.readable && db.stockRight, `${e} ${JSON.stringify(st)}`);
      assert.ok(optionsFor(e).includes(db.outcome));
      assert.ok(optionsFor(e).includes(simulateFile(e, st).outcome));
      if (walFsync) assert.equal(db.kept, db.acked);
    }
  }
});

test("what-a-database-does: bytes read for one customer's orders, with and without an index", () => {
  const st: Settings = { size: 2000000, careful: false, walFsync: true, index: true };
  assert.equal(indexHeight(2000), 2);
  assert.equal(indexHeight(2000000), 3);
  assert.equal(simulateFile("query", st).bytesRead, 360_000_000);
  const idx = simulateDb("query", st);
  assert.equal(idx.outcome, "readFew");
  assert.equal(idx.bytesRead, (3 + CUSTOMER_ORDERS) * PAGE);
  const scan = simulateDb("query", { ...st, index: false });
  assert.equal(scan.outcome, "readAll");
  assert.equal(scan.bytesRead, 33_334 * PAGE);
  assert.equal(fmtBytes(360_000_000), "360 MB");
  assert.equal(fmtBytes(idx.bytesRead), "123 KB");
  // the index cost barely moves with the table; the file cost grows with it
  const small = simulateDb("query", { ...st, size: 2000 }).bytesRead;
  assert.ok(idx.bytesRead / small < 2);
  assert.equal(simulateFile("query", st).bytesRead / simulateFile("query", { ...st, size: 2000 }).bytesRead, 1000);
});

test("what-a-database-does: predictions are scored and the closing sentence uses the reader's numbers", () => {
  let s = run(init(), { type: "exp", exp: "race" }, { type: "guess", design: "file", outcome: "intact" }, { type: "guess", design: "db", outcome: "intact" }, { type: "run" });
  assert.equal(summary(s.runs), null, "needs two runs");
  s = run(s, { type: "guess", design: "file", outcome: "lost" }); // ignored once revealed
  assert.equal(s.current!.guess.file, "intact");
  s = run(s, { type: "exp", exp: "crash" }, { type: "guess", design: "file", outcome: "unreadable" }, { type: "run" },
    { type: "exp", exp: "query" }, { type: "size", size: 2000000 }, { type: "run" });
  const t = tally(s.runs);
  assert.equal(t.runs, 3);
  assert.equal(t.guesses, 3);
  assert.equal(t.right, 2);
  assert.equal(t.acked.file, 2);
  assert.equal(t.kept.file, 1);
  assert.equal(t.unreadable, 1);
  const line = summary(s.runs)!;
  assert.match(line, /told 2 orders were saved\. The JSON files kept 1 of them/);
  assert.match(line, /became unreadable 1 time/);
  assert.match(line, /database kept 2 of 2/);
  assert.match(line, /read 360 MB from the file and 123 KB from the database through its index/);
});

test("what-a-database-does: changing a setting clears the result and the guesses; run is idempotent until then", () => {
  let s = exp("place");
  const n = s.runs.length;
  s = run(s, { type: "run" });
  assert.equal(s.runs.length, n);
  s = run(s, { type: "index", on: false });
  assert.equal(s.current, null);
  assert.deepEqual(s.guess, { file: null, db: null });
  assert.equal(run(s, { type: "reset" }).runs.length, 0);
});
