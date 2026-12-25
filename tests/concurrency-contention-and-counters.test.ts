import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, CORES, MAX_TRIED, PLACES, WORK, init, isRun, revealed, run, simulate, slotCount, step, verdict, type Action, type State } from "../src/playgrounds/concurrency-contention-and-counters/model.ts";

const T = "concurrency-contention-and-counters: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} is not near ${b}`);

test(T + "one shared counter: two cores do less than one, and more cores do not help", () => {
  near(simulate(1, 20, "one").rate, 40, 1);
  for (const c of [2, 4, 8, 16, 32]) near(simulate(c, 20, "one").rate, 20, 0.5);
  assert.equal(ANSWER, "20");
});

test(T + "a slot per core grows with the cores and never waits", () => {
  for (const c of CORES) {
    const r = simulate(c, 20, "core");
    near(r.rate / c, 40, 2);
    assert.ok(r.waiting < 0.01);
  }
});

test(T + "four slots help until more cores than slots come", () => {
  near(simulate(4, 20, "four").rate, 160, 3);
  near(simulate(8, 20, "four").rate, 80, 2);
  near(simulate(32, 20, "four").rate, 80, 2);
});

test(T + "with long work the shared counter is not the problem", () => {
  const one = simulate(32, 2000, "one"), own = simulate(32, 2000, "core");
  assert.ok(one.waiting < 0.06);
  near(one.rate / own.rate, 1, 0.01);
  assert.equal(verdict({ cores: 32, work: 2000, place: "one" }).good, true);
});

test(T + "the reported total lies between the true counts at the question and at the answer", () => {
  for (const c of CORES) for (const w of WORK) for (const p of PLACES) {
    const { asked, reported, ready } = simulate(c, w, p).total;
    assert.ok(asked <= reported && reported <= ready, `${c} ${w} ${p}: ${asked} ${reported} ${ready}`);
  }
  const t = simulate(32, 20, "core").total;
  assert.ok(t.ready - t.reported > 500, "with many slots the answer is late");
});

test(T + "a line serves one core at a time", () => {
  const adds = simulate(8, 20, "one").spans.filter((s) => s.kind === "add").sort((a, b) => a.from - b.from);
  assert.ok(adds.length > 5);
  adds.forEach((s, i) => { if (i) assert.ok(s.from >= adds[i - 1].to); });
  assert.equal(slotCount("four", 32), 4);
});

test(T + "the guided run", () => {
  let s = play(init(), { type: "guess", guess: "300" }, { type: "run" });
  assert.equal(revealed(s), false);
  assert.match(verdict(s).text, /40 million/);
  s = play(s, { type: "cores", cores: 8 });
  assert.equal(isRun(s), false);
  assert.equal(play(s, { type: "ask" }).asked, false, "no total before a run");
  s = play(s, { type: "run" });
  assert.equal(revealed(s), true);
  assert.equal(verdict(s).good, false);
  assert.match(verdict(s).text, /One core alone counts 40/);
  assert.equal(play(s, { type: "guess", guess: "20" }).guess, "300");
  s = play(s, { type: "place", place: "core" }, { type: "cores", cores: 32 }, { type: "run" }, { type: "ask" });
  assert.equal(s.asked, true);
  assert.equal(verdict(s).good, true);
  assert.ok(run(s).rate > 1200);
  assert.deepEqual(play(s, { type: "reset" }), init());
});

test(T + "runs are kept once each, and only the last few", () => {
  let s = play(init(), { type: "run" }, { type: "run" });
  assert.equal(s.tried.length, 1);
  for (const cores of CORES) for (const place of PLACES) s = play(s, { type: "cores", cores }, { type: "place", place }, { type: "run" });
  assert.equal(s.tried.length, MAX_TRIED);
});
