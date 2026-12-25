import { test } from "node:test";
import assert from "node:assert/strict";
import { init, result, step, type Action, type State } from "../src/playgrounds/api-design-live-updates/model.ts";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("live: asking every second is 20,000 requests and 99.8% find nothing", () => {
  const s = run(init(), { type: "pause", value: 1 }), r = result(s);
  assert.equal(r.poll.requests, 20000);
  assert.equal((r.poll.empty * 100).toFixed(1), "99.8");
  assert.equal(Math.round(r.news), 33);
  assert.ok(s.touched);
});
test("live: a stream loses news in each gap until events have ids", () => {
  assert.ok(result(init()).stream.missed > 0);
  assert.equal(result(run(init(), { type: "ids" })).stream.missed, 0);
  assert.equal(result(run(init(), { type: "breaks", value: 0 })).stream.missed, 0);
});
test("live: few people and a long pause make polling the right choice", () => {
  const r = result(run(init(), { type: "users", value: 100 }));
  assert.deepEqual([r.best, Math.round(r.poll.requests)], ["poll", 3]);
  assert.equal(result(run(init(), { type: "both" })).best, "socket");
  assert.equal(result(init()).best, "stream");
});
