import { test } from "node:test";
import assert from "node:assert/strict";
import { DECOY, REAL, TOOL_IDS, good, init, outcome, revealed, seen, step, type Setup } from "../src/playgrounds/performance-ebpf-security/model.ts";

const s = (p: Partial<Setup>): Setup => ({ tool: "alert", swap: false, exception: false, ...p });

test("ebpf security: a kill comes too late and takes the service down", () => {
  const o = outcome(s({ tool: "kill" }));
  assert.ok(o.noticed && o.leaked && !o.converterUp);
});

test("ebpf security: at the tracepoint the attacker can show another address", () => {
  assert.equal(seen(s({ tool: "kill", swap: true })), DECOY);
  assert.equal(outcome(s({ tool: "alert", swap: true })).noticed, false);
  assert.equal(seen(s({ tool: "refuse", swap: true })), REAL);
});

test("ebpf security: refusing without an exception breaks the backup", () => {
  const o = outcome(s({ tool: "refuse" }));
  assert.ok(!o.leaked && o.converterUp && !o.backupOk);
});

test("ebpf security: audit mode breaks nothing, protects nothing and shows the backup", () => {
  const o = outcome(s({ tool: "audit" }));
  assert.ok(o.leaked && o.converterUp && o.backupOk && o.backupLogged);
});

test("ebpf security: only refusing with the exception is good, with and without the trick", () => {
  for (const tool of TOOL_IDS) for (const swap of [false, true]) for (const exception of [false, true])
    assert.equal(good({ tool, swap, exception }), tool === "refuse" && exception);
});

test("ebpf security: playing the scenarios", () => {
  let st = step(init(), { type: "guess", value: "gone" });
  st = step(st, { type: "attack" });
  assert.ok(!revealed(st)); // an alert alone does not answer the question
  st = step(step(st, { type: "set", value: { tool: "kill" } }), { type: "attack" });
  assert.ok(revealed(st) && st.ran);
  assert.ok(!step(st, { type: "set", value: { swap: true } }).ran);
});
