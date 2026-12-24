import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, MAX_HORIZON, PERMITS, RULES, WINDOW, facts, init, readRate, simulate, step, verdict, type Action, type Rule, type State } from "../src/playgrounds/concurrency-semaphores-and-rw-locks/model.ts";

const T = "concurrency-semaphores-and-rw-locks: ";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const at = (r: Rule, gap = 2, hold = 5, h = WINDOW) => facts(simulate(r, gap, hold, h, true), h);

test(T + "readers first: overlapping reads keep the write out for as long as they last", () => {
  assert.equal(at("readers").writerWait, null);
  assert.equal(at("readers", 2, 5, MAX_HORIZON).writerWait, null);
  assert.equal(at("readers").longestRead, 0);
  assert.equal(ANSWER, "never");
  let s = run(init(), { type: "guess", guess: "now" }, { type: "publish" });
  assert.match(verdict(s).text, /waited 50 ms/);
  s = run(s, { type: "wait" });
  assert.match(verdict(s).text, /waited 110 ms/);
  assert.equal(run(s, { type: "guess", guess: "never" }).guess, "now", "no change after the answer");
});

test(T + "readers first starves the write exactly when a read is longer than the gap", () => {
  for (let gap = 2; gap <= 10; gap++) for (let hold = 1; hold <= 8; hold++) {
    assert.equal(at("readers", gap, hold, MAX_HORIZON).writerWait === null, hold > gap, `gap ${gap} hold ${hold}`);
  }
});

test(T + "holding back new reads lets the write in within one read, for a short wait", () => {
  const f = at("writer");
  assert.equal(f.writerWait, 5);
  assert.equal(f.longestRead, 7);
  assert.equal(f.torn, 0);
  for (let gap = 2; gap <= 10; gap++) for (let hold = 1; hold <= 8; hold++) {
    const g = at("writer", gap, hold);
    assert.ok(g.writerWait !== null && g.writerWait <= hold);
  }
});

test(T + "a mutex cannot serve overlapping reads; a semaphore lets the write in beside readers", () => {
  const m = at("mutex");
  assert.equal(m.writerWait, 20);
  assert.ok(m.stillWaiting > 10);
  assert.equal(m.torn, 0);
  const s = at("sem");
  assert.ok(s.writerWait !== null && s.torn > 0);
  assert.equal(s.torn, 3);
});

test(T + "no rule ever breaks its own limit", () => {
  for (const rule of RULES) for (let gap = 2; gap <= 10; gap++) for (let hold = 1; hold <= 8; hold++) {
    const r = simulate(rule, gap, hold, 120, true);
    for (let t = 0; t < 120; t++) {
      const readers = r.reads.filter((x) => x.start !== null && x.start <= t && x.end! > t).length;
      const w = r.writer!.start !== null && r.writer!.start <= t && r.writer!.end! > t ? 1 : 0;
      if (rule === "mutex") assert.ok(readers + w <= 1);
      else if (rule === "sem") assert.ok(readers + w <= PERMITS);
      else assert.ok(!(w && readers));
    }
  }
});

test(T + "short reads favour the mutex, long reads the shared lock", () => {
  assert.ok(readRate("mutex", 20) > readRate("rw", 20));
  assert.ok(readRate("rw", 200) > readRate("mutex", 200));
  assert.ok(readRate("rw", 20_000) / readRate("mutex", 20_000) > 7.5);
});

test(T + "tried rules are remembered once, wait needs a published write, reset clears", () => {
  const s = run(init(), { type: "wait" }, { type: "rule", rule: "mutex" }, { type: "rule", rule: "readers" }, { type: "publish" }, { type: "rule", rule: "writer" }, { type: "rule", rule: "writer" });
  assert.deepEqual(s.tried, ["readers", "writer"]);
  assert.equal(init().horizon, WINDOW);
  assert.equal(run(s, { type: "gap", gap: 99 }).gap, 10);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
