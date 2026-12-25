import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CASES, TOOLS, current, found, grew, grewMost, init, looks, revealed, seen, step, total, verdict, widest,
  type Action, type Layer, type State,
} from "../src/playgrounds/performance-investigation-methods/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const open = (...ids: string[]): Action[] => ids.map((id) => ({ type: "open", id }));

test("follow the time: opening the layer that grew most always reaches the cause", () => {
  for (const c of CASES) {
    let s = step(init(), { type: "case", value: c.id });
    while (current(s).parts) {
      s = step(s, { type: "open", id: grewMost(current(s)).id });
      assert.ok(verdict(s).ok);
    }
    assert.ok(found(s) && revealed(s), c.id);
    assert.ok(grew(current(s)) / total(s) > 0.9);
  }
});

test("follow the time: scenario 1, the tools explain nothing and four layers do", () => {
  let s = run(init(), ...TOOLS.map((t): Action => ({ type: "tool", id: t.id })));
  assert.equal(looks(s), 4);
  assert.ok(!found(s));
  assert.equal(total(s), 900);
  s = run(s, ...open("app", "db", "query", "rows"));
  assert.ok(found(s));
  assert.equal(grew(current(s)), 880);
  assert.equal(s.opened.length, 4);
});

test("follow the time: scenario 2, the widest layer is the wrong one in checkout", () => {
  let s = run(init(), { type: "case", value: "checkout" }, ...open("app"));
  assert.equal(widest(current(s)).id, "card");
  assert.equal(grewMost(current(s)).id, "pricing");
  const wrong = run(s, ...open("card"));
  assert.ok(!verdict(wrong).ok);
  assert.equal(grew(current(wrong)), 0);
  s = run(wrong, { type: "up", depth: 1 }, ...open("pricing", "wait"));
  assert.ok(found(s));
  assert.equal(grew(current(s)), 282);
});

test("follow the time: scenario 3, averaging over everyone hides the problem", () => {
  const s = run(init(), { type: "group", value: "all" });
  assert.ok(Math.abs(seen(s, current(s)) - current(s).normal - 45) < 1e-9);
});

test("follow the time: scenario 4, sometimes the familiar tool is right", () => {
  const hits = CASES.filter((c) => c.hit);
  assert.deepEqual(hits.map((c) => [c.id, c.hit]), [["statement", "cpu"]]);
});

test("follow the time: parts add up, answers exist, and predictions name real layers", () => {
  const all = (l: Layer): Layer[] => [l, ...(l.parts ?? []).flatMap(all)];
  for (const c of CASES) {
    const ids = all(c.root).map((l) => l.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const o of c.options) assert.ok(ids.includes(o.value));
    assert.ok(c.options.some((o) => o.value === c.answer));
    assert.ok(all(c.root).find((l) => l.id === c.answer)!.cause);
  }
  assert.deepEqual(CASES.map((c) => [c.root.normal, c.root.slow]), [[240, 1140], [620, 900], [900, 2600]]);
});

test("follow the time: reset, repeats and unknown ids", () => {
  const s = run(init(), ...open("app"), { type: "tool", id: "cpu" }, { type: "tool", id: "cpu" }, ...open("nope"));
  assert.equal(looks(s), 2);
  assert.deepEqual(step(s, { type: "reset" }), init());
  const done = run(init(), ...open("app", "db", "query", "rows"), { type: "guess", value: "own" });
  assert.equal(done.guess, null);
});
