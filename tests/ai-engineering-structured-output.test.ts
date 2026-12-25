import { test } from "node:test";
import assert from "node:assert/strict";
import { MANY, fields, init, outcome, step, type Setup } from "../src/playgrounds/ai-engineering-structured-output/model.ts";

const sum = (s: Setup) => { const o = outcome(s); return o.right + o.review + o.invented + o.broken; };

test("structured output: a required date with no way out is always invented", () => {
  assert.deepEqual(outcome({ mask: true, nullable: false, check: false }), { right: 0, invented: MANY, review: 0, broken: 0 });
});

test("structured output: without the mask about half the answers cannot be read", () => {
  const o = outcome({ mask: false, nullable: true, check: false });
  assert.ok(o.broken > 400 && o.broken < 550, String(o.broken));
});

test("structured output: null makes most answers right and the check stops the rest", () => {
  const open = outcome({ mask: true, nullable: true, check: false });
  assert.equal(open.broken, 0);
  assert.ok(open.right > 750 && open.invented > 200);
  assert.deepEqual(outcome({ mask: true, nullable: true, check: true }), { ...open, invented: 0, review: open.invented });
});

test("structured output: odds of the allowed options always add up to one", () => {
  for (const mask of [true, false]) for (const nullable of [true, false]) {
    for (const f of fields({ mask, nullable, check: false })) assert.ok(Math.abs(f.options.reduce((a, o) => a + o.odds, 0) - 1) < 1e-9);
    assert.equal(sum({ mask, nullable, check: false }), MANY);
  }
});

test("structured output: the three challenges can be met", () => {
  let s = step(init(), { type: "run" });
  s = step(s, { type: "set", name: "mask", on: false });
  s = step(s, { type: "set", name: "mask", on: true });
  s = step(s, { type: "set", name: "check", on: true });
  assert.deepEqual([...s.seen].sort(), ["broken", "invent", "safe"]);
});
