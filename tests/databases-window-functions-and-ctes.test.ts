import { test } from "node:test";
import assert from "node:assert/strict";
import { frame, groups, init, result, sql, step, summary, why, type Action, type State } from "../src/playgrounds/databases-window-functions-and-ctes/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const values = (s: State) => Object.fromEntries(result(s).map((r) => [r.order.id, r.value]));

test("windows: GROUP BY folds six orders into two rows", () => {
  assert.deepEqual(groups(init()).map((g) => g.total), [105, 80]);
  assert.match(why(init()), /6 rows became 2/);
});

test("windows: the default frame gives tied rows the same total", () => {
  const s = run(init(), { type: "guess", guess: "95" }, { type: "mode", mode: "default" });
  assert.equal(s.seen, true);
  // Same numbers as SQLite for SUM(total) OVER (PARTITION BY customer ORDER BY day).
  assert.deepEqual(values(s), { 1: 30, 2: 95, 3: 95, 4: 105, 5: 60, 6: 80 });
  assert.deepEqual(result(s).filter((r) => r.early).map((r) => r.order.id), [2]);
  assert.match(why(s), /already holds order 3/);
});

test("windows: ROWS counts row by row, and a unique sort key fixes the default frame too", () => {
  const s = run(init(), { type: "mode", mode: "default" }, { type: "mode", mode: "rows" });
  assert.deepEqual(values(s), { 1: 30, 2: 70, 3: 95, 4: 105, 5: 60, 6: 80 });
  assert.match(why(s), /Add id to ORDER BY/);
  assert.match(summary(s)!, /\$95 with the default frame and \$70 with ROWS\. The \$25/);
  const u = run(s, { type: "mode", mode: "default" }, { type: "unique", unique: true });
  assert.equal(values(u)[2], 70);
  assert.match(summary(u)!, /both frames give order 2 a running total of \$70/);
});

test("windows: without a tie the default frame looks right", () => {
  const s = run(init(), { type: "move" }, { type: "mode", mode: "default" });
  assert.equal(values(s)[2], 70);
  assert.equal(s.seen, false);
  assert.equal(step(s, { type: "move" }).seen, true);
});

test("windows: the last three rows slide, and stop at the partition edge", () => {
  const s = run(init(), { type: "mode", mode: "last3" }, { type: "select", id: 4 });
  assert.deepEqual(frame(s, 4).map((o) => o.id), [2, 3, 4]);
  assert.deepEqual(values(s), { 1: 30, 2: 70, 3: 95, 4: 75, 5: 60, 6: 80 });
});

test("windows: without PARTITION BY customers share one running total", () => {
  const s = run(init(), { type: "partition", partition: false }, { type: "mode", mode: "rows" });
  assert.deepEqual(result(s).map((r) => [r.order.id, r.value]), [[1, 30], [5, 90], [2, 130], [3, 155], [6, 175], [4, 185]]);
  assert.doesNotMatch(sql(s), /PARTITION/);
});

test("windows: row number one is the latest order of each customer", () => {
  const s = step(init(), { type: "mode", mode: "latest" });
  assert.deepEqual(result(s).filter((r) => r.kept).map((r) => r.order.id), [4, 6]);
  assert.equal(result(s).length, 6);
});

test("windows: prediction freezes and reset restores", () => {
  const s = run(init(), { type: "mode", mode: "default" }, { type: "guess", guess: "70" });
  assert.equal(s.guess, null);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
