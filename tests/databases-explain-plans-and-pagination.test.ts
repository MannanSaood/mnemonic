import { test } from "node:test";
import assert from "node:assert/strict";
import { EVENTS, LAST_PAGE, clampPage, firstShown, init, plan, repeated, rowsRead, step, summary, walk, type Action, type State } from "../src/playgrounds/databases-explain-plans-and-pagination/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);

test("pagination: page 1,000 reads 50,000 rows with OFFSET and 50 with a key", () => {
  assert.equal(rowsRead("offset", 1, true), 50);
  assert.equal(rowsRead("offset", 1000, true), 50_000);
  assert.equal(rowsRead("keyset", 1000, true), 50);
  assert.equal(rowsRead("offset", LAST_PAGE, true), EVENTS);
  const s = run(init(), { type: "guess", guess: "page" }, { type: "go", page: 1000 });
  assert.equal(s.revealed, true);
  assert.match(summary(s)!, /2 pages, down to page 1,000\. OFFSET read 50,050 rows for them and the keyset query 100\./);
});

test("pagination: the plan shows it as the row count under Limit", () => {
  const off = plan("offset", 1000, true), key = plan("keyset", 1000, true);
  assert.deepEqual(off.map((x) => [x.title, x.rows]), [["Limit", 50], ["Index Scan Backward", 50_000]]);
  assert.deepEqual(key.map((x) => [x.title, x.rows]), [["Limit", 50], ["Index Scan Backward", 50]]);
  assert.match(off[0].detail, /drops the first 49,950/);
  assert.match(key[1].detail, /\(created_at, id\) </);
});

test("pagination: without the index both read every row and sort", () => {
  assert.equal(rowsRead("keyset", 1000, false), EVENTS);
  assert.deepEqual(plan("keyset", 1000, false).map((x) => x.title), ["Limit", "Sort", "Seq Scan"]);
  assert.equal(plan("keyset", 1000, false)[2].rows, 950_050);
  assert.equal(plan("offset", 1000, false)[1].rows, 50_000);
  const s = run(init(), { type: "go", page: 1000 }, { type: "index", on: false });
  assert.match(summary(s)!, /both read all 1,000,000/);
});

test("pagination: new events shift OFFSET pages and leave keyset pages alone", () => {
  const s = run(init(), { type: "go", page: 1000 }, { type: "arrive" });
  assert.equal(s.page, 1001);
  assert.equal(repeated("offset", s.page, s.arrived), 10);
  assert.equal(repeated("keyset", s.page, s.arrived), 0);
  assert.equal(firstShown("offset", 2, 10), 41); // rows 41 to 50 were on page 1
  assert.equal(firstShown("keyset", 2, 10), 51);
  assert.match(summary(s)!, /10 rows twice/);
});

test("pagination: walking every page is quadratic with OFFSET", () => {
  assert.equal(walk("offset", 3), 300);
  assert.equal(walk("keyset", 3), 150);
  assert.equal(walk("offset", LAST_PAGE), 10_000_500_000);
  assert.equal(walk("keyset", LAST_PAGE), EVENTS);
});

test("pagination: page input is clamped, repeats are free, the guess locks, reset", () => {
  assert.deepEqual([clampPage(0), clampPage(NaN), clampPage(1e9), clampPage(2.4)], [1, 1, LAST_PAGE, 2]);
  let s = init();
  assert.equal(step(s, { type: "go", page: 1 }), s);
  s = run(s, { type: "go", page: LAST_PAGE });
  assert.equal(step(s, { type: "arrive" }), s);
  assert.equal(step(s, { type: "guess", guess: "all" }).guess, null);
  s = run(s, { type: "open", node: "scan" }, { type: "open", node: "scan" });
  assert.equal(s.open, null);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
