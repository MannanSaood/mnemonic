import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL, challengeDone, init, level, open, step, stoppedBy, type Config, type Setting } from "../src/playgrounds/kubernetes-pod-security-and-isolation/model.ts";

const conf = (...on: Setting[]): Config => ({ on: Object.fromEntries(ALL.map((k) => [k, on.includes(k)])) as Config["on"], privileged: false });

test("pod security: the defaults leave six of seven attempts open", () => assert.equal(open(conf()), 6));

test("pod security: a normal user alone can still become root", () => {
  assert.equal(stoppedBy("root", conf("user")), null);
  assert.equal(stoppedBy("root", conf("noesc")), null);
  assert.ok(stoppedBy("root", conf("user", "noesc")));
});

test("pod security: Restricted leaves the token and the network open", () => {
  const c = conf("user", "noesc", "caps", "seccomp");
  assert.equal(level(c), "Restricted");
  assert.equal(stoppedBy("api", c), null);
  assert.equal(open(c), 2);
  assert.equal(open(conf(...ALL)), 1, "only the network is left");
});

test("pod security: privileged cancels everything", () => {
  assert.equal(open({ ...conf(...ALL), privileged: true }), 7);
});

test("pod security: challenges and reset", () => {
  let s = step(step(init(), { type: "predict", value: "6" }), { type: "run" });
  for (const setting of ["user", "noesc"] as const) s = step(s, { type: "toggle", setting });
  assert.ok(challengeDone(s, "noroot") && !challengeDone(s, "restricted"));
  for (const setting of ["caps", "seccomp"] as const) s = step(s, { type: "toggle", setting });
  assert.ok(challengeDone(s, "restricted"));
  assert.deepEqual(step(s, { type: "reset" }), init());
});
