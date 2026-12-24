import { test } from "node:test";
import assert from "node:assert/strict";
import {
  N, QUESTIONS, eventTime, flip, halvings, init, label, middle, scanTests, solved, step, summary, truth, valueReport, valueSearch, wrong,
  type Action, type Question, type State,
} from "../src/playgrounds/algorithms-binary-search/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const Q = Object.keys(QUESTIONS) as Question[];
const rounds = (q: Question) => {
  const out: State[] = [];
  let s = step(init(), { type: "question", q });
  do { out.push(s); s = step(s, { type: "again" }); } while (s.round !== 0);
  return out;
};

test("boundary: halving finds the first yes in every one-flip round, within 6 tests", () => {
  for (const q of Q.filter((x) => x !== "relapse")) for (const s of rounds(q)) {
    const t = step(s, { type: "finish" });
    assert.ok(solved(t) && !wrong(t), `${q} ${s.round}`);
    assert.equal(t.lo, flip(q, s.round));
    assert.ok(t.tests.length <= 6);
    if (t.lo < N) assert.ok(truth(q, s.round, t.lo));
    if (t.lo > 0) assert.ok(!truth(q, s.round, t.lo - 1));
  }
});

test("boundary: any order of tests by hand ends at the same place", () => {
  for (const s0 of rounds("build")) for (const jump of [1, 5, 17, 29]) {
    let s = s0;
    while (!solved(s)) s = step(s, { type: "test", i: s.lo + (jump % (s.hi - s.lo)) });
    assert.equal(s.lo, flip("build", s.round));
    assert.ok(s.byHand);
  }
});

test("boundary: the guided run, 41 in six tests against 42 by scanning", () => {
  let s = init();
  while (!solved(s)) s = step(s, { type: "test", i: middle(s) });
  assert.equal(s.tests.length, 6);
  assert.equal(label("build", 0, s.lo), "#453");
  assert.equal(scanTests("build", 0), 42);
  assert.ok(s.done.six && s.revealed);
  assert.match(summary(s), /6 tests, 24 minutes.*42 tests, 3 hours/);
});

test("boundary: one test settles a whole side, and settled candidates are not tested again", () => {
  const s = step(init(), { type: "test", i: 31 });
  assert.deepEqual([s.lo, s.hi], [32, N]);
  assert.match(s.note, /settles 31 others/);
  const t = step(s, { type: "test", i: 10 });
  assert.equal(t.tests.length, 1);
  assert.match(t.note, /No need/);
});

test("boundary: a round with no slow build answers N", () => {
  const s = step(rounds("build").find((x) => flip("build", x.round) === N)!, { type: "finish" });
  assert.equal(s.lo, N);
  assert.ok(!wrong(s) && s.done.none);
  assert.match(summary(s), /answered 63/);
});

test("boundary: with two slow stretches the search is convincing and wrong", () => {
  const s = run(init(), { type: "question", q: "relapse" }, { type: "finish" });
  assert.ok(wrong(s) && s.done.wrong);
  assert.equal(s.lo, 45);
  assert.equal(scanTests("relapse", 0), 14);
  assert.ok(truth("relapse", 0, 45) && !truth("relapse", 0, 44), "it really is a flip");
  assert.match(summary(s), /#457.*#425/);
});

test("boundary: events are sorted, and a value search misses or lands inside the repeats", () => {
  for (const s of rounds("event")) for (let i = 1; i < N; i++) {
    assert.ok(eventTime(s.round, i) >= eventTime(s.round, i - 1));
    assert.equal(truth("event", s.round, i), eventTime(s.round, i) >= 0);
  }
  assert.equal(valueSearch(0), 31);
  assert.equal(flip("event", 0), 27);
  assert.match(valueReport(rounds("event")[0])!, /4 earlier events/);
  assert.equal(valueSearch(1), null);
  assert.match(valueReport(rounds("event")[1])!, /not found.*14:05:02/);
  assert.equal(valueReport(init()), null);
});

test("boundary: halving counts", () => {
  assert.deepEqual([halvings(63), halvings(1_000), halvings(1_000_000)], [6, 10, 20]);
});

test("boundary: guards, reset and every summary", () => {
  const s = run(init(), { type: "predict", value: "32" }, { type: "finish" }, { type: "predict", value: "6" });
  assert.equal(s.prediction, "32");
  assert.ok(!s.done.six, "the machine picked");
  assert.equal(step(s, { type: "test", i: 3 }), s);
  assert.equal(step(init(), { type: "test", i: -1 }).tests.length, 0);
  assert.deepEqual(step(s, { type: "reset" }), init());
  for (const q of Q) for (const r of rounds(q)) {
    const t = step(r, { type: "finish" });
    assert.ok(!/NaN|undefined/.test(summary(t) + t.note + (valueReport(t) ?? "")), summary(t));
  }
});
