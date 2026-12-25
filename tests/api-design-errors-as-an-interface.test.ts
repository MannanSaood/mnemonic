import { test } from "node:test";
import assert from "node:assert/strict";
import { FAILS, act, init, result, step, type Action, type State } from "../src/playgrounds/api-design-errors-as-an-interface/model.ts";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("errors: at the start one of eight actions is right, and a decline counts as a sale", () => {
  const r = result(run(init(), { type: "run" }));
  assert.equal(r.right, 1);
  assert.equal(r.acts.find((a) => a.id === "declined")!.act, "success");
  assert.equal(r.falseSales, 1);
});
test("errors: 503 without a time still means guessing", () => {
  const s = run(init(), { type: "pick", id: "restart" }, { type: "status", value: 503 });
  assert.equal(act("restart", s.replies.restart), "hammer");
  assert.equal(act("restart", run(s, { type: "part", part: "details" }).replies.restart), "wait");
});
test("errors: all eight can be fixed without changing any text", () => {
  let s = init();
  const best: Record<string, [number, boolean, boolean]> = { declined: [422, true, false], month: [422, false, true], restart: [503, false, true], limit: [429, false, true], shipped: [409, true, false], missing: [404, false, false], token: [401, false, false], bug: [500, false, true] };
  for (const f of FAILS) {
    const [status, code, details] = best[f.id];
    s = run(s, { type: "pick", id: f.id }, { type: "status", value: status });
    if (code) s = run(s, { type: "part", part: "code" });
    if (details) s = run(s, { type: "part", part: "details" });
  }
  const r = result(s);
  assert.deepEqual([r.right, r.wasted, r.falseSales], [8, 0, 0]);
});
test("errors: only offered statuses are accepted, and a wrong status hides a good code", () => {
  assert.equal(run(init(), { type: "status", value: 418 }).replies.declined.status, 200);
  assert.equal(act("declined", { status: 500, code: true, details: true }), "hammer");
});
