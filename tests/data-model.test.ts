import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EXPRS, GOALS, METHODS, OPTIONS, START_DEFS, evaluate, init, score, step, takeaway,
  type Action, type Defs, type State,
} from "../src/playgrounds/data-model/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const none = Object.fromEntries(METHODS.map((m) => [m, false])) as Defs;
const all = Object.fromEntries(METHODS.map((m) => [m, true])) as Defs;
const only = (...ms: (keyof Defs)[]) => ({ ...none, ...Object.fromEntries(ms.map((m) => [m, true])) }) as Defs;

test("data-model: every outcome is one of the options the reader can pick", () => {
  for (const d of [none, all, START_DEFS, only("__getitem__"), only("__iter__"), only("__len__"), only("__hash__")]) {
    for (const p of [false, true]) for (const e of EXPRS) {
      const o = evaluate(e, d, p);
      assert.ok(OPTIONS[e].some((x) => x.value === o.id), `${e} → ${o.id}`);
      assert.ok(o.hops[0].kind === "look", "every lookup starts at the type");
    }
  }
});

test("data-model: the starting draft iterates through __getitem__ and stops at IndexError", () => {
  const o = evaluate("for", START_DEFS, false);
  assert.equal(o.id, "getitem");
  assert.ok(o.fallback);
  assert.match(o.hops.at(-1)!.text, /__getitem__\(page, 3\) raises IndexError/);
  assert.equal(evaluate("for", only("__iter__", "__getitem__"), false).id, "iter", "__iter__ wins when both exist");
  assert.equal(evaluate("for", none, false).result, "TypeError: 'Page' object is not iterable");
});

test("data-model: in tries __contains__, then __iter__, then __getitem__", () => {
  assert.equal(evaluate("in", all, false).id, "contains");
  assert.equal(evaluate("in", only("__iter__", "__getitem__"), false).id, "iter");
  assert.equal(evaluate("in", only("__getitem__"), false).id, "getitem");
  assert.equal(evaluate("in", none, false).result, "TypeError: argument of type 'Page' is not iterable");
});

test("data-model: an empty page with neither __bool__ nor __len__ is true, and the export loops", () => {
  const o = evaluate("truth", START_DEFS, false);
  assert.equal(o.id, "default");
  assert.ok(o.bug && !o.error);
  assert.equal(evaluate("truth", only("__len__"), false).id, "len");
  assert.equal(evaluate("truth", only("__bool__", "__len__"), false).id, "bool", "__bool__ is tried first");
  assert.equal(evaluate("truth", START_DEFS, true).id, "default", "an instance __len__ does not help");
});

test("data-model: special methods are looked up on the type, so an instance __len__ is ignored", () => {
  const o = evaluate("len", none, true);
  assert.equal(o.id, "error");
  assert.equal(o.result, "TypeError: object of type 'Page' has no len()");
  assert.ok(o.hops.some((h) => h.kind === "skip"));
  assert.equal(evaluate("len", only("__len__"), true).id, "hook");
});

test("data-model: __eq__ without __hash__ makes pages unhashable; neither means identity", () => {
  assert.equal(evaluate("hash", START_DEFS, false).result, "TypeError: unhashable type: 'Page'");
  assert.equal(evaluate("hash", only("__eq__", "__hash__"), false).id, "hook");
  const id = evaluate("hash", none, false);
  assert.equal(id.id, "identity");
  assert.ok(id.bug);
  const eq = evaluate("eq", none, false);
  assert.equal(eq.id, "identity");
  assert.equal(eq.result, "False");
  assert.ok(evaluate("hash", only("__hash__"), false).bug, "hash without eq still cannot dedupe");
});

test("data-model: sorted needs __lt__; with needs __enter__/__exit__", () => {
  assert.equal(evaluate("sorted", START_DEFS, false).result, "TypeError: '<' not supported between instances of 'Page' and 'Page'");
  assert.equal(evaluate("sorted", only("__lt__"), false).id, "hook");
  assert.equal(evaluate("with", START_DEFS, false).result, "TypeError: 'Page' object does not support the context manager protocol");
  assert.equal(evaluate("with", only("__enter__"), false).id, "hook");
  assert.equal(evaluate("index", only("__iter__"), false).id, "error", "iterable is not subscriptable");
});

test("data-model: predict first, run once per round, any change starts a new round", () => {
  let s = run(init(), { type: "run" });
  assert.equal(s.history.length, 0, "no run without a prediction");
  s = run(s, { type: "guess", guess: "getitem" }, { type: "run" });
  assert.equal(s.history.length, 1);
  assert.ok(s.shown!.correct);
  s = run(s, { type: "guess", guess: "iter" }, { type: "run" });
  assert.equal(s.history.length, 1, "the guess is locked after the run");
  assert.equal(s.shown!.guess, "getitem");
  s = run(s, { type: "toggle", method: "__iter__" });
  assert.equal(s.shown, null);
  assert.equal(s.guess, null);
  s = run(s, { type: "guess", guess: "nonsense" });
  assert.equal(s.guess, null, "only listed options are accepted");
});

test("data-model: the guided scenarios meet every challenge and the takeaway uses the reader's numbers", () => {
  let s = init();
  assert.equal(takeaway(s.history), null);
  // 1. Iterate the first draft.
  s = run(s, { type: "pick", expr: "for" }, { type: "guess", guess: "iter" }, { type: "run" });
  assert.equal(s.shown!.correct, false);
  // 2. The empty last page is true; add __len__ and it stops.
  s = run(s, { type: "pick", expr: "truth" }, { type: "guess", guess: "len" }, { type: "run" });
  assert.equal(s.shown!.outcome.id, "default");
  s = run(s, { type: "toggle", method: "__len__" }, { type: "guess", guess: "len" }, { type: "run" });
  assert.equal(s.shown!.correct, true);
  // 3. seen.add fails, then works with __hash__.
  s = run(s, { type: "pick", expr: "hash" }, { type: "guess", guess: "error" }, { type: "run" });
  assert.equal(s.shown!.outcome.error, true);
  s = run(s, { type: "toggle", method: "__hash__" }, { type: "guess", guess: "hook" }, { type: "run" });
  // 4. An instance __len__ does nothing for len().
  s = run(s, { type: "toggle", method: "__len__" }, { type: "patch" }, { type: "pick", expr: "len" }, { type: "guess", guess: "instance" }, { type: "run" });
  assert.equal(s.shown!.outcome.id, "error");
  assert.ok(GOALS.every((g) => g.met(s.history)));
  const sc = score(s.history);
  assert.deepEqual(sc, { runs: 6, right: 3, fallbacks: 3, errors: 2, silent: 1, exprs: 4 });
  const t = takeaway(s.history)!;
  assert.match(t, /^You predicted 3 of 6 lookups across 4 kinds of expression\. 3 runs took a fallback, 2 runs ended in TypeError, and 1 run raised nothing/);
  assert.match(t, /type\(page\)/);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
