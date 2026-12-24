import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGES, FNS, check, dollars, init, run, sameRun, step, view, type Action, type Config, type State,
} from "../src/playgrounds/python-type-hints/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const met = (s: State, id: string) => CHALLENGES.find((c) => c.id === id)!.met(s.runs);

test("python-type-hints: scenario, three hints of four, a green checker and a wrong charge", () => {
  const s = play(init(), { type: "guess", guess: "crash" }, { type: "run" });
  assert.equal(check(s.config).length, 0);
  assert.equal(run(s.config).amount, "490049004900");
  assert.equal(run(s.config).result, "wrong");
  assert.equal(dollars("490049004900"), "$4,900,490,049.00");
  assert.equal(dollars("14700"), "$147.00");
  assert.equal(view("checkout", s.config).hole, true);
});

test("python-type-hints: scenario, one hint on the boundary is enough", () => {
  let s = play(init(), { type: "run" }, { type: "hint", fn: "fetch" });
  assert.deepEqual(check(s.config).map((e) => e.fn), ["fetch"]);
  s = play(s, { type: "hint", fn: "total" }, { type: "hint", fn: "checkout" }, { type: "hint", fn: "charge" });
  assert.equal(check(s.config).length, 1);
  assert.ok(met(s, "one"));
  assert.equal(sameRun(s), 5, "five sets of hints, one result");
});

test("python-type-hints: hints never change the run", () => {
  for (const fault of ["text", "json", "swapped"] as const) for (const convert of [false, true]) {
    const results = new Set<string>();
    for (let m = 0; m < 16; m++) {
      const hints = Object.fromEntries(FNS.map((f, i) => [f, Boolean(m & (1 << i))])) as Config["hints"];
      results.add(JSON.stringify(run({ hints, fault, convert, quantity: 3 })));
    }
    assert.equal(results.size, 1);
  }
});

test("python-type-hints: scenario, raw JSON passes the checker with hints everywhere", () => {
  let s = play(init(), { type: "run" }, { type: "fault", fault: "json" }, { type: "hint", fn: "fetch" });
  assert.equal(check(s.config).length, 0);
  assert.ok(met(s, "four"));
  assert.ok(!met(s, "right"));
  s = play(s, { type: "convert" });
  assert.equal(run(s.config).amount, "14700");
  assert.ok(met(s, "right"));
  assert.equal(view("fetch", s.config).hole, false);
});

test("python-type-hints: scenario, swapped arguments need hints on both ends of the call", () => {
  let s = play(init(), { type: "run" }, { type: "fault", fault: "swapped" });
  assert.equal(check(s.config).length, 2);
  s = play(s, { type: "hint", fn: "total" });
  assert.equal(check(s.config).length, 1, "the total is Any, the customer is still a str");
  assert.ok(met(s, "swap"));
  assert.equal(check(play(s, { type: "hint", fn: "charge" }).config).length, 0);
  assert.equal(check(play(s, { type: "hint", fn: "checkout" }).config).length, 0);
  assert.equal(run(s.config).result, "rejected");
});

test("python-type-hints: one item hides the mistake, and reset restores", () => {
  const s = play(init(), { type: "run" }, { type: "quantity", quantity: 0 });
  assert.equal(s.config.quantity, 1);
  assert.deepEqual([run(s.config).result, run(s.config).luck], ["right", true]);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
