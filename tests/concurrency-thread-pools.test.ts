import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, DESIGNS, PAGES, TRAFFICS, facts, factsOf, init, revealed, simulate, step, verdict, type Action, type State } from "../src/playgrounds/concurrency-thread-pools/model.ts";

const T = "concurrency-thread-pools: ";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const SIZES = [2, 4, 6, 8, 10];

test(T + "3 statements finish in 150 ms on 4 workers; 4 statements stop the pool for ever", () => {
  assert.equal(factsOf(init()).slowest, 150);
  const s = run(init(), { type: "guess", guess: "little" }, { type: "traffic", traffic: "4" });
  const f = factsOf(s);
  assert.ok(f.frozen);
  assert.equal(f.done, 0);
  assert.equal(f.frozenAt, 10);
  assert.equal(ANSWER, "never");
  assert.ok(revealed(s));
  assert.match(verdict(s).text, /All 4 workers wait/);
  assert.ok(facts(simulate("same", "4", 4, "none", 2000)).frozen, "still stuck much later");
});

test(T + "a burst stops the shared pool exactly when there are at least as many statements as workers", () => {
  for (const t of ["3", "4", "8"] as const) for (const w of SIZES) {
    assert.equal(facts(simulate("same", t, w, "none")).frozen, Number(t) >= w, `${t} on ${w}`);
  }
});

test(T + "a bigger pool moves the limit: 6 workers survive 4 at once and stop at 8", () => {
  const s = run(init(), { type: "size", size: 6 }, { type: "traffic", traffic: "4" });
  assert.equal(factsOf(s).frozen, false);
  assert.equal(factsOf(s).slowest, 120);
  assert.ok(factsOf(run(s, { type: "traffic", traffic: "8" })).frozen);
});

test(T + "the same threads split in two pools, or without waiting, never stop", () => {
  for (const d of ["split", "chain"] as const) for (const t of TRAFFICS) for (const w of SIZES) for (const b of ["none", "4"] as const) {
    assert.equal(facts(simulate(d, t, w, b, 400)).frozen, false);
  }
  assert.equal(facts(simulate("split", "4", 4, "none")).slowest, 140);
  assert.equal(facts(simulate("chain", "4", 4, "none")).slowest, 90);
});

test(T + "a bound does not cure the shared pool", () => {
  assert.ok(facts(simulate("same", "4", 4, "4")).frozen);
});

test(T + "steady rush: no bound means growing waits, a bound means quick refusals", () => {
  const open = facts(simulate("split", "stream", 4, "none")), shut = facts(simulate("split", "stream", 4, "4"));
  assert.deepEqual([open.done, open.refused, open.open, open.slowest], [18, 0, 42, 390]);
  assert.deepEqual([shut.done, shut.refused, shut.slowest], [18, 36, 180]);
  const later = (b: "none" | "4") => facts(simulate("split", "stream", 4, b, 600)).slowest!;
  assert.ok(later("none") > 3000);
  assert.equal(later("4"), 180);
});

test(T + "every page is rendered once and no work is invented", () => {
  for (const d of DESIGNS) for (const t of ["3", "4", "8"] as const) for (const w of SIZES) {
    const r = simulate(d, t, w, "none", 200), f = facts(r);
    if (f.frozen) continue;
    assert.equal(f.done, Number(t));
    assert.equal(r.cells.flat().filter((c) => c === "page").length, Number(t) * PAGES * 2);
    assert.equal(r.cells.flat().filter((c) => c === "load").length, Number(t));
    assert.equal(r.cells.flat().filter((c) => c === "join").length, Number(t));
  }
});

test(T + "sizes snap to the slider, the guess is fixed once revealed, reset clears", () => {
  let s = run(init(), { type: "size", size: 99 });
  assert.equal(s.size, 10);
  s = run(init(), { type: "traffic", traffic: "8" }, { type: "guess", guess: "never" });
  assert.equal(s.guess, null);
  assert.deepEqual(s.stopped, { size: 4, traffic: "8" });
  assert.deepEqual(run(s, { type: "reset" }), init());
});
