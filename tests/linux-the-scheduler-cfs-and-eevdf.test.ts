import { test } from "node:test";
import assert from "node:assert/strict";
import { init, ms, share, simulate, step, window, type Settings } from "../src/playgrounds/linux-the-scheduler-cfs-and-eevdf/model.ts";

const base: Settings = { nice: 0, turn: 3, request: 1, rule: "fair" };
const run = (x: Partial<Settings>) => simulate({ ...base, ...x });

test("eevdf: shorter turns make a short request start sooner, with the same share", () => {
  const long = run({}), short = run({ turn: 1 });
  assert.ok(long.wait > 8 && long.wait < 9, `${long.wait}`);
  assert.ok(short.wait < 2.5, `${short.wait}`);
  assert.equal(share(0), 0.25);
});

test("eevdf: a long request depends on the weight and hardly on the turn", () => {
  const def = run({ request: 8 }).finish, turn = run({ request: 8, turn: 1 }).finish, weight = run({ request: 8, nice: 10 }).finish;
  assert.ok(def > 30 && def - turn < 4, `${def} ${turn}`);
  assert.ok(weight < 14, `${weight}`);
});

test("eevdf: with both settings a short request starts at once", () => {
  assert.ok(run({ nice: 10, turn: 1 }).wait < 0.01);
});

test("eevdf: in a line, no setting helps the short request", () => {
  const w = run({ rule: "line" }).wait;
  assert.ok(w > 8);
  assert.equal(run({ rule: "line", nice: 19, turn: 1 }).wait, w);
});

test("eevdf: over a long time the exports share by weight, and the CPU never rests", () => {
  const r = run({});
  const used = [0, 0, 0, 0];
  let t = 0;
  for (const s of r.slices) { assert.ok(Math.abs(s.from - t) < 0.001, "no gap"); used[s.task] += s.to - s.from; t = s.to; }
  assert.ok(Math.abs(used[1] - used[2]) < 7 && Math.abs(used[2] - used[3]) < 7, String(used));
  assert.ok(Math.abs(used[0] - r.served.length) < 0.01, "every request got its 1 ms");
});

test("eevdf: the steps, the window and the labels", () => {
  let s = step(init(), { type: "predict", value: "sooner" });
  s = step(s, { type: "run" });
  assert.equal(s.turn, 1);
  assert.equal(step(s, { type: "predict", value: "same" }).prediction, "sooner");
  s = step(step(step(s, { type: "nice", value: 10 }), { type: "request", value: 8 }), { type: "rule", value: "line" });
  assert.deepEqual([s.nice, s.request, s.rule, step(s, { type: "turn", value: 3 }).turn], [10, 8, "line", 3]);
  const w = window(run({}));
  assert.ok(w.slices[0].from >= w.from && w.slices.at(-1)!.to <= w.from + 40.001);
  assert.deepEqual([ms(8.5), ms(3), ms(12.8), ms(0)], ["8.5 ms", "3 ms", "13 ms", "0 ms"]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
