import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, CLASSES, STEPS, actsAt, importModule, init, revealed, simplest, step, type Action, type State } from "../src/playgrounds/python-class-metaprogramming/model.ts";

const T = "python-class-metaprogramming: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test(T + "__init_subclass__ runs once for each class at import", () => {
  const o = importModule({ job: "register", hook: "sub" });
  assert.equal(o.calls, CLASSES.length);
  assert.equal(String(o.calls), ANSWER);
  assert.ok(o.ok);
});
test(T + "the decorator misses the class that nobody decorated", () => {
  assert.deepEqual(importModule({ job: "register", hook: "deco" }).done, ["Card", "Wallet"]);
});
test(T + "only a metaclass is early enough for slots and repeated names", () => {
  for (const job of ["slots", "twice"] as const) {
    assert.deepEqual(importModule({ job, hook: "sub" }).done, []);
    assert.deepEqual(importModule({ job, hook: "deco" }).done, []);
    assert.ok(importModule({ job, hook: "meta" }).ok);
    assert.equal(simplest(job), "meta");
  }
  assert.equal(simplest("register"), "sub");
});
test(T + "Python's order: prepare, body, new, __init_subclass__, decorator", () => {
  assert.deepEqual(STEPS.map((s) => s.id), ["prepare", "body", "new", "made", "sub", "deco", "name"]);
  assert.equal(actsAt("twice", "meta"), "prepare");
  assert.equal(actsAt("slots", "meta"), "new");
});
test(T + "the guided run", () => {
  const s = play(init(), { type: "guess", guess: "0" }, { type: "run" }, { type: "guess", guess: "3" });
  assert.ok(revealed(s) && s.guess === "0");
  assert.equal(play(s, { type: "run" }).tried.length, 1);
  assert.equal(play(s, { type: "hook", hook: "deco" }, { type: "run" }).tried.length, 2);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
