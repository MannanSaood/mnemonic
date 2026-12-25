import { test } from "node:test";
import assert from "node:assert/strict";
import { clientType, init, mock, reply, result, step, type Action, type State } from "../src/playgrounds/api-design-specification-first/model.ts";
const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("specification: at the start file and server agree", () => {
  const r = result(init());
  assert.deepEqual([r.wrong.length, r.broken, r.stopped], [0, 0, false]);
});
test("specification: a new name in the server leaves the types alone and breaks the screen", () => {
  const s = run(init(), { type: "sends", field: "created_at", value: "other" });
  assert.equal(clientType(s), clientType(init()));
  assert.match(reply(s), /createdAt/);
  assert.equal(result(s).seen.find((x) => x.field === "created_at")!.text, "Invalid Date");
  assert.ok(s.touched);
  assert.equal(result(step(s, { type: "check" })).stopped, true);
});
test("specification: null has to be in the file first", () => {
  const bad = run(init(), { type: "sends", field: "refund_cents", value: "null" });
  assert.equal(result(bad).broken, 1);
  const good = step(bad, { type: "nullable", field: "refund_cents" });
  assert.match(clientType(good), /refund_cents: number \| null/);
  assert.equal(result(good).wrong.length, 0);
});
test("specification: a field in the file reaches type and stand-in before the server has it", () => {
  const s = run(init(), { type: "listed", field: "reason" });
  assert.match(mock(s), /reason/);
  assert.deepEqual(result(s).wrong.map((w) => w.text), ["reason is missing"]);
  const extra = run(init(), { type: "sends", field: "reason", value: "value" });
  assert.deepEqual([result(extra).wrong.length, result(extra).broken], [1, 0]);
});
