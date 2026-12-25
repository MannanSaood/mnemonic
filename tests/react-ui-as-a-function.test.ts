import { test } from "node:test";
import assert from "node:assert/strict";
import { FACTS, FRAGILE, bits, broken, fromBits, init, possible, revealed, step, view, type Action, type EventId, type State } from "../src/playgrounds/react-ui-as-a-function/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const ev = (...ids: EventId[]): Action[] => ids.map((event) => (event === "pay" ? { type: "press", side: "hand" } : { type: "event", event }));

test("react-ui-as-a-function: five facts make 32 combinations and each has one screen", () => {
  const all = Array.from({ length: 32 }, (_, n) => n);
  assert.deepEqual(all.map((n) => bits(fromBits(n))), all);
  for (const n of all) { const f = fromBits(n); if (f.sending || !f.card || !f.online || f.paid) assert.equal(view(f).payOn, false); }
  assert.equal(FACTS.length, 5);
});

test("react-ui-as-a-function: the usual order of events shows no fault", () => {
  const s = go(init(), ...ev("card", "pay", "yes"));
  assert.ok(!broken(s) && s.wrong.length === 0 && view(s.facts).receipt);
});

test("react-ui-as-a-function: a lost connection during a payment lets the customer pay twice", () => {
  let s = go(init(), ...ev("card", "pay", "drop"));
  assert.ok(!broken(s) && !revealed(s));
  s = go(s, ...ev("back"));
  assert.ok(broken(s) && revealed(s) && s.hand.payOn);
  assert.equal(go(s, { type: "press", side: "view" }), s, "the described form does not send");
  assert.deepEqual(go(s, { type: "press", side: "hand" }).faults, ["twice"]);
});

test("react-ui-as-a-function: one repair is not enough, three are", () => {
  const s = go(init(), { type: "repair", event: "back" }, ...ev("card", "pay", "drop", "back"));
  assert.ok(!broken(s));
  assert.ok(broken(go(s, ...ev("drop", "no"))), "the declined handler ignores the connection");
  const seen = new Set<string>();
  const walk = (x: State, depth: number) => {
    const key = JSON.stringify([x.facts, x.hand]);
    if (depth === 0 || seen.has(key)) return;
    seen.add(key);
    assert.ok(!broken(x), key);
    for (const e of ["card", "clear", "pay", "no", "yes", "drop", "back"] as EventId[]) if (e === "pay" || possible(x.facts, e)) walk(go(x, ...ev(e)), depth - 1);
  };
  walk(go(init(), ...FRAGILE.map((event): Action => ({ type: "repair", event }))), 40);
  assert.ok(seen.size > 8);
});
