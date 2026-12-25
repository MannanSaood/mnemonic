import { test } from "node:test";
import assert from "node:assert/strict";
import { init, result, simulate, step, type Action, type State } from "../src/playgrounds/api-design-batch-and-partial-failure/model.ts";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const finish = (s: State) => { for (let i = 0; i < 9 && !result(s).done; i++) s = step(s, { type: "send" }); return result(s); };

test("batch: stopping at row 42 saves 41 and leaves 59", () => {
  const s = run(init(), { type: "send" }), l = result(s).last!;
  assert.deepEqual([l.saved, l.wrong + l.old], [41, 59]);
  assert.ok(s.sawStop);
});
test("batch: all or nothing saves none and needs a round for each mistake", () => {
  const s = run(init(), { type: "rule", value: "atomic" });
  assert.equal(result(step(s, { type: "send" })).last!.saved, 0);
  const r = finish(s);
  assert.deepEqual([r.rounds.length, r.sent, r.last!.saved], [4, 400, 100]);
});
test("batch: a result for each row saves 97 at once and finishes in two rounds", () => {
  const s = run(init(), { type: "rule", value: "each" });
  assert.deepEqual([result(step(s, { type: "send" })).last!.saved, finish(s).sent], [97, 103]);
  assert.equal(finish(s).rounds.length, 2);
});
test("batch: larger batches are faster until one runs into the limit", () => {
  assert.equal(simulate("each", 5000, 1, 0, 1).ms, 600_000);
  assert.ok(simulate("each", 5000, 500, 0, 1).ms < 30_000);
  const big = simulate("each", 5000, 2500, 0, 1);
  assert.equal(big.last!.doubt, 5000);
  assert.equal(big.done, false);
  assert.equal(finish(run(init(), { type: "rows", value: 5000 })).last!.saved, 5000);
});
