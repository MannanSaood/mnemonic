import { test } from "node:test";
import assert from "node:assert/strict";
import { init, step, type Action, type State } from "../src/playgrounds/networking-load-balancing-and-cdn/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const SEND: Action = { type: "send" };
const toggle = (part: "query" | "country" | "cookie"): Action => ({ type: "part", part });
const result = (s: State) => [s.run!.edge, s.run!.wrong];

test("edge: a key with the cookie never finds a copy", () => {
  const s = run(init(), { type: "predict", value: "none" }, SEND);
  assert.deepEqual(result(s), [0, 0]);
  assert.equal(s.revealed, true);
});

test("edge: without cookie and country it answers most, and some with the wrong currency", () => {
  const s = run(init(), toggle("cookie"), toggle("query"), SEND);
  assert.deepEqual(result(s), [8, 3]);
  assert.ok(s.run!.rows.filter((r) => r.wrong).every((r) => r.req.country === "DE" && r.got === "price in ₹"));
});

test("edge: path and country is the best safe key", () => {
  const best = run(init(), toggle("cookie"), toggle("query"), toggle("country"), SEND);
  assert.deepEqual(result(best), [6, 0], "script and price once per country");
  const withQuery = run(best, toggle("query"), SEND);
  assert.deepEqual(result(withQuery), [4, 0], "campaign tags split the copies");
});

test("edge: keeping private answers shows one visitor the account of another", () => {
  const s = run(init(), toggle("cookie"), toggle("query"), toggle("country"), { type: "private" }, SEND);
  assert.deepEqual(result(s), [7, 1]);
  const leak = s.run!.rows.find((r) => r.wrong)!;
  assert.equal(leak.req.visitor, "bo");
  assert.equal(leak.got, "account of ana");
});

test("edge: a box that forwards TCP answers nothing whatever the key says", () => {
  const s = run(init(), toggle("cookie"), { type: "box", value: "l4" }, SEND);
  assert.deepEqual(result(s), [0, 0]);
  assert.ok(s.run!.rows.every((r) => r.key === null));
});

test("edge: a changed setting clears the rows and keeps the comparison", () => {
  const s = run(init(), SEND, SEND, toggle("cookie"));
  assert.equal(s.run, null);
  assert.equal(s.past.length, 1, "the same setting is listed once");
});
