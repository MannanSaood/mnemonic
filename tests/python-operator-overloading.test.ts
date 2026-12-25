import { test } from "node:test";
import assert from "node:assert/strict";
import { CHALLENGES, LINES, init, run, step, summary, type Action, type LineId, type Settings, type State } from "../src/playgrounds/python-operator-overloading/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const met = (s: State, id: string) => CHALLENGES.find((c) => c.id === id)!.met(s);
const go: Action = { type: "run" };
const line = (l: LineId): Action => ({ type: "line", line: l });
const set = (settings: Partial<Settings>): Action => ({ type: "set", settings });

test("python-operator-overloading: scenario, raising means that Vat is never asked", () => {
  const s = play(init(), { type: "guess", guess: "money" }, go);
  assert.ok(s.revealed);
  assert.equal(s.last!.asks.length, 1);
  assert.equal(s.last!.ok, false);
  assert.ok(s.last!.ignored);
  assert.equal(summary(s), null);
});

test("python-operator-overloading: scenario, NotImplemented passes the question on", () => {
  const s = play(init(), go, set({ refuse: "decline" }), go);
  assert.deepEqual(s.last!.asks.map((a) => [a.side, a.answer]), [["left", "declines"], ["right", "result"]]);
  assert.equal(s.last!.outcome, "Money 119.00");
  assert.ok(met(s, "vat"));
  assert.deepEqual(summary(s), { runs: 2, questions: 3, ignored: 1 });
});

test("python-operator-overloading: scenario, sum() needs __radd__ for its 0", () => {
  let s = play(init(), line("zero"), go);
  assert.equal(s.last!.outcome, "TypeError: unsupported operand type(s) for +: 'int' and 'Money'");
  assert.ok(!met(s, "sum"));
  s = play(s, set({ money: true }), go);
  assert.equal(s.last!.outcome, "Money 100.00");
  assert.ok(met(s, "sum"));
});

test("python-operator-overloading: scenario, a subclass that overrides __radd__ is asked first", () => {
  let s = play(init(), line("estimate"), go);
  assert.equal(s.last!.outcome, "Money 105.00");
  assert.equal(s.last!.asks[0].side, "left");
  s = play(s, set({ estimate: true }), go);
  assert.equal(s.last!.outcome, "Estimate 105.00");
  assert.equal(s.last!.asks.length, 1);
  assert.ok(met(s, "first"));
});

test("python-operator-overloading: a real mistake fails either way, and one type is asked once", () => {
  const base = init().settings;
  assert.equal(run("text", base).ok, false);
  const r = run("text", { ...base, refuse: "decline" });
  assert.match(r.outcome, /'Money' and 'str'/);
  assert.equal(r.ignored, false);
  assert.equal(run("rates", { ...base, refuse: "decline" }).asks.length, 1);
  assert.equal(run("vat", { ...base, vat: false }).ignored, false);
});

test("python-operator-overloading: repeated runs count once, and reset clears", () => {
  const s = play(init(), go, go);
  assert.equal(s.runs.length, 1);
  assert.equal(play(s, set({ vat: false })).last, null);
  assert.deepEqual(play(s, { type: "reset" }), init());
  for (const l of LINES) assert.ok(run(l.id, s.settings).asks.length > 0);
});
