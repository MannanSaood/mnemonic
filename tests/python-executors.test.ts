import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGES, TIMES, WORKERS, init, outcome, revealed, source, step, type Action, type State,
} from "../src/playgrounds/python-executors/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const met = (s: State, id: string) => CHALLENGES.find((c) => c.id === id)!.met(s.runs);
const fates = (o: ReturnType<typeof outcome>) => o.tasks.map((t) => t.fate[0]).join("");

test("python-executors: scenario, a lost future gives a wrong log line", () => {
  const s = play(init(), { type: "guess", guess: "raises" }, { type: "run" });
  const o = s.last!.outcome;
  assert.ok(revealed(s));
  assert.equal(o.log, "archived 8 invoices");
  assert.deepEqual([o.stored, o.failed, o.unheard, o.raised], [7, 1, [3], null]);
  assert.equal(play(s, { type: "guess", guess: "eight" }).guess, "raises", "the guess is final");
});

test("python-executors: scenario, map reports invoice 3, hides 6 and never tries 7 and 8", () => {
  const s = play(init(), { type: "toggle", id: 6 }, { type: "collect", collect: "map" }, { type: "run" });
  const o = s.last!.outcome;
  assert.deepEqual([o.raised, o.unheard, o.log, o.cancelled], [3, [6], null, 2]);
  assert.equal(fates(o), "ssfssfcc");
  assert.equal(o.tasks[2].heardAt, 200, "invoice 3 failed at 90 ms, but invoice 2 comes first");
  assert.ok(met(s, "second") && met(s, "never"));
});

test("python-executors: scenario, asking each future hears every failure", () => {
  const s = play(init(), { type: "toggle", id: 6 }, { type: "run" }, { type: "collect", collect: "each" }, { type: "run" });
  const o = s.last!.outcome;
  assert.deepEqual([o.log, o.unheard, o.cancelled], ["archived 6 of 8 invoices", [], 0]);
  assert.ok(met(s, "lie") && met(s, "all"));
});

test("python-executors: scenario, a bigger pool leaves fewer uploads untried under map", () => {
  const untried = [1, 2, 3, 4].map((workers) => outcome({ collect: "map", workers, fails: [3] }).cancelled);
  assert.deepEqual(untried, [4, 3, 2, 0]);
});

test("python-executors: workers never overlap, and nothing is lost without a failure", () => {
  for (const collect of ["submit", "map", "each"] as const) for (const workers of [1, 2, 3, 4]) {
    const o = outcome({ collect, workers, fails: [] });
    assert.equal(o.stored, TIMES.length);
    for (let w = 0; w < workers; w++) {
      const mine = o.tasks.filter((t) => t.worker === w);
      mine.forEach((t, i) => i && assert.equal(t.start, mine[i - 1].end));
    }
  }
  assert.equal(outcome({ collect: "submit", workers: 1, fails: [] }).end, TIMES.reduce((a, b) => a + b));
});

test("python-executors: controls are clamped, the source follows, reset restores", () => {
  const s = play(init(), { type: "workers", workers: 99 }, { type: "toggle", id: 3 }, { type: "toggle", id: 42 });
  assert.equal(s.config.workers, WORKERS.max);
  assert.deepEqual(s.config.fails, []);
  assert.match(source(s.config)[0], /ThreadPoolExecutor\(4\)/);
  assert.deepEqual(play(s, { type: "run" }, { type: "reset" }), init());
});
