import { test } from "node:test";
import assert from "node:assert/strict";
import { TRUE_TOTALS, init, step, total, type Action, type Job, type State } from "../src/playgrounds/data-engineering-table-formats/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const go = (...jobs: Job[]): Action[] => jobs.map((job) => ({ type: "next", job }));

test("table formats: the second commit is refused, looks again, and both changes are in", () => {
  const s = run(init(), ...go("load", "fix", "load", "fix"));
  assert.equal(s.refused, 1);
  assert.equal(total(s), 570);
  const end = run(s, ...go("fix", "fix"));
  assert.equal(total(end), 550);
  assert.deepEqual(end.snaps.map((x) => x.id), [1, 2, 3]);
});
test("table formats: when the last one wins, the loaded file is lost", () => {
  const s = run(init("last"), ...go("load", "fix", "load", "fix"));
  assert.equal(total(s), 430);
  assert.equal(s.wrong, true);
});
test("table formats: a folder passes through totals that were never true", () => {
  const seen: number[] = [];
  let s = init("folder");
  for (const a of go("load", "fix", "load", "fix")) { s = step(s, a); seen.push(total(s)!); }
  assert.deepEqual(seen.map((t) => TRUE_TOTALS.includes(t)), [false, false, false, true]);
});
test("table formats: with the swap a query is always complete, in every order", () => {
  const orders: Job[][] = [["load", "load", "fix", "fix"], ["fix", "load", "fix", "load", "load", "load"], ["load", "fix", "fix", "load", "load", "load"]];
  for (const o of orders) {
    let s = init();
    for (const a of go(...o)) { s = step(s, a); assert.ok(TRUE_TOTALS.includes(total(s)!)); }
    assert.equal(total(s), 550);
  }
});
test("table formats: expiry deletes only what no kept version names, a hand does not know", () => {
  const s = run(init(), ...go("load", "load", "fix", "fix"));
  assert.equal(total(s, 1), 450);
  const e = step(s, { type: "expire" });
  assert.deepEqual([...e.disk].sort(), ["a", "b2", "c", "d"]);
  assert.equal(total(e), 550);
  assert.equal(total(step(s, { type: "hand" }), 1), null);
  assert.equal(total(step(init(), { type: "hand" })), null);
  const open = run(init(), ...go("load", "fix", "load"), { type: "expire" }, ...go("fix", "fix"));
  assert.equal(total(open), 550);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
