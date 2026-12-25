import { test } from "node:test";
import assert from "node:assert/strict";
import { LINES, PARTS, YOU, best, init, split, step, whole } from "../src/playgrounds/ai-engineering-working-with-coding-agents/model.ts";

const ideal = Object.fromEntries(PARTS.map((p) => [p.id, best(p, YOU)]));

test("coding agent: in one run, mistakes found later cost the most and it loses to writing by hand", () => {
  const w = whole(YOU);
  assert.equal(LINES, 740);
  assert.ok(w.later > 7 * 60 && w.read < 4 * 60 && w.agent < w.read);
  assert.ok(w.total > YOU.hand * 60);
});

test("coding agent: tests fit rules, looking fits things to see", () => {
  assert.deepEqual(Object.values(ideal), ["test", "test", "test", "test", "look", "look"]);
});

test("coding agent: split with fitting checks takes about half as long", () => {
  assert.ok(split(ideal, YOU).total < whole(YOU).total * 0.55);
  assert.ok(split(ideal, YOU).escaped < whole(YOU).escaped / 3);
});

test("coding agent: with no mistakes, trusting is cheapest", () => {
  assert.ok(PARTS.every((p) => best(p, { ...YOU, rate: 0 }) === "none"));
});

test("coding agent: numbers are clamped", () => {
  assert.equal(step(init(), { type: "set", name: "speed", value: 0 }).speed, 20);
  assert.equal(step(init(), { type: "set", name: "rate", value: NaN }).rate, 0);
});
