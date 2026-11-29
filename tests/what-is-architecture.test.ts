import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DECISIONS, DEFAULT_DESIGN, OPTIONS, STAGES,
  allDesigns, challengeDone, hurts, init, measure, passCount, reversalWeeks, step, summarize, worstReversal,
  type Action, type Design, type Guess, type State,
} from "../src/playgrounds/what-is-architecture/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
/** Play the four stages with these options and guesses. */
function decideAll(options: string[], guesses: Guess[] = ["none", "none", "none", "none"]): State {
  let s = init();
  options.forEach((option, i) => { s = run(s, { type: "choose", option }, { type: "guess", guess: guesses[i] }, { type: "decide" }); });
  return s;
}
const TARGET: Design = { unit: "services", integration: "async", data: "split", ops: "managed" };

test("architecture: no design passes all five scenarios both at launch and a year later", () => {
  const both = allDesigns().filter((d) => passCount(d, "launch") === 5 && passCount(d, "later") === 5);
  assert.deepEqual(both, []);
  assert.ok(allDesigns().some((d) => passCount(d, "launch") === 5));
  assert.ok(allDesigns().some((d) => passCount(d, "later") === 5));
});

test("architecture: no free lunch, every option is worse than an alternative somewhere", () => {
  for (const decision of DECISIONS) for (const o of OPTIONS[decision]) {
    const somewhere = allDesigns().some((d) => (["launch", "later"] as const).some((w) => hurts(decision, o.value as never, d, w).length > 0));
    assert.ok(somewhere, `${decision}=${o.value} never hurts anything`);
  }
});

test("architecture: the synchronous call fails the latency and outage scenarios, async pays in change and cost", () => {
  const sync = measure(DEFAULT_DESIGN, "launch");
  assert.ok(sync.latency >= 300);
  assert.equal(sync.outage, 600); // 20 orders a minute for 30 minutes
  const asyncD = { ...DEFAULT_DESIGN, integration: "async" as const };
  assert.ok(measure(asyncD, "launch").latency < 300);
  assert.deepEqual(hurts("integration", "async", DEFAULT_DESIGN, "launch"), ["change", "cost"]);
  assert.deepEqual(hurts("integration", "sync", DEFAULT_DESIGN, "launch"), ["latency", "outage"]);
});

test("architecture: the defaults cost nothing at launch, their price shows a year later", () => {
  assert.deepEqual(hurts("unit", "monolith", DEFAULT_DESIGN, "launch"), []);
  assert.deepEqual(hurts("data", "shared", DEFAULT_DESIGN, "launch"), []);
  assert.ok(hurts("unit", "monolith", DEFAULT_DESIGN, "later").includes("autonomy"));
  assert.ok(hurts("data", "shared", DEFAULT_DESIGN, "later").includes("latency"));
});

test("architecture: team autonomy does not matter with one team", () => {
  for (const d of allDesigns()) assert.equal(measure(d, "launch").autonomy, 0);
  assert.equal(measure({ ...DEFAULT_DESIGN }, "later").autonomy, 100);
});

test("architecture: managed is cheaper at launch, self-run is cheaper at scale", () => {
  const managed = { ...TARGET }, self = { ...TARGET, ops: "selfrun" as const };
  assert.ok(measure(managed, "launch").cost < measure(self, "launch").cost);
  assert.ok(measure(self, "later").cost < measure(managed, "later").cost);
});

test("architecture: a guided run, predictions scored, ADRs written, all five pass at launch", () => {
  const s = decideAll(["modular", "async", "split", "managed"], ["none", "cost", "change", "none"]);
  assert.equal(s.stage, STAGES.length);
  assert.equal(s.adrs.length, 4);
  assert.deepEqual(s.predictions.map((p) => p.correct), [false, true, true, true]); // modular costs a little change speed
  assert.ok(challengeDone(s, "launch"));
  assert.equal(summarize(s).launchPass, 5);
});

test("architecture: the modular monolith keeps the option open, services a year later for 8 weeks", () => {
  let s = decideAll(["modular", "async", "split", "managed"]);
  s = run(s, { type: "forward" });
  assert.equal(s.laterBaseline, 3);
  assert.ok(!challengeDone(s, "later"));
  s = run(s, { type: "reverse", decision: "unit", option: "services" });
  assert.equal(s.weeks, 8);
  assert.equal(passCount(s.design, "later"), 5);
  assert.ok(challengeDone(s, "later"));
  assert.ok(challengeDone(s, "cheap"));
  const old = s.adrs.find((r) => r.decision === "unit" && r.when === "launch");
  const fresh = s.adrs[s.adrs.length - 1];
  assert.equal(old?.supersededBy, fresh.n);
  assert.equal(fresh.supersedes, old?.n);
  const sum = summarize(s);
  assert.deepEqual([sum.launchPass, sum.laterBaseline, sum.laterNow, sum.reversals, sum.weeks], [5, 3, 5, 1, 8]);
});

test("architecture: taking the defaults costs 50 engineer-weeks to reach the same place", () => {
  let s = decideAll(["monolith", "sync", "shared", "managed"]);
  assert.equal(summarize(s).launchPass, 3);
  s = run(s, { type: "forward" },
    { type: "reverse", decision: "unit", option: "services" },
    { type: "reverse", decision: "integration", option: "async" },
    { type: "reverse", decision: "data", option: "split" });
  assert.equal(passCount(s.design, "later"), 5);
  assert.equal(s.weeks, 50);
  assert.ok(challengeDone(s, "later"));
  assert.ok(!challengeDone(s, "cheap"));
});

test("architecture: choosing for a year later fails launch but needs no reversal", () => {
  let s = decideAll(["services", "async", "split", "managed"]);
  assert.equal(summarize(s).launchPass, 3);
  assert.ok(!challengeDone(s, "launch"));
  s = run(s, { type: "forward" });
  assert.equal(s.laterBaseline, 5);
  assert.ok(challengeDone(s, "cheap"));
});

test("architecture: decisions differ in how much a reversal costs", () => {
  assert.equal(reversalWeeks("data", "shared", "split"), 20);
  assert.equal(worstReversal("unit", "monolith"), 24);
  assert.ok(worstReversal("unit", "modular") < worstReversal("unit", "monolith"));
  assert.ok(worstReversal("ops", "managed") < worstReversal("data", "shared"));
});

test("architecture: guards, deciding needs a choice and a guess, reversals only a year later", () => {
  let s = run(init(), { type: "choose", option: "services" }, { type: "decide" });
  assert.equal(s.stage, 0);
  s = run(s, { type: "choose", option: "nonsense" });
  assert.equal(s.pending, "services");
  s = run(s, { type: "reverse", decision: "unit", option: "modular" });
  assert.equal(s.weeks, 0);
  s = run(s, { type: "forward" });
  assert.equal(s.later, false);
  s = run(s, { type: "guess", guess: "cost" }, { type: "decide" });
  assert.equal(s.stage, 1);
  assert.equal(s.design.unit, "services");
  assert.deepEqual(run(s, { type: "reset" }), init());
});
