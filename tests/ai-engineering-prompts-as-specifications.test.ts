import { test } from "node:test";
import assert from "node:assert/strict";
import { CASES, PARTS, answer, init, score, step, type Part } from "../src/playgrounds/ai-engineering-prompts-as-specifications/model.ts";

test("prompt spec: the bare prompt gets 5 of 12, praise and pressure change nothing", () => {
  assert.equal(score([]), 5);
  assert.equal(score(["persona", "careful"]), 5);
});

test("prompt spec: saying what the teams do is the best single line", () => {
  const best = PARTS.map((p) => ({ id: p.id, n: score([p.id]) })).sort((a, b) => b.n - a.n);
  assert.deepEqual(best.filter((b) => b.n === best[0].n).map((b) => b.id).includes("meaning"), true);
  assert.equal(score(["meaning"]), 8);
});

test("prompt spec: meaning, human and examples reach 12", () => {
  assert.equal(score(["meaning", "human", "examples"]), 12);
});

test("prompt spec: the shouted rule fixes its own case and breaks others", () => {
  const base: Part[] = ["meaning", "human"];
  assert.equal(answer(CASES[7], base).ok, false);
  assert.equal(answer(CASES[7], [...base, "shout"]).ok, true);
  const s = [...base, "shout" as Part].reduce((x, part) => step(x, { type: "toggle", part }), init());
  assert.deepEqual(s.history[0].broke, [4, 10]);
  assert.ok(s.history[0].to < s.history[0].from);
});
