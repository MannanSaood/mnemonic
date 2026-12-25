import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, GRACE, MODES, SIGNAL, START, init, range, simulate, step, tells, verdict, type Action, type Setup, type State } from "../src/playgrounds/concurrency-cancellation-and-shutdown/model.ts";

const T = "concurrency-cancellation-and-shutdown: ";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const sim = (part: Partial<Setup>) => simulate({ ...START, ...part });
const all: Setup[] = MODES.flatMap((mode) => [false, true].flatMap((intake) => [false, true].flatMap((exportChecks) => [false, true].flatMap((callListens) =>
  Array.from({ length: SIGNAL.max - SIGNAL.min + 1 }, (_, i) => ({ mode, intake, exportChecks, callListens, signal: SIGNAL.min + i }))))));

test(T + "exit at once cuts one to three tasks, depending on the moment", () => {
  assert.deepEqual(range(START), { min: 1, max: 3 });
  assert.equal(sim({}).cut, 3);
  assert.equal(sim({ signal: 15 }).cut, 1);
  assert.equal(sim({}).exit, 0);
});

test(T + "waiting saves the payout and cuts the two long tasks at 30 s", () => {
  const s = run(init(), { type: "guess", guess: "0" }, { type: "set", part: { mode: "wait" } });
  const r = simulate(s.setup);
  assert.ok(s.waited && r.killed);
  assert.equal(ANSWER, "2");
  assert.deepEqual(r.rows.map((x) => x.end), ["finished", "cut", "cut"]);
  assert.deepEqual([r.rows[0].at, r.rows[2].at], [4, 30]);
  assert.equal(range({ ...START, mode: "wait" }).max, 2);
});

test(T + "asking does nothing for tasks that do not look", () => {
  assert.equal(sim({ mode: "ask" }).cut, sim({ mode: "wait" }).cut);
  assert.equal(range({ ...START, mode: "ask", exportChecks: true }).max, 1);
});

test(T + "asking tasks that look ends clean at every moment, before the limit", () => {
  const u = { ...START, mode: "ask", exportChecks: true, callListens: true } as const;
  assert.deepEqual(range(u), { min: 0, max: 0 });
  for (let signal = SIGNAL.min; signal <= SIGNAL.max; signal++) {
    const r = simulate({ ...u, signal });
    assert.ok(r.exit <= 23 && !r.killed);
    assert.ok(verdict(r).good);
  }
  assert.equal(simulate(u).exit, 21);
  assert.match(tells(simulate(u).rows[1]), /Saved its progress/);
});

test(T + "taking new jobs while waiting cuts a payout that need not have started", () => {
  assert.equal(sim({ mode: "wait", intake: true, signal: 8 }).rows[0].end, "cut");
  assert.equal(range({ ...START, mode: "wait", intake: true }).max, 3);
});

test(T + "no task runs past the limit, and cells match the end", () => {
  for (const u of all) {
    const r = simulate(u);
    assert.ok(r.exit <= GRACE);
    for (const x of r.rows) {
      const on = x.cells.filter((c) => c !== "off").length;
      assert.equal(on, 8 + x.at);
      if (x.end === "finished" || x.end === "stopped") assert.notEqual(x.cells[on - 1], "half");
      assert.ok(tells(x).length > 20);
    }
  }
});

test(T + "the signal stays on the slider, and a design is listed once", () => {
  const s = run(init(), { type: "set", part: { signal: 99 } }, { type: "set", part: { mode: "wait" } }, { type: "set", part: { signal: 9 } });
  assert.equal(s.tried.length, 2);
  assert.equal(run(init(), { type: "set", part: { signal: 99 } }).setup.signal, SIGNAL.max);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
