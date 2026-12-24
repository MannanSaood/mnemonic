import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AGES, DESIGNS, READS, SIZES, START, init, judge, loadOf, same, step, summary, winner,
  type Action, type Design, type Req, type State,
} from "../src/playgrounds/system-design-framing-a-design/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const set = (dial: keyof Req, value: number): Action => ({ type: "set", dial, value });
const d = (place: Design["place"], path: Design["path"]): Design => ({ place, path });

test("framing: the team's cache is the simplest design for the first requirements", () => {
  assert.deepEqual(winner(START), d("one", "cache"));
  assert.ok(same(init().built, winner(START)));
});

test("framing: no delay allowed makes the running total win (the predict answer)", () => {
  const s = run(init(), set("age", 0));
  assert.ok(s.revealed);
  assert.deepEqual(winner(s.req), d("one", "total"));
  assert.equal(judge(s.built, s.req).fresh, false);
  assert.equal(loadOf(d("one", "sum"), s.req), 80_200, "200 inserts + 4,000 reads of 20 units");
  assert.equal(loadOf(d("one", "total"), s.req), 4_600);
});

test("framing: a 5 s cache is fresh enough but refills too often for one database", () => {
  const s = run(init(), set("age", 5));
  const v = judge(s.built, s.req);
  assert.equal(v.fresh, true);
  assert.equal(v.carries, false);
  assert.deepEqual(winner(s.req), d("one", "total"));
});

test("framing: few reads per payment need neither cache nor total", () => {
  const s = run(init(), set("reads", 1));
  assert.deepEqual(winner(s.req), d("one", "sum"));
  assert.ok(judge(s.built, s.req).ok, "the cache still works, it is only more than needed");
});

test("framing: 8 TB moves the winner to shards and leaves the read path alone", () => {
  const s = run(init(), set("size", 8000));
  assert.deepEqual(winner(s.req), d("shards", "cache"));
  assert.equal(judge(s.built, s.req).fits, false);
});

test("framing: every requirement set has a winner, and each design wins for some set", () => {
  const won = new Set<number>();
  for (const reads of READS) for (const age of AGES) for (const size of SIZES)
    won.add(DESIGNS.findIndex((x) => same(x, winner({ reads, age, size }))));
  assert.equal(won.has(-1), false);
  assert.equal(won.size, DESIGNS.length);
});

test("framing: the summary counts changes, flips and how the sketch held up", () => {
  const s = run(init(), set("age", 0), set("age", 0), set("reads", 1), set("size", 500));
  assert.deepEqual(summary(s), { changes: 3, flips: 2, sets: 4, held: 1, best: 1, found: 3 });
  const t = run(s, { type: "build", design: d("one", "total") });
  assert.equal(summary(t).held, 4);
  assert.equal(summary(t).best, 1);
});

test("framing: predictions lock once revealed, and reset restores the start", () => {
  const s = run(init(), { type: "predict", value: "ttl" }, set("age", 0), { type: "predict", value: "total" });
  assert.equal(s.prediction, "ttl");
  assert.deepEqual(run(s, { type: "reset" }), init());
});
