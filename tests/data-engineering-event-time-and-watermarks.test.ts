import { test } from "node:test";
import assert from "node:assert/strict";
import { init, result, step, type Action, type State } from "../src/playgrounds/data-engineering-event-time-and-watermarks/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const go: Action = { type: "run" }, silent: Action = { type: "silent", on: true };

test("watermarks: without a wait the late sales are missing", () => {
  const { ten, list } = result(run(init(), go));
  assert.deepEqual(ten, { truth: 160, shown: 140, published: 667 });
  assert.equal(list.filter((x) => x.missed).length, 2);
});
test("watermarks: a wait as long as the delay makes the total right, later", () => {
  for (const delay of [15, 30, 45, 60]) {
    const { ten } = result(run(init(), { type: "delay", value: delay }, { type: "wait", value: delay }));
    assert.equal(ten.shown, ten.truth);
    assert.ok(ten.published! >= 660 + delay);
  }
});
test("watermarks: by arrival, two hours are wrong and the sum is the same", () => {
  const { ten, eleven } = result(run(init(), go, { type: "mode", value: "arrival" }));
  assert.equal(ten.published, 660);
  assert.ok(ten.shown < ten.truth);
  assert.equal(eleven.shown - eleven.truth, ten.truth - ten.shown);
  const more = result(run(init(), { type: "mode", value: "arrival" }, { type: "delay", value: 90 }));
  assert.ok(more.ten.shown < more.ten.truth);
});
test("watermarks: a silent input stops everything until it is left out", () => {
  const s = run(init(), go, { type: "wait", value: 30 }, silent);
  assert.equal(result(s).ten.published, null);
  const t = result(step(s, { type: "dropIdle", on: true })).ten;
  assert.equal(t.shown, t.truth);
  assert.equal(t.published, 694);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
