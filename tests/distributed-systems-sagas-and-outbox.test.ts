import { test } from "node:test";
import assert from "node:assert/strict";
import { DESIGN_IDS, explain, gaps, init, play, step, type Action, type Design, type State } from "../src/playgrounds/distributed-systems-sagas-and-outbox/model.ts";

const run = (s: State, ...as: Action[]) => as.reduce(step, s);
const map = (d: Design, dedupe: boolean) => gaps(d).map((g) => play(d, g, dedupe).outcome);

test("outbox: without a crash the three designs look the same", () => {
  for (const d of DESIGN_IDS) for (const dedupe of [false, true]) {
    const r = play(d, null, dedupe);
    assert.equal(r.outcome, "fine");
    assert.deepEqual([r.world.order, r.world.messages, r.world.invoices], [true, 1, 1]);
  }
});

test("outbox: commit first loses, publish first invents, in one gap each (the predict answer)", () => {
  assert.deepEqual(map("commitFirst", false), ["fine", "lost", "fine"]);
  assert.deepEqual(map("publishFirst", false), ["fine", "invented", "fine"]);
  assert.deepEqual(map("commitFirst", true), ["fine", "lost", "fine"], "a careful consumer cannot find a missing message");
  assert.deepEqual(map("publishFirst", true), ["fine", "invented", "fine"]);
});

test("outbox: the outbox never loses or invents, and repeats in one gap until billing remembers IDs", () => {
  assert.deepEqual(map("outbox", false), ["fine", "fine", "fine", "fine", "repeated"]);
  assert.deepEqual(map("outbox", true), ["fine", "fine", "fine", "fine", "fine"]);
  assert.equal(play("outbox", 5, true).world.messages, 2, "the broker still carried two copies");
  assert.equal(play("outbox", 3, false).world.replied, false);
});

test("outbox: before the commit nothing is left behind in the outbox design", () => {
  for (const g of [1, 2]) {
    const w = play("outbox", g, false).world;
    assert.deepEqual([w.order, w.row, w.messages, w.invoices], [false, "none", 0, 0]);
  }
});

test("outbox: the guided goals can all be reached", () => {
  const s = run(init(), { type: "run", gap: 2 }, { type: "design", design: "publishFirst" }, { type: "run", gap: 2 },
    { type: "design", design: "outbox" }, { type: "run", gap: 5 }, { type: "dedupe" }, { type: "all" });
  assert.deepEqual(s.done, ["lost", "invented", "repeated", "proof"]);
  assert.equal(s.runs, 8);
  assert.deepEqual(run(s, { type: "reset" }), init());
});

test("outbox: trying every gap shows the worst one, and every result has an explanation", () => {
  assert.equal(run(init(), { type: "all" }).last!.outcome, "lost");
  for (const d of DESIGN_IDS) for (const dd of [false, true]) for (const g of [null, ...gaps(d)]) {
    const r = play(d, g, dd), text = explain(r);
    assert.ok(text.length > 40);
    if (g !== null && r.outcome === "fine" && r.world.messages === 1 && !r.again.length) assert.match(text, /answer to the customer/);
  }
});
