import { test } from "node:test";
import assert from "node:assert/strict";
import { MIDDLE, N, NEVER, PLACES, RATES, accuracy, boxes, init, places, precision, recall, step } from "../src/playgrounds/machine-learning-precision-and-recall/model.ts";

test("rare: the same 99% test is right in 99% of alarms or in 9%", () => {
  assert.equal(precision(boxes(2, MIDDLE)), 0.99);
  assert.equal(precision(boxes(100, MIDDLE)), 0.5);
  assert.deepEqual(boxes(1000, MIDDLE), { caught: 10, missed: 0, alarms: 100, quiet: 9890 });
});
test("rare: never warning is more accurate than the test and catches nothing", () => {
  const never = boxes(1000, NEVER);
  assert.equal(accuracy(never), 0.999);
  assert.ok(accuracy(never) > accuracy(boxes(1000, MIDDLE)));
  assert.equal(recall(never), 0);
  assert.equal(precision(never), null);
});
test("rare: a later warning trades recall for precision", () => {
  const a = boxes(1000, 50), b = boxes(1000, 70);
  assert.ok(precision(b)! > precision(a)! && recall(b) < recall(a));
  assert.equal(b.caught, 8);
  assert.equal(b.alarms, 5);
});
test("rare: four boxes always hold all disks, and each disk has its own place", () => {
  assert.equal(new Set(PLACES).size, N);
  for (const r of RATES) for (const l of [0, 37, 100, NEVER]) {
    const b = boxes(r, l), p = places(b);
    assert.equal(b.caught + b.missed + b.alarms + b.quiet, N);
    assert.equal(p.caught.length + p.missed.length + p.alarms.length, N - b.quiet);
  }
});
test("rare: the state follows the buttons", () => {
  const s = step(step(init(), { type: "rate", value: 1000 }), { type: "never" });
  assert.deepEqual(s.seen, ["1000", "never/1000"]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
