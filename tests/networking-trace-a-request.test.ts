import { test } from "node:test";
import assert from "node:assert/strict";
import { init, serverShare, step, trips, type Action, type State } from "../src/playgrounds/networking-trace-a-request/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const CALL: Action = { type: "call" };
const totals = (s: State) => s.calls.map((c) => c.total).reverse();

test("trace: a cold far call is three round trips and a little work", () => {
  const s = run(init(), CALL, CALL);
  assert.deepEqual(totals(s), [700, 641], "the second call saves only the lookup");
  assert.equal(trips(s.calls[0]), 3);
  assert.equal(s.revealed, false);
});

test("trace: ten times faster code removes about five percent", () => {
  const s = run(init(), { type: "predict", value: "little" }, CALL, CALL, { type: "server", value: 4 }, CALL);
  assert.deepEqual(totals(s), [700, 641, 605]);
  const saved = 1 - 605 / 641;
  assert.ok(saved > 0.05 && saved < 0.06);
  assert.equal(s.revealed, true);
  assert.equal(run(s, { type: "predict", value: "most" }).prediction, "little", "no change of mind afterwards");
});

test("trace: keeping the connection removes the setup from the second call", () => {
  const s = run(init(), { type: "client", value: "keep" }, CALL, CALL, CALL);
  assert.deepEqual(totals(s), [700, 240, 240]);
  assert.equal(s.calls[0].reused, true);
  assert.equal(trips(s.calls[0]), 1);
  assert.deepEqual(totals(run(s, { type: "restart" }, CALL)).at(-1), 700, "a restart is cold again");
});

test("trace: HTTP/3 saves one trip on a new connection and none on an open one", () => {
  const h3 = run(init(), { type: "proto", value: "h3" }, { type: "client", value: "keep" }, CALL, CALL);
  assert.deepEqual(totals(h3), [500, 240]);
});

test("trace: next door the server is most of a call", () => {
  const s = run(init(), { type: "rtt", value: 1 }, CALL, CALL, { type: "server", value: 4 }, CALL);
  assert.deepEqual(totals(s), [103, 44, 8]);
  assert.ok(serverShare(s.calls[1]) > 0.9);
});

test("trace: changing the client setting empties the pool", () => {
  const s = run(init(), { type: "client", value: "keep" }, CALL, { type: "client", value: "new" }, CALL, CALL);
  assert.deepEqual(totals(s), [700, 641, 641]);
});
