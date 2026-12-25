import { test } from "node:test";
import assert from "node:assert/strict";
import { groups, init, percent, range, result, step, type Action, type State } from "../src/playgrounds/data-engineering-columnar-files/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("columnar: the data holds 4 orders a day and 8 per customer in every order", () => {
  for (const sort of ["none", "day", "customer"] as const) {
    const rows = groups(sort).flat();
    assert.equal(rows.length, 64);
    for (let d = 1; d <= 16; d++) assert.equal(rows.filter((r) => r.day === d).length, 4);
    for (let c = 1; c <= 8; c++) assert.equal(rows.filter((r) => r.customer === c).length, 8);
  }
});
test("columnar: in random order every block has to be read, sorted by day only one", () => {
  const s = run(init(), { type: "run" });
  assert.equal(result(s).read, 8);
  assert.equal(percent(result(s).share), "3.0%");
  const day = step(s, { type: "sort", value: "day" });
  assert.equal(result(day).read, 1);
  assert.equal(percent(result(day).share), "0.4%");
  assert.equal(result(day).hits, 4);
});
test("columnar: SELECT * in random order reads the whole file", () => {
  const s = run(init(), { type: "run" }, { type: "all" }, { type: "sort", value: "day" });
  assert.deepEqual([percent(range(s).worst), percent(range(s).best)], ["100%", "3.0%"]);
  assert.equal(percent(result(s).share), "13%");
});
test("columnar: one sort order helps one filter", () => {
  const s = run(init(), { type: "run" }, { type: "sort", value: "day" }, { type: "by", value: "customer" });
  assert.equal(result(s).read, 8);
  assert.equal(result(step(s, { type: "sort", value: "customer" })).read, 1);
});
test("columnar: every match is always found, the cost uses the reader's numbers, reset", () => {
  for (const sort of ["none", "day", "customer"] as const) for (let v = 1; v <= 16; v++) {
    const r = result(run(init(), { type: "sort", value: sort }, { type: "value", value: v }));
    assert.equal(r.groups.filter((g) => g.read).reduce((n, g) => n + g.hits, 0), 4);
  }
  const s = run(init(), { type: "all" }, { type: "num", field: "tb", value: 3 });
  assert.equal(Math.round(result(s).cost), 15000);
  assert.equal(step(s, { type: "num", field: "tb", value: NaN }).tb, 0);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
