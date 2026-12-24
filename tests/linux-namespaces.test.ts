import { test } from "node:test";
import assert from "node:assert/strict";
import { children, init, pidOf, proc, sees, step, type Action, type Kind, type State } from "../src/playgrounds/linux-namespaces/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
/** Sets exactly these flags. */
const only = (s: State, ...on: Kind[]) => (["pid", "mnt", "net"] as Kind[]).reduce((n, k) => (n.flags[k] === on.includes(k) ? n : step(n, { type: "flag", kind: k })), s);
const runner = (s: State) => proc(s, "runner")!;

test("namespaces: unshare changes the caller's network at once and its PID never", () => {
  let s = run(init(), { type: "unshare" });
  assert.equal(pidOf(runner(s)), 900);
  assert.deepEqual(s.ns[runner(s).ns.net].links, ["lo (down)"]);
  assert.equal(s.revealed, true);
  assert.equal(sees(s, runner(s)).length, 3);
  s = step(s, { type: "fork" });
  const [c] = children(s);
  assert.equal(pidOf(c), 1);
  assert.equal(c.pids["host-pid"], 1201);
  assert.deepEqual(sees(s, c), [{ pid: 1, name: "child 1" }]);
  assert.ok(sees(s, runner(s)).some((q) => q.pid === 1201), "the parent sees the child under its host PID");
});

test("namespaces: when PID 1 dies, later forks fail with ENOMEM and a second unshare is refused", () => {
  let s = run(only(init(), "pid"), { type: "unshare" }, { type: "fork" }, { type: "fork" });
  assert.equal(pidOf(children(s)[1]), 2);
  s = step(s, { type: "kill", key: "child1" });
  assert.equal(children(s).length, 0, "PID 2 went with PID 1");
  s = step(s, { type: "fork" });
  assert.match(s.events[0].text, /ENOMEM/);
  assert.ok(s.goals.includes("enomem"));
  s = step(s, { type: "unshare" });
  assert.match(s.events[0].text, /EINVAL/);
});

test("namespaces: clone puts only the child in new namespaces, and each kind is chosen alone", () => {
  let s = run(only(init(), "pid"), { type: "clone" });
  const c = children(s)[0];
  assert.equal(pidOf(c), 1);
  assert.equal(c.ns.net, "host-net");
  assert.equal(runner(s).forChildren, "host-pid");
  assert.ok(s.goals.includes("pidonly"));
  s = run(s, { type: "kill", key: "child1" }, { type: "fork" });
  assert.equal(pidOf(children(s)[0]), 1202, "the runner's own children are unaffected");
  s = run(s, { type: "clone" });
  assert.equal(pidOf(children(s)[1]), 1, "clone can make a new PID namespace every time");
});

test("namespaces: setns borrows billing's network and leaves everything else", () => {
  let s = run(only(init(), "net"), { type: "setns" });
  assert.deepEqual(s.ns[runner(s).ns.net].links, ["lo", "eth0 10.8.0.7"]);
  assert.equal(runner(s).ns.mnt, "host-mnt");
  assert.ok(s.goals.includes("borrow"));
  s = run(only(s, "pid"), { type: "setns" });
  assert.equal(pidOf(runner(s)), 900);
  s = step(s, { type: "fork" });
  assert.equal(pidOf(children(s)[0]), 2, "born among billing's processes");
  s = step(s, { type: "kill", key: "billing" });
  assert.equal(children(s).length, 0);
});

test("namespaces: a new mount namespace starts as a copy and then goes its own way", () => {
  let s = run(only(init(), "mnt"), { type: "unshare" });
  assert.deepEqual(s.ns[runner(s).ns.mnt].mounts, ["/", "/data"]);
  s = step(s, { type: "mount" });
  assert.deepEqual(s.ns[runner(s).ns.mnt].mounts, ["/", "/data", "/scratch"]);
  assert.deepEqual(s.ns["host-mnt"].mounts, ["/", "/data"]);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
