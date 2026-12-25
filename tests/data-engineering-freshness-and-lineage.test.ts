import { test } from "node:test";
import assert from "node:assert/strict";
import { OUTPUTS, goodLimits, hurt, init, morning, score, step, type Action, type State } from "../src/playgrounds/data-engineering-freshness-and-lineage/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const source: Action = { type: "watch", value: "source" };

test("freshness: three of five outputs depend on the prices", () => {
  assert.deepEqual(OUTPUTS.filter((o) => hurt("prices").includes(o)), ["list", "margin", "buying"]);
  assert.ok(!hurt("prices").includes("sales"));
  const s = run(init(), ...(["list", "margin", "buying"] as const).map((node): Action => ({ type: "pick", node })));
  assert.equal(score(s), 5);
  assert.equal(score(init()), 2);
});
test("freshness: watching jobs rings never, watching the report rings too late", () => {
  assert.equal(morning(init()).rings, null);
  const r = morning(run(init(), { type: "watch", value: "report" }));
  assert.deepEqual([r.rings, r.inTime], [8, false]);
});
test("freshness: three hours is in time and quiet, one hour rings on normal nights", () => {
  const m = morning(run(init(), source, { type: "limit", value: 3 }));
  assert.deepEqual(m, { rings: 5, ready: 8, inTime: true, false: false });
  assert.equal(morning(run(init(), source, { type: "limit", value: 1 })).false, true);
  assert.equal(morning(run(init(), source, { type: "limit", value: 4 })).inTime, false);
  assert.deepEqual(goodLimits(2), [2, 3]);
});
test("freshness: with a long repair no limit helps", () => {
  assert.deepEqual(goodLimits(5), []);
  assert.deepEqual(step(run(init(), source, { type: "open" }), { type: "reset" }), init());
});
