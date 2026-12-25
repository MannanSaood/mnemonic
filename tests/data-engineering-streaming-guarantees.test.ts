import { test } from "node:test";
import assert from "node:assert/strict";
import { good, init, play, step, steps, type Mail, type Order } from "../src/playgrounds/data-engineering-streaming-guarantees/model.ts";

const all = (o: Order, m: Mail) => Array.from({ length: steps(o, m).length + 1 }, (_, i) => play(o, m, i));

test("guarantees: without a crash every design is right", () => {
  for (const o of ["result", "place", "both"] as Order[]) for (const m of ["direct", "numbered"] as Mail[]) {
    const r = play(o, m, null);
    assert.deepEqual([r.points, r.mails], [50, 5]);
  }
});
test("guarantees: points first gives a double, place first gives a loss", () => {
  assert.equal(play("result", "direct", 2).points, 60);
  assert.equal(play("place", "direct", 2).points, 40);
  assert.ok(all("result", "direct").every((r) => r.points >= 50));
  assert.ok(all("place", "direct").every((r) => r.points <= 50));
});
test("guarantees: both together keep the points right, the direct mail can still go twice", () => {
  const runs = all("both", "direct");
  assert.ok(runs.every((r) => good(r).points));
  assert.deepEqual(runs.map((r) => r.mails), [5, 5, 6, 5]);
});
test("guarantees: a numbered mail in the same saving is right at every point", () => {
  const runs = all("both", "numbered");
  assert.ok(runs.every((r) => good(r).points && good(r).mails));
  assert.ok(runs.some((r) => r.twice));
});
test("guarantees: a change of design clears the tried points", () => {
  let s = step(init(), { type: "crash", at: 2 });
  assert.deepEqual(s.seen, [2]);
  s = step(s, { type: "order", value: "both" });
  assert.deepEqual([s.crash, s.seen], [null, []]);
  assert.equal(step(s, { type: "all" }).seen.length, 4);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
