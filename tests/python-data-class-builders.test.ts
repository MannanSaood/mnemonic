import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGES, allGood, init, methods, money, outcome, revealed, source, step, type Action, type Options, type State,
} from "../src/playgrounds/python-data-class-builders/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const met = (s: State, id: string) => CHALLENGES.find((c) => c.id === id)!.met(s);
const opt = (o: Partial<Options>): Options => ({ eq: true, frozen: false, currency: true, lines: "factory", ...o });
const by = (o: Partial<Options>) => Object.fromEntries(methods(opt(o)).map((m) => [m.name, m.by]));

// The methods found in the class's own __dict__ in CPython 3.13, for each pair of options.
test("python-data-class-builders: the methods match CPython", () => {
  assert.deepEqual([by({}).__eq__, by({}).__hash__, by({}).__setattr__], ["written", "none", "inherited"]);
  assert.deepEqual([by({ frozen: true }).__eq__, by({ frozen: true }).__hash__, by({ frozen: true }).__setattr__], ["written", "written", "written"]);
  assert.deepEqual([by({ eq: false }).__eq__, by({ eq: false }).__hash__], ["inherited", "inherited"]);
  assert.deepEqual([by({ eq: false, frozen: true }).__hash__, by({ eq: false, frozen: true }).__setattr__], ["inherited", "written"]);
});

test("python-data-class-builders: scenario, a plain dataclass cannot be counted", () => {
  const s = play(init(), { type: "guess", guess: "merged" }, { type: "run" });
  assert.equal(s.last!.outcome.mergeError, "TypeError: unhashable type: 'Line'");
  assert.ok(revealed(s));
  assert.equal(play(s, { type: "guess", guess: "error" }).guess, "merged", "the guess is final");
});

test("python-data-class-builders: scenario, frozen makes the right bill", () => {
  const s = play(init(), { type: "frozen", on: true }, { type: "run" });
  assert.deepEqual(s.last!.outcome.rows!.map((r) => [r.quantity, money(r.line, r.quantity)]), [[2, "$60.00"], [1, "€30.00"]]);
  assert.ok(allGood(s.last!.outcome) && met(s, "good"));
});

test("python-data-class-builders: scenario, eq=False merges nothing and says nothing", () => {
  const s = play(init(), { type: "eq", on: false }, { type: "run" });
  assert.equal(s.last!.outcome.rows!.length, 3);
  assert.equal(s.last!.outcome.mergeError, null);
  assert.ok(met(s, "apart"));
});

test("python-data-class-builders: a field left out of the comparison bills euros as dollars", () => {
  const s = play(init(), { type: "frozen", on: true }, { type: "currency", on: false }, { type: "run" });
  assert.deepEqual(s.last!.outcome.rows!.map((r) => money(r.line, r.quantity)), ["$90.00"]);
  assert.ok(met(s, "money"));
});

test("python-data-class-builders: scenario, a list default is refused and a plain object is shared", () => {
  assert.match(outcome(opt({ lines: "literal" })).classError!, /^ValueError: mutable default <class 'list'> for field lines/);
  const s = play(init(), { type: "lines", lines: "object" }, { type: "run" });
  assert.equal(s.last!.outcome.april, 1);
  assert.ok(met(s, "shared"));
  assert.equal(outcome(opt({})).april, 0);
});

test("python-data-class-builders: the source follows the options, and runs are kept once each", () => {
  assert.equal(source(opt({ eq: false, frozen: true }))[0], "@dataclass(eq=False, frozen=True)");
  assert.equal(source(opt({}))[0], "@dataclass");
  const s = play(init(), { type: "run" }, { type: "run" });
  assert.equal(s.runs.length, 1);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
