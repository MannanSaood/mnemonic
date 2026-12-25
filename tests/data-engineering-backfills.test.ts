import { test } from "node:test";
import assert from "node:assert/strict";
import { bars, init, result, step, type Action, type State } from "../src/playgrounds/data-engineering-backfills/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const go: Action = { type: "run" };

test("backfills: all 400 at once end early and make checkouts about twenty times slower", () => {
  const r = result(run(init(), go));
  assert.equal(r.minutes, 205);
  assert.equal(r.checkout, 4100);
});
test("backfills: the free room gives one best number, and more only harms the shop", () => {
  const ten = result(run(init(), go, { type: "atOnce", value: 10 }));
  assert.deepEqual([ten.checkout, ten.minutes, ten.room], [200, 400, 10]);
  assert.ok(result(run(init(), { type: "atOnce", value: 5 })).minutes > ten.minutes);
  assert.ok(result(run(init(), { type: "atOnce", value: 20 })).checkout > 200);
  assert.equal(result(run(init(), { type: "shop", value: 80 })).room, 4);
});
test("backfills: the live table shows a mix in the middle, the side table never does", () => {
  const s = run(init(), go, { type: "atOnce", value: 10 }, { type: "at", value: 50 });
  assert.equal(bars(s).filter(Boolean).length, 20);
  assert.equal(result(s).mixed, true);
  const side = step(s, { type: "place", value: "side" });
  assert.equal(bars(side).some(Boolean), false);
  assert.equal(result(side).mixedMinutes, 0);
  assert.equal(bars(step(side, { type: "at", value: 100 })).every(Boolean), true);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
