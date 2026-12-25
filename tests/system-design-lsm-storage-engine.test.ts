import { test } from "node:test";
import assert from "node:assert/strict";
import { POLICIES, challengeDone, crash, init, speed, step, type Action, type State } from "../src/playgrounds/system-design-lsm-storage-engine/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("crash: when only the program dies, no policy loses a confirmed write", () => {
  for (const p of POLICIES) assert.deepEqual([crash(p, "process", 1000, 7).fromNode, crash(p, "process", 1000, 7).forGood], [0, 0]);
});

test("crash: a power cut on one node costs that node its unsynced log, and the others have it", () => {
  const r = crash("later", "machine", 1000, 7);
  assert.deepEqual([r.fromNode, r.forGood], [7000, 0]);
  assert.equal(crash("group", "machine", 1000, 7).fromNode, 0);
});

test("crash: a power cut in the room loses them for good, unless they were synced first", () => {
  assert.equal(crash("later", "room", 5000, 10).forGood, 50000);
  assert.equal(crash("each", "room", 5000, 10).forGood + crash("group", "room", 5000, 10).forGood, 0);
});

test("crash: one sync for each write stops at 500 a second, a shared one does not", () => {
  assert.ok(speed("each", 100).keepsUp && !speed("each", 1000).keepsUp);
  assert.ok(speed("group", 5000).keepsUp);
  assert.ok(speed("later", 100).answer < speed("each", 100).answer && speed("each", 100).answer < speed("group", 100).answer);
});

test("crash: the guided path reveals the answer and meets the challenges", () => {
  let s = run(init(), { type: "predict", value: "all" }, { type: "crash", crash: "process" });
  assert.ok(s.revealed && !challengeDone(s, "lose"));
  s = run(s, { type: "crash", crash: "room" }, { type: "policy", policy: "each" });
  assert.ok(challengeDone(s, "lose") && challengeDone(s, "slow"));
  s = run(s, { type: "policy", policy: "group" }, { type: "rate", rate: 5000 });
  assert.ok(challengeDone(s, "both"));
  assert.deepEqual(run(s, { type: "reset" }), init());
});
