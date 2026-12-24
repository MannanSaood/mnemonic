import { test } from "node:test";
import assert from "node:assert/strict";
import { LINES, init, launch, leaks, step, type Action, type Line, type State } from "../src/playgrounds/linux-containers-from-scratch/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const without = (...out: Line[]) => LINES.filter((l) => !out.includes(l));
const ids = (lines: readonly Line[], kind: "pivot" | "chroot" = "pivot") => leaks(launch(lines, kind)).map((p) => p.id);

test("containers: the first run leaks exactly the open file, and one more line closes it", () => {
  let s = run(init(), { type: "predict", value: "yes" }, { type: "run" });
  assert.deepEqual(leaks(s.outcome!).map((p) => p.id), ["fds"]);
  s = run(s, { type: "toggle", line: "fds" }, { type: "run" });
  assert.deepEqual(s.lines, [...LINES]);
  assert.deepEqual(leaks(s.outcome!), []);
  assert.ok(s.goals.includes("tight"));
  assert.equal(s.outcome!.probes.find((p) => p.id === "kernel")!.verdict, "shared");
});

test("containers: leaving out one line opens its own hole", () => {
  assert.deepEqual(ids(without("cgroup")), ["mem"]);
  assert.deepEqual(ids(without("net")), ["net"]);
  assert.deepEqual(ids(without("user")), ["clock"]);
  assert.deepEqual(ids(without("root")), ["files"]);
  assert.deepEqual(ids(without("pid")), ["ps"], "visible, and a normal user may not signal it");
  assert.deepEqual(ids(without("pid", "user")), ["ps", "kill", "clock"]);
  assert.deepEqual(ids(without("proc")), []);
  assert.equal(launch(without("proc"), "pivot").probes.find((p) => p.id === "ps")!.verdict, "broken");
});

test("containers: a wrong order stops the launcher", () => {
  assert.equal(launch(without("private"), "pivot").stop?.error, "EINVAL");
  assert.equal(launch(without("mnt"), "pivot").stop?.error, "host changed");
  let s = run(init(), { type: "up", line: "user" }, { type: "run" });
  assert.equal(s.outcome!.stop?.line, "proc");
  assert.equal(s.outcome!.stop?.error, "EPERM");
  assert.ok(s.goals.includes("early"));
  const late: Line[] = ["mnt", "pid", "net", "private", "root", "cgroup", "proc", "fds", "user"];
  assert.equal(launch(late, "pivot").stop?.error, "ENOENT");
});

test("containers: /proc mounted before the new root is lost, and before the PID namespace shows the host", () => {
  const early: Line[] = ["cgroup", "mnt", "pid", "net", "private", "proc", "root", "fds", "user"];
  assert.equal(launch(early, "pivot").probes.find((p) => p.id === "ps")!.verdict, "broken");
  const beforePid: Line[] = ["cgroup", "mnt", "net", "private", "root", "proc", "pid", "fds", "user"];
  assert.deepEqual(ids(beforePid), ["ps"]);
});

test("containers: chroot holds an ordinary user and not root", () => {
  assert.deepEqual(ids([...LINES], "chroot"), []);
  const s = run(init(), { type: "root", value: "chroot" }, { type: "toggle", line: "user" }, { type: "run" });
  assert.ok(leaks(s.outcome!).some((p) => p.id === "files"));
  assert.ok(s.goals.includes("climb"));
  assert.deepEqual(ids(without("private"), "chroot"), ["mounts"]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
