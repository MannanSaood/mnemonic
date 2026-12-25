import { test } from "node:test";
import assert from "node:assert/strict";
import { CHALLENGES, MISTAKES, challengeDone, goodChangeMin, init, push, step, type Action, type Guards, type State } from "../src/playgrounds/reliability-configuration-safety/model.ts";

const g = (p: Partial<Guards> = {}): Guards => ({ schema: false, replay: false, shape: "all", wait: 5, noticeMin: 3, ...p });
const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("config: pushed everywhere at once, each mistake costs what the lesson says", () => {
  assert.deepEqual(MISTAKES.map((m) => push(g(), m.id).failed), [15000, 10500, 1500, 6000]);
  assert.equal(push(g(), "unit").hit, 6);
});

test("config: each check stops only its own mistake", () => {
  assert.deepEqual(MISTAKES.map((m) => push(g({ schema: true }), m.id).stoppedBy), ["schema", null, null, null]);
  assert.deepEqual(MISTAKES.map((m) => push(g({ schema: true, replay: true }), m.id).stoppedBy), ["schema", "replay", null, null]);
});

test("config: a rollout that is faster than the alarm reaches three regions", () => {
  const o = push(init().guards, "unit");
  assert.equal(o.reached, 3);
  assert.equal(o.failed, 4200);
});

test("config: a wait longer than the alarm keeps the mistake in one region", () => {
  const o = push(g({ shape: "each", wait: 5 }), "unit");
  assert.equal(o.reached, 1);
  assert.equal(o.failed, 1750);
});

test("config: a value that is first used later needs a wait that covers that moment", () => {
  assert.equal(push(g({ shape: "each", wait: 5 }), "settle").hit, 5);
  assert.equal(push(g({ shape: "each", wait: 30 }), "settle").hit, 1);
  assert.equal(push(g({ shape: "first", wait: 30 }), "settle").failed, 1000);
});

test("config: a regional fault slips past a first region that does not have it", () => {
  assert.equal(push(g({ shape: "first", wait: 30 }), "bank").hit, 2);
  assert.equal(push(g({ shape: "each", wait: 5 }), "bank").hit, 1);
});

test("config: without an alarm a staged rollout is only a slower outage", () => {
  const o = push(g({ shape: "each", wait: 5, noticeMin: 30 }), "unit");
  assert.equal(o.hit, 6);
  assert.ok(o.failed > push(g(), "unit").failed);
});

test("config: the time a good change needs", () => {
  assert.equal(goodChangeMin(g()), 0);
  assert.equal(goodChangeMin(g({ shape: "first", wait: 30 })), 30);
  assert.equal(goodChangeMin(g({ shape: "each", wait: 30 })), 150);
});

test("config: the guided scenarios complete the challenges", () => {
  let s = run(init(), { type: "predict", value: "1" }, { type: "push" });
  assert.equal(step(s, { type: "predict", value: "3" }).prediction, "1");
  s = run(s, { type: "set", patch: { wait: 5 } });
  assert.ok(!challengeDone(s, "slow"));
  s = run(s, { type: "mistake", id: "settle" });
  assert.ok(challengeDone(s, "slow"));
  s = run(s, { type: "mistake", id: "unit" }, { type: "set", patch: { replay: true } });
  assert.ok(challengeDone(s, "stop"));
  assert.ok(!challengeDone(s, "all"));
  s = run(s, { type: "set", patch: { shape: "first", wait: 30 } });
  assert.ok(CHALLENGES.every((c) => challengeDone(s, c.id)));
  assert.deepEqual(step(s, { type: "reset" }), init());
});
