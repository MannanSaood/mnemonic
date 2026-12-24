import { test } from "node:test";
import assert from "node:assert/strict";
import { cellAt, init, LOW, outcome, RESOLVERS, span, step, type Action, type State } from "../src/playgrounds/networking-dns-caching-and-failures/model.ts";

const run = (...a: Action[]): State => a.reduce(step, init());

test("dns copies: lowering ten minutes before the move leaves copies for fifty minutes", () => {
  const s = run({ type: "predict", value: "fifty" }, { type: "run" });
  const o = outcome(s);
  assert.equal(o.worst, 3000);
  assert.equal(o.down, 2700, "the old server stopped after five minutes");
  assert.equal(s.revealed, true);
});

test("dns copies: lowering one full TTL ahead leaves one minute and no outage", () => {
  const o = outcome(run({ type: "lead", value: 3600 }, { type: "run" }));
  assert.equal(o.worst, LOW);
  assert.equal(o.down, 0);
  assert.equal(o.hit, 0);
});

test("dns copies: never lowering costs the whole TTL, and a long overlap hides it", () => {
  const never = run({ type: "lead", value: 0 }, { type: "run" });
  assert.equal(outcome(never).worst, 3600);
  assert.equal(outcome(run({ type: "lead", value: 0 }, { type: "off", value: 3600 })).down, 0);
  assert.equal(outcome(run({ type: "ttl", value: 86_400 }, { type: "lead", value: 3600 })).worst, 82_800);
});

test("dns copies: a missing name is kept as long, unless nobody asked early", () => {
  const early = run({ type: "kind", value: "create" }, { type: "lead", value: 0 }, { type: "run" });
  assert.equal(outcome(early).worst, 3600);
  assert.equal(outcome(early).hit, RESOLVERS);
  assert.equal(outcome(run({ type: "kind", value: "create" }, { type: "early", value: false })).worst, 0);
});

test("dns copies: a client moves from old to dead to new", () => {
  const s = run({ type: "run" });
  assert.equal(cellAt(s, 3000, 0), "old");
  assert.equal(cellAt(s, 3000, 300), "dead");
  assert.equal(cellAt(s, 3000, 3000), "new");
  assert.equal(outcome(s).ends.filter((e) => cellAt(s, e, 3000) !== "new").length, 0);
});

test("dns copies: time stays in range, a new setting clears the run, spans read well", () => {
  const s = run({ type: "run" }, { type: "time", value: 1e9 });
  assert.equal(s.t, 3000);
  assert.equal(step(s, { type: "ttl", value: 300 }).ran, false);
  assert.equal(run({ type: "time", value: 60 }).t, 0);
  assert.deepEqual([45, 3000, 3600, 82_800, 5400, 3599].map(span), ["45 s", "50 min", "1 h", "23 h", "1 h 30 min", "1 h"]);
});
