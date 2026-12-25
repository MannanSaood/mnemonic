import { test } from "node:test";
import assert from "node:assert/strict";
import { init, revealed, simulate, step, thrown, worst, type Mode, type Rows, type State } from "../src/playgrounds/react-urgent-and-deferred/model.ts";

const run = (s: State, mode: Mode, rows: Rows = s.rows): State => step(step(step(s, { type: "rows", value: rows }), { type: "mode", value: mode }), { type: "ran", run: simulate(mode, rows) });

test("react-urgent-and-deferred: urgent letters queue up, deferred ones do not wait", () => {
  const urgent = simulate("urgent", 320), deferred = simulate("deferred", 320), all = simulate("all", 320);
  assert.deepEqual([worst(urgent), thrown(urgent)], [6 * 320 - 5 * 120, 0]);
  assert.deepEqual([worst(deferred), thrown(deferred), deferred.tail], [0, 5, 320]);
  assert.equal(worst(all), 5 * 120 + 320);
});

test("react-urgent-and-deferred: a short list needs nothing", () => {
  assert.equal(worst(simulate("urgent", 30)), 30);
  assert.equal(thrown(simulate("deferred", 30)), 0);
});

test("react-urgent-and-deferred: playing the challenges", () => {
  let s = run(init(), "urgent");
  assert.ok(s.done.includes("late") && !revealed(s));
  s = run(s, "deferred");
  assert.ok(revealed(s));
  s = run(run(s, "all"), "urgent", 30);
  assert.equal(s.done.length, 4);
});

test("react-urgent-and-deferred: a report of another setting is dropped", () => {
  const s = step(init(), { type: "ran", run: simulate("all", 160) });
  assert.equal(s.last, null);
});
