import { test } from "node:test";
import assert from "node:assert/strict";
import { CHALLENGES, day, init, shown, source, step, tally, type Action, type State } from "../src/playgrounds/python-first-class-functions/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const met = (s: State, id: string) => CHALLENGES.find((c) => c.id === id)!.met(s);
const all: Action = { type: "all" };

test("python-first-class-functions: scenario, defaults in the def line are made at 08:00 and shared", () => {
  const s = play(init(), { type: "guess", guess: "call" }, all);
  assert.ok(s.revealed);
  assert.deepEqual(shown(s).filter((m) => m.booked).map((m) => m.booked), ["08:00", "08:00"]);
  assert.deepEqual(shown(s)[2].mailed, ["ana", "ben"]);
  assert.deepEqual([s.early!.wrongTimes, s.early!.strangers], [2, 1]);
});

test("python-first-class-functions: scenario, defaults in the body are made per call", () => {
  const s = play(init(), all, { type: "code", code: { defaults: "body" } }, all);
  assert.deepEqual(shown(s).filter((m) => m.booked).map((m) => m.booked), ["09:15", "14:30"]);
  assert.deepEqual([s.late!.wrongTimes, s.late!.strangers], [0, 0]);
  assert.ok(met(s, "time"));
});

test("python-first-class-functions: scenario, parentheses in the table stop the start", () => {
  const s = play(init(), { type: "code", code: { entry: "call" } }, all);
  assert.equal(shown(s).length, 1);
  assert.match(shown(s)[0].result, /missing 1 required positional argument: 'event'/);
  assert.ok(met(s, "crash"));
  assert.equal(s.early, null);
  assert.equal(s.revealed, false);
});

test("python-first-class-functions: scenario, the refund line gets the refund booked", () => {
  let s = play(init(), all);
  assert.equal(s.early!.refunds, 0);
  s = play(s, { type: "code", code: { refund: true } }, all);
  assert.equal(s.early!.refunds, 1);
  assert.ok(met(s, "refund"));
  assert.match(shown(s)[0].result, /payment and refund/);
});

test("python-first-class-functions: stepping, changing code and reset", () => {
  let s = play(init(), { type: "next" }, { type: "next" });
  assert.equal(shown(s).length, 2);
  assert.equal(s.revealed, false);
  s = play(s, { type: "next" });
  assert.ok(s.revealed);
  assert.equal(play(s, { type: "guess", guess: "start" }).guess, null);
  assert.equal(play(s, { type: "code", code: { refund: true } }).at, 0);
  assert.equal(play(s, all, all).at, 4);
  assert.deepEqual(play(s, { type: "reset" }), init());
});

test("python-first-class-functions: the shown code matches the choices", () => {
  assert.match(source({ defaults: "def", entry: "call", refund: false }).join("\n"), /mark_paid\(\),/);
  assert.match(source({ defaults: "body", entry: "name", refund: true }).join("\n"), /book_refund/);
  assert.equal(tally(day({ defaults: "body", entry: "name", refund: true })).refunds, 1);
  assert.equal(tally([]).started, true);
});
