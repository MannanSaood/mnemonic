import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LINKS, N, atScale, climb, depth, groupsText, init, linksDone, misplaced, question, rootOf, step, summary,
  type Action, type State,
} from "../src/playgrounds/algorithms-union-find/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const built = (rule: "small" | "large", ...more: Action[]) => run(init(), { type: "rest", rule }, ...more);

test("union-find: smaller under larger keeps every record one step away", () => {
  const s = built("small", { type: "all" });
  assert.equal(depth(s), 1);
  assert.deepEqual(s.passes, [11]);
  assert.match(summary(s), /down 11 times.*took 11 steps.*stayed flat/);
});

test("union-find: larger under smaller builds a chain of 11", () => {
  const s = built("large", { type: "all" });
  assert.equal(depth(s), 11);
  assert.deepEqual(s.passes, [66]);
  assert.match(summary(s), /down 66 times.*always underneath, it is 11 steps/);
});

test("union-find: shortening pays for the chain once", () => {
  const s = built("large", { type: "shorten", on: true }, { type: "all" }, { type: "all" });
  assert.deepEqual(s.passes, [21, 11]);
  assert.equal(depth(s), 1);
  assert.match(summary(s), /last round took 11 steps/);
  const one = built("large", { type: "shorten", on: true }, { type: "look", id: 2 });
  assert.equal(one.steps, 11);
  assert.equal(climb(one.parent, 1).length - 1, 1);
});

test("union-find: any hand-made choices give the same groups, and moved records add up to the climb", () => {
  for (let bits = 0; bits < 2048; bits++) {
    let s = init(), i = 0;
    for (let q = question(s); q; q = question(s)) s = step(s, { type: "under", child: bits & (1 << i++) ? q.a : q.b });
    const root = rootOf(s.parent, 1);
    for (let r = 1; r <= N; r++) assert.equal(rootOf(s.parent, r), root);
    assert.equal(s.merges.reduce((n, m) => n + m.moved, 0), step(s, { type: "all" }).steps);
  }
});

test("union-find: a link inside a group merges nothing", () => {
  const s = run(init(), ...[2, 3, 4].map((child): Action => ({ type: "under", child })));
  assert.equal(s.next, 4);
  assert.equal(s.merges.length, 3);
  assert.match(s.note, /1–4 came next, and both already lead to 1/);
});

test("union-find: cutting the pointer leaves wrong groups, replaying the links does not", () => {
  const cut = built("small", { type: "undo", how: "cut" });
  assert.equal(groupsText(cut.parent), "[1 to 6, 8 to 12] and [7]");
  assert.ok(misplaced(cut.parent).length > 0);
  const again = step(cut, { type: "undo", how: "rebuild" });
  assert.equal(groupsText(again.parent), "[1 to 6] and [7 to 12]");
  assert.equal(misplaced(again.parent).length, 0);
  assert.equal(again.replayed, LINKS.length - 1);
  assert.equal(misplaced(built("large", { type: "undo", how: "cut" }).parent).length, 0); // the lucky case
  assert.ok(misplaced(built("large", { type: "shorten", on: true }, { type: "all" }, { type: "undo", how: "cut" }).parent).length > 0);
});

test("union-find: 2,000 records in a row", () => {
  const a = atScale(2000);
  assert.equal(a.careless, 999.5);
  assert.ok(a.shortened < 1.6 && a.sized < 1 && a.both < 1);
});

test("union-find: guards, prediction lock, restart and reset", () => {
  const a = init();
  assert.equal(step(a, { type: "all" }), a);
  assert.equal(step(a, { type: "undo", how: "cut" }), a);
  assert.equal(step(a, { type: "under", child: 9 }), a);
  assert.equal(summary(a), "");
  let s = run(built("small"), { type: "predict", value: "nine" }, { type: "all" }, { type: "predict", value: "one" });
  assert.ok(linksDone(s));
  assert.equal(s.prediction, "nine");
  s = step(s, { type: "restart" });
  assert.ok(s.revealed && s.next === 0);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
