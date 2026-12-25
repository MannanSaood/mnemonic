import { test } from "node:test";
import assert from "node:assert/strict";
import { TODAY, YESTERDAY, after, init, night, rerun, step, type Action, type State } from "../src/playgrounds/data-engineering-orchestration/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const go: Action = { type: "run" }, graph: Action = { type: "plan", value: "graph" };
const euros = (s: State) => after(s).map((b) => b.euros);

test("orchestration: by the clock, a slow first job gives an old report and no error", () => {
  const s = run(init(), go);
  assert.deepEqual(night(s).map((b) => b.status), ["ok", "stale", "stale"]);
  assert.deepEqual(euros(s), [TODAY, YESTERDAY, YESTERDAY]);
  assert.deepEqual(euros(run(s, { type: "load", minutes: 60 })), [TODAY, TODAY, TODAY]);
});
test("orchestration: the graph waits, and is earlier than the clock on a quick night", () => {
  const s = run(init(), go, graph);
  assert.deepEqual(euros(s), [TODAY, TODAY, TODAY]);
  assert.equal(night(s)[2].end, 60 + 90 + 20 + 10);
  assert.equal(night(run(s, { type: "load", minutes: 40 }))[2].end, 130);
});
test("orchestration: after a failure the graph starts nothing, the clock goes on", () => {
  const s = run(init(), go, { type: "fails", on: true });
  assert.deepEqual(night(s).map((b) => b.status), ["failed", "stale", "stale"]);
  assert.deepEqual(night(step(s, graph)).map((b) => b.status), ["failed", "waiting", "waiting"]);
});
test("orchestration: clearing a job runs what depends on it, and an old input stays old", () => {
  const s = run(init(), go, { type: "fails", on: true });
  assert.deepEqual(euros(step(s, { type: "clear", job: "load" })), [TODAY, YESTERDAY, YESTERDAY]);
  const g = step(s, graph);
  assert.deepEqual(euros(step(g, { type: "clear", job: "load" })), [TODAY, TODAY, TODAY]);
  assert.deepEqual(euros(step(g, { type: "clear", job: "sums" })), [YESTERDAY, YESTERDAY, YESTERDAY]);
  assert.deepEqual(rerun(g, "sums"), ["sums", "report"]);
  const slow = run(init(), go, { type: "clear", job: "sums" });
  assert.deepEqual(euros(slow), [TODAY, TODAY, YESTERDAY]);
  assert.deepEqual(step(g, { type: "reset" }), init());
});
