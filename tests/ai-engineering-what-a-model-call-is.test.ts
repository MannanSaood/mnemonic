import { test } from "node:test";
import assert from "node:assert/strict";
import { init, knows, reply, requestTokens, step, totalTokens, type Action, type State } from "../src/playgrounds/ai-engineering-what-a-model-call-is/model.ts";

const run = (...a: Action[]): State => a.reduce(step, init());

test("model call: with only the new message the assistant knows none of the facts", () => {
  const s = run({ type: "send" });
  assert.equal(knows(s).length, 0);
  assert.match(reply(s), /Which order/);
});

test("model call: sending everything grows with the square of the turns", () => {
  const t = (n: number) => totalTokens("all", n, 80, []);
  assert.equal(t(10), 10 * 200 + 80 * 100);
  assert.ok(t(20) / t(10) > 3.4 && t(20) / t(10) < 4);
  assert.ok(t(40) / t(20) > 3.6 && t(40) / t(20) < 4);
});

test("model call: a window is flat and loses the early facts; pins bring them back", () => {
  assert.equal(requestTokens("last", 20, 80, []), requestTokens("last", 40, 80, []));
  const lost = run({ type: "send" }, { type: "turns", turns: 20 }, { type: "policy", policy: "last" });
  assert.equal(knows(lost).length, 0);
  const pinned = run({ type: "send" }, { type: "turns", turns: 20 }, { type: "policy", policy: "last" }, { type: "pin", turn: 1 }, { type: "pin", turn: 2 }, { type: "pin", turn: 5 });
  assert.equal(knows(pinned).length, 3);
  assert.equal(requestTokens("last", 20, 80, [1, 2, 5]) - requestTokens("last", 20, 80, []), 240);
  assert.deepEqual([...pinned.seen].sort(), ["lose", "pin"]);
});

test("model call: everything in a 40-turn chat meets the first challenge", () => {
  assert.ok(run({ type: "send" }, { type: "policy", policy: "all" }, { type: "turns", turns: 40 }).seen.includes("grow"));
});
