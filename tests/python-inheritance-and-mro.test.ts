import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGES, init, merge, mro, nextAfter, outcome, refundSource, revealed, step, type Action, type State,
} from "../src/playgrounds/python-inheritance-and-mro/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const met = (s: State, id: string) => CHALLENGES.find((c) => c.id === id)!.met(s.runs);
const ran = (s: State) => s.last!.outcome.calls.map((k) => k.name);

test("python-inheritance-and-mro: scenario, super() in Timestamped reaches Audited, not its parent", () => {
  const s = play(init(), { type: "guess", guess: "Record" }, { type: "save" });
  assert.ok(revealed(s) && met(s, "full"));
  assert.deepEqual(ran(s), ["Timestamped", "Audited", "Versioned", "Record"]);
  assert.deepEqual(nextAfter("Timestamped", s.config), { inRefund: "Audited", alone: "Record" });
});

test("python-inheritance-and-mro: scenario, one class without the call loses the row", () => {
  const s = play(init(), { type: "link", name: "Audited", link: "none" }, { type: "save" });
  const o = s.last!.outcome;
  assert.deepEqual([o.written, o.skipped, o.cutBy], [false, ["Versioned", "Record"], "Audited"]);
  assert.ok(met(s, "lost"));
});

test("python-inheritance-and-mro: scenario, calling Record by name skips Versioned, until the order changes", () => {
  let s = play(init(), { type: "link", name: "Audited", link: "record" }, { type: "save" });
  assert.deepEqual([s.last!.outcome.written, s.last!.outcome.skipped, s.last!.outcome.cutBy], [true, ["Versioned"], "Audited"]);
  assert.equal(s.last!.outcome.audit!.version, false);
  assert.ok(met(s, "quiet"));
  s = play(s, { type: "move", name: "Versioned", by: -1 }, { type: "save" });
  assert.deepEqual(s.last!.outcome.skipped, []);
  assert.equal(s.last!.outcome.audit!.version, true, "the audit entry now has the new version");
});

test("python-inheritance-and-mro: scenario, Record first is refused, or silently cuts off everything", () => {
  const first: Action[] = [1, 2, 3].map(() => ({ type: "move", name: "Record", by: -1 }));
  let s = play(init(), ...first, { type: "save" });
  assert.equal(s.last!.outcome.mro, null);
  assert.ok(met(s, "refuse"));
  s = play(s, { type: "parent", parent: "object" }, { type: "save" });
  assert.deepEqual(ran(s), ["Record"]);
  assert.equal(s.last!.outcome.cutBy, "Record");
});

// The examples come from CPython 3.13.
test("python-inheritance-and-mro: the order matches __mro__", () => {
  const c = init().config;
  assert.deepEqual(mro(c), ["Refund", "Timestamped", "Audited", "Versioned", "Record", "object"]);
  assert.deepEqual(mro({ ...c, parent: "object" }), ["Refund", "Timestamped", "Audited", "Versioned", "Record", "object"]);
  assert.equal(mro({ ...c, bases: ["Timestamped", "Record", "Audited", "Versioned"] }), null);
  assert.deepEqual(merge([["B", "A", "O"], ["C", "A", "O"], ["B", "C"]]), ["B", "C", "A", "O"]);
  assert.equal(merge([["A", "B"], ["B", "A"]]), null);
});

test("python-inheritance-and-mro: moves stop at the ends, reset restores", () => {
  const s = play(init(), { type: "move", name: "Timestamped", by: -1 });
  assert.deepEqual(s, init());
  assert.equal(refundSource(s.config), "class Refund(Timestamped, Audited, Versioned, Record): ...");
  assert.deepEqual(play(s, { type: "move", name: "Record", by: -1 }, { type: "save" }, { type: "reset" }), init());
  assert.equal(outcome(s.config).skipped.length, 0);
});
