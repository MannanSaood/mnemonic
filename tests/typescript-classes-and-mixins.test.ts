import { test } from "node:test";
import assert from "node:assert/strict";
import { PROBES, TOKEN, challengeDone, init, probe, silentLeak, step, type Action, type State } from "../src/playgrounds/typescript-classes-and-mixins/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("classes: a private token leaks silently in three ways, a #token in none", () => {
  assert.deepEqual(PROBES.filter((p) => silentLeak("private", p)), ["log", "bracket", "any"]);
  assert.deepEqual(PROBES.filter((p) => silentLeak("hash", p)), []);
});

test("classes: private runs exactly like public", () => {
  for (const p of PROBES) assert.equal(probe("private", p).prints, probe("public", p).prints);
  assert.ok(probe("private", "log").prints.includes(TOKEN));
});

test("classes: a Proxy works with private and breaks with #", () => {
  assert.equal(probe("private", "proxy").broke, false);
  assert.equal(probe("hash", "proxy").broke, true);
});

test("classes: the guided path reveals the answer and meets the challenges", () => {
  let s = run(init(), { type: "predict", value: "url" }, { type: "probe", probe: "log" });
  assert.ok(s.revealed);
  s = run(s, { type: "probe", probe: "bracket" }, { type: "probe", probe: "any" });
  assert.ok(challengeDone(s, "leak"));
  s = run(s, { type: "keyword", keyword: "hash" }, { type: "probe", probe: "log" }, { type: "probe", probe: "proxy" });
  assert.ok(challengeDone(s, "safe") && challengeDone(s, "cost"));
  assert.deepEqual(run(s, { type: "reset" }), init());
});
