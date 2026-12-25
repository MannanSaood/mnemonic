import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DAYS, LIMIT, best, clash, expensivePick, greedy, init, loses, shrink, step, summary, trial, verdict, worth,
  type Action, type Booking, type State,
} from "../src/playgrounds/algorithms-greedy-algorithms/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const add = (from: number, last: number): Action[] => [{ type: "hour", h: from }, { type: "hour", h: last }];
const names = (p: readonly Booking[]) => p.map((b) => `${b.s}-${b.e}`).join(" ");

test("greedy: a short booking across two others breaks shortest first", () => {
  const s = run(init(), { type: "predict", value: "finish" }, ...add(12, 13));
  assert.equal(names(greedy(s.day, "short")), "16-18 12-14");
  assert.equal(best(s.day, "count").length, 3);
  const bad = expensivePick(s.day, "short", "count")!;
  assert.equal(names([bad.pick]), "12-14");
  assert.equal(names(bad.out), "10-13 13-16");
  assert.deepEqual(s.broken, { short: { got: 2, top: 3, size: 4 } });
  assert.ok(s.revealed);
  assert.match(verdict(s), /12–14 was the expensive pick\. It brings in 1 booking and pushes out 2/);
  assert.match(summary(s), /Shortest first lost a day of 4 requests: it got 2 bookings, and 3 were possible/);
});

test("greedy: a booking for the whole day breaks earliest start", () => {
  const s = run(init(), ...add(12, 13), { type: "restart" }, ...add(9, 17));
  assert.equal(greedy(s.day, "start").length, 1);
  assert.deepEqual(s.broken.start, { got: 1, top: 3, size: 4 });
  assert.equal(greedy(s.day, "finish").length, 3);
  assert.equal(s.broken.finish, undefined);
});

test("greedy: with hours as the goal, the same day breaks earliest finish", () => {
  const s = run(init(), ...add(9, 17), { type: "rule", rule: "finish" }, { type: "goal", goal: "hours" });
  assert.deepEqual(s.broken.finish, { got: 8, top: 9, size: 4 });
  assert.match(verdict(s), /10–13 was the expensive pick\. It brings in 3 hours and pushes out 9/);
  assert.match(summary(s), /no swap argument/);
});

test("greedy: 1,000 random days beat two rules and never earliest finish", () => {
  let seed = 7;
  for (let i = 0; i < 5; i++) {
    const t = trial("count", seed);
    seed = t.seed;
    assert.equal(t.result.lost.finish, 0);
    assert.ok(t.result.lost.short > 0 && t.result.lost.start > t.result.lost.short);
    assert.equal(t.result.smallest.short!.length, 3);
    assert.equal(t.result.smallest.start!.length, 3);
  }
  assert.ok(trial("hours", 7).result.lost.finish > 0);
  const s = run(init(), { type: "random" }, { type: "load", rule: "short" });
  assert.equal(s.day.length, 3);
  assert.ok(loses(s.day, "short", "count"));
  assert.equal(s.rule, "short");
  assert.equal(s.days, DAYS + 2);
});

test("greedy: an expensive pick exists exactly when the rule loses, and never for earliest finish", () => {
  const slots: Booking[] = [];
  for (let s = 9; s < 14; s++) for (let e = s + 1; e <= 14; e++) slots.push({ id: slots.length, s, e });
  const lost = { short: 0, start: 0, finish: 0 };
  for (let mask = 0; mask < 1 << 15; mask += 1) {
    if (mask % 7) continue; // a seventh of all days is enough here
    const day = slots.filter((_, i) => (mask >> i) & 1);
    if (day.length > LIMIT) continue;
    for (const r of ["short", "start", "finish"] as const) {
      const bad = expensivePick(day, r, "count");
      assert.equal(bad !== null, loses(day, r, "count"));
      if (bad) { lost[r]++; assert.ok(bad.out.length >= 2); assert.equal(worth(bad.plan, "count"), best(day, "count").length); }
    }
  }
  assert.ok(lost.short > 0 && lost.start > 0);
  assert.equal(lost.finish, 0);
});

test("greedy: plans never clash, shrink keeps the loss", () => {
  const day = run(init(), ...add(12, 13), ...add(9, 9), ...add(14, 16)).day;
  for (const p of [best(day, "count"), best(day, "hours"), greedy(day, "short")]) for (const a of p) for (const b of p) assert.ok(a === b || !clash(a, b));
  const small = shrink(day, "short", "count");
  assert.ok(loses(small, "short", "count") && small.length === 3);
});

test("greedy: guards, limit, prediction lock and reset", () => {
  const a = init();
  assert.equal(step(a, { type: "hour", h: 18 }), a);
  assert.equal(step(a, { type: "remove", id: 99 }), a);
  assert.equal(step(a, { type: "load", rule: "short" }), a);
  assert.equal(summary(a), "");
  let s = a;
  for (let i = 0; i < 9; i++) s = run(s, ...add(9, 9));
  assert.equal(s.day.length, LIMIT);
  assert.equal(s.from, null);
  assert.equal(names(run(a, ...add(13, 12)).day.slice(-1)), "12-14");
  s = run(a, { type: "predict", value: "none" }, { type: "random" }, { type: "predict", value: "finish" });
  assert.equal(s.prediction, "none");
  s = run(a, ...a.day.map((b): Action => ({ type: "remove", id: b.id })));
  assert.equal(verdict(s), "No requests yet.");
  assert.deepEqual(step(s, { type: "reset" }), init());
});
