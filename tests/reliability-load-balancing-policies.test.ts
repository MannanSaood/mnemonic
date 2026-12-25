import { test } from "node:test";
import assert from "node:assert/strict";
import { challengeDone, init, share, simulate, step, type Action, type Fault, type Rule } from "../src/playgrounds/reliability-load-balancing-policies/model.ts";

const run = (rule: Rule, fault: Fault, eject = false) => simulate({ rule, fault, eject });

test("balancing: turns keep feeding a slow server", () => {
  const r = run("turn", "slow");
  assert.equal(share(r, 3), 25);
  assert.ok(r.servers[3].samples.at(-1)! > 300 && r.p99 > 5000);
});

test("balancing: counting unfinished work relieves the slow server", () => {
  for (const rule of ["fewest", "two"] as const) {
    const r = run(rule, "slow");
    assert.ok(share(r, 3) < 12 && r.p99 < 700, `${rule} ${share(r, 3)} ${r.p99}`);
  }
});

test("balancing: a server that fails fast attracts traffic, until it is ejected", () => {
  assert.ok(share(run("fewest", "broken"), 3) > 60);
  assert.ok(run("fewest", "broken").errors > 2 * run("turn", "broken").errors);
  assert.ok(run("fewest", "broken", true).errors < 10);
});

test("balancing: with healthy servers the rules are alike", () => {
  assert.equal(run("turn", "none").p99, run("fewest", "none").p99);
});

test("balancing: challenges and reset", () => {
  let s = init();
  const go = (a: Action) => { s = step(s, a); };
  go({ type: "predict", value: "same" }); go({ type: "start" });
  go({ type: "set", patch: { fault: "broken" } }); go({ type: "set", patch: { rule: "fewest" } });
  assert.ok(challengeDone(s, "worse") && !challengeDone(s, "both"));
  go({ type: "set", patch: { eject: true } }); go({ type: "set", patch: { fault: "slow" } });
  assert.ok(challengeDone(s, "both"));
  assert.deepEqual(step(s, { type: "reset" }), init());
});
