import { test } from "node:test";
import assert from "node:assert/strict";
import { AS_ROOT, attempt, init, jobsDone, step, works, type Action, type State } from "../src/playgrounds/linux-permissions-capabilities-and-seccomp/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test("capabilities: as root every attempt works, and so do the jobs", () => {
  assert.equal(works(AS_ROOT).length, 7);
  assert.equal(jobsDone(AS_ROOT).length, 3);
});

test("capabilities: with one capability, only the attempts that need no right are left", () => {
  const s = play(init(), { type: "predict", value: "bug" }, { type: "release" });
  assert.deepEqual(works(s), ["helper", "bug", "own"]);
  assert.equal(attempt(s, "module").gate, "capability");
  assert.equal(attempt(s, "shadow").gate, "file permissions");
  assert.equal(jobsDone(s).length, 3);
  assert.equal(step(s, { type: "predict", value: "module" }).prediction, "bug", "the prediction is locked");
});

test("capabilities: a deny list misses the call nobody thought of, an allow list does not", () => {
  const deny = play(init(), { type: "filter", value: "deny" });
  assert.equal(attempt(deny, "bug").ok, true);
  assert.equal(attempt(deny, "module").gate, "filter", "the filter comes before the capability check");
  const allow = play(deny, { type: "filter", value: "allow" });
  assert.equal(attempt(allow, "bug").gate, "filter");
  assert.equal(attempt(allow, "helper").ok, true, "execve is allowed, so the filter does not stop sudo");
  const all = play(allow, { type: "nnp" });
  assert.equal(attempt(all, "helper").gate, "no_new_privs");
  assert.deepEqual(works(all), ["own"]);
  assert.equal(jobsDone(all).length, 3);
});

test("capabilities: a filter leaves root most of its files", () => {
  const s = play(AS_ROOT, { type: "filter", value: "allow" });
  assert.deepEqual(works(s), ["shadow", "helper", "own"]);
});

test("capabilities: becoming an ordinary user clears them, and the port job breaks", () => {
  const s = play(AS_ROOT, { type: "user", value: "app" });
  assert.deepEqual(s.caps, []);
  assert.ok(!jobsDone(s).includes("port"));
  assert.ok(jobsDone(play(s, { type: "cap", cap: "bind" })).includes("port"));
  assert.equal(step(s, { type: "user", value: "app" }), s);
});

test("capabilities: root without capabilities still owns root's files, but not the service's", () => {
  const s = (["bind", "read", "module", "time", "ptrace"] as const).reduce((x, cap) => step(x, { type: "cap", cap }), AS_ROOT);
  assert.deepEqual(s.caps, []);
  assert.equal(attempt(s, "shadow").ok, true);
  assert.equal(attempt(s, "own").ok, false);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
