import { test } from "node:test";
import assert from "node:assert/strict";
import { challengeDone, exposed, fate, forgeable, init, latestExchange, step, type Plan } from "../src/playgrounds/security-post-quantum-cryptography/model.ts";

const plan = (patch: Partial<Plan> = {}): Plan => ({ ...init().plan, ...patch });

test("post-quantum: a change two years before the machine exposes all earlier traffic", () => {
  assert.deepEqual([exposed(plan())[0], exposed(plan()).at(-1), exposed(plan()).length], [2027, 2034, 8]);
});

test("post-quantum: short secrets expire before the recording opens", () => {
  assert.deepEqual(exposed(plan({ secrecy: 5 })), [2033, 2034]);
  assert.equal(fate(2030, plan({ secrecy: 5 })), "expired");
});

test("post-quantum: changing at once exposes nothing, and long secrets leave no later date", () => {
  assert.deepEqual(exposed(plan({ exchange: 2027 })), []);
  assert.equal(latestExchange(plan()), 2027);
  assert.equal(latestExchange(plan({ secrecy: 5 })), 2033);
});

test("post-quantum: signatures only have to change before the machine", () => {
  assert.deepEqual(forgeable(plan({ signature: 2036 })), []);
  assert.deepEqual(forgeable(plan({ signature: 2038 })), [2037]);
});

test("post-quantum: challenges, limits and reset", () => {
  let s = step(step(init(), { type: "predict", value: "all" }), { type: "start" });
  s = step(s, { type: "set", patch: { secrecy: 5, exchange: 2033 } });
  assert.ok(challengeDone(s, "latest") && !challengeDone(s, "sign"));
  s = step(s, { type: "set", patch: { exchange: 1990 } });
  assert.equal(s.plan.exchange, 2027);
  assert.ok(challengeDone(s, "sign"));
  assert.deepEqual(step(s, { type: "reset" }), init());
});
