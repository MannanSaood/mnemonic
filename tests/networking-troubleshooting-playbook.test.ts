import { test } from "node:test";
import assert from "node:assert/strict";
import { averageLeft, byId, CASES, CAUSES, enough, fitting, init, left, removed, step, TESTS, truth, type Action, type State, type TestId } from "../src/playgrounds/networking-troubleshooting-playbook/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const READ: Action = { type: "read" };

test("playbook: a refusal clears 8 of 12, the dropping firewall among them, and ss names the cause", () => {
  let s = run(init(), { type: "predict", value: "firewall" }, READ);
  assert.equal(CAUSES.length, 12);
  assert.equal(left(s).length, 4);
  assert.ok(!left(s).includes(byId("firewall")));
  assert.ok(left(s).includes(byId("stopped")) && left(s).includes(byId("stale")));
  assert.equal(s.revealed, true);
  s = step(s, { type: "test", id: "ss" });
  assert.deepEqual(left(s).map((c) => c.id), ["local"]);
});

test("playbook: ping leaves three suspects of a timeout, tcpdump one", () => {
  const s = run(init(), { type: "case", which: 1 }, READ);
  assert.equal(left(s).length, 4);
  assert.equal(left(run(s, { type: "test", id: "ping" })).length, 3);
  assert.deepEqual(left(run(s, { type: "test", id: "tcpdump" })).map((c) => c.id), ["route"]);
});

test("playbook: a fresh curl works in case 4 and points at the idle connection", () => {
  const s = run(init(), { type: "case", which: 3 }, READ, { type: "test", id: "curl" });
  assert.equal(truth(s).out.curl, "200 OK");
  assert.deepEqual(left(s).map((c) => c.id), ["idle"]);
});

test("playbook: after the error one test is enough for every cause, and the truth always stays", () => {
  for (const c of CAUSES) assert.ok(enough(c).length >= 1, c.id);
  for (let which = 0; which < CASES.length; which++) {
    const s = run(init(), { type: "case", which }, READ, { type: "test", id: "dig" }, { type: "test", id: "ping" }, { type: "test", id: "ss" });
    assert.ok(left(s).includes(truth(s)));
    assert.equal(removed(s).reduce((a, b) => a + b, 0) + left(s).length, fitting(truth(s), [], true).length);
  }
});

test("playbook: every command leaves more suspects when the error text is missing", () => {
  for (const t of Object.keys(TESTS) as TestId[]) assert.ok(averageLeft(t, false) >= averageLeft(t, true), t);
  assert.ok(averageLeft("ss", false) > 4 && averageLeft("ss", true) < 2);
  assert.equal(averageLeft("curl", false), averageLeft("curl", true) , "curl only repeats the error");
});

test("playbook: the error is what curl on a new connection shows, except for the idle one", () => {
  const says = { nohost: "resolve", refused: "refused", timeout: "timed out", reset: "reset" };
  for (const c of CAUSES) if (c.id !== "idle") assert.ok(c.out.curl.includes(says[c.error]), c.id);
});

test("playbook: a solved case takes no more tests, a new case starts over, reset clears all", () => {
  const s = run(init(), READ, { type: "test", id: "ss" });
  assert.equal(step(s, { type: "test", id: "ping" }), s);
  const n = step(s, { type: "case", which: 2 });
  assert.equal(n.tests.length, 0);
  assert.equal(n.read, false);
  assert.deepEqual(step(n, { type: "reset" }), init());
});
