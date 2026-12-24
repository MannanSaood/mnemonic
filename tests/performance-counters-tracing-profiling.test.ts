import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ORDER, REQUESTS, answers, bill, counters, findTrace, found, init, profile, revealed, step, used,
  type Action, type State,
} from "../src/playgrounds/performance-counters-tracing-profiling/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("three tools: counters show how many and since when", () => {
  const c = counters();
  assert.equal(c.requests, 6000);
  assert.equal(c.slowBefore, 0);
  assert.equal(c.slowAfter, 30);
  assert.ok(answers("many", "counters", "all").ok);
  assert.ok(!answers("cpu", "counters", "all").ok);
  assert.ok(!answers("order", "counters", "all").ok);
});

test("three tools: the profile finds the CPU user and hides the wait", () => {
  const p = profile();
  assert.ok(p.counts.taxRules / p.samples > 0.7);
  assert.ok(p.counts.chargeCard / p.samples < 0.1);
  assert.ok(answers("cpu", "profile", "all").ok);
  assert.ok(!answers("many", "profile", "all").ok);
  assert.ok(!answers("order", "profile", "all").ok);
});

test("three tools: the trace shows one order's timeout, then its retry", () => {
  const t = findTrace(ORDER, "all")!;
  assert.ok(t.slow && t.ms > 1000 && t.ms < 1200);
  assert.ok(t.cpu > 7 && t.cpu < 10, "about 8 ms of CPU");
  const charges = t.spans.filter((s) => s.name === "chargeCard");
  assert.equal(charges.length, 2);
  assert.ok(charges[0].start < charges[1].start && charges[0].ms > 999);
  assert.ok(!answers("cpu", "traces", "all").ok);
});

test("three tools: 1 in 100 head sampling keeps none of the slow requests", () => {
  assert.equal(findTrace(ORDER, "1in100"), null);
  assert.equal(REQUESTS.filter((r) => r.slow && findTrace(r.id, "1in100")).length, 0);
  assert.ok(!answers("order", "traces", "1in100").ok);
  assert.ok(!answers("many", "traces", "1in100").ok);
  assert.ok(answers("order", "traces", "all").ok);
});

test("three tools: cost order, and how each cost grows with traffic", () => {
  const b = (t: Parameters<typeof bill>[0], x = 1) => bill(t, "all", x);
  assert.ok(b("counters").share < b("profile").share);
  assert.ok(b("profile").share < b("traces").share);
  assert.ok(b("traces").share < 0.01);
  assert.ok(b("calls").share > 1, "logging every call more than doubles the CPU");
  assert.equal(b("counters", 10).bytes, b("counters").bytes);
  assert.equal(b("traces", 10).bytes, 10 * b("traces").bytes);
  assert.ok(Math.abs(bill("traces", "1in100", 1).bytes / b("traces").bytes - 0.01) < 0.001);
});

test("three tools: the reader's path fills in one tool per question", () => {
  let s = run(init(), { type: "guess", value: "timeout" }, { type: "use", tool: "counters" });
  assert.ok(used(s) && !revealed(s));
  s = run(s, { type: "question", value: "cpu" });
  assert.ok(!used(s), "a new question needs a new look");
  s = run(s, { type: "use", tool: "traces" }, { type: "use", tool: "profile" }, { type: "guess", value: "tax" });
  assert.ok(revealed(s));
  assert.equal(s.guess, "timeout", "the prediction is locked once revealed");
  s = run(s, { type: "question", value: "order" }, { type: "use", tool: "profile" }, { type: "use", tool: "traces" });
  assert.deepEqual(found(s), { many: "counters", cpu: "profile", order: "traces" });
  s = run(s, { type: "sampling", value: "1in100" });
  assert.equal(s.runs.at(-1)!.ok, false);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
