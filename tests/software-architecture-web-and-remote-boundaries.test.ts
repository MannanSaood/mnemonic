import { test } from "node:test";
import assert from "node:assert/strict";
import { CALLS, answer, challengeDone, init, installedApp, simulate, step, type Action, type State } from "../src/playgrounds/software-architecture-web-and-remote-boundaries/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("remote: eight calls cost eight trips on a phone and nothing in a process", () => {
  assert.equal(simulate("phone", "series").total, 960);
  assert.equal(simulate("phone", "parallel").total, 360);
  assert.equal(simulate("phone", "facade").total, 123);
  assert.ok(simulate("process", "series").total < 0.01);
});

test("remote: parallel calls respect what each one needs, and still have eight chances to fail", () => {
  const { bars, complete } = simulate("phone", "parallel");
  for (const c of CALLS) if (c.needs) assert.ok(bars.find((b) => b.name === c.name)!.start >= bars.find((b) => b.name === c.needs)!.end);
  assert.ok(Math.abs(complete - 0.99 ** 8) < 1e-12);
  assert.ok(simulate("phone", "facade").complete > complete);
});

test("remote: sending the row breaks installed apps when a column changes, an own shape does not", () => {
  assert.equal(installedApp("rows", false).address, installedApp("own", true).address);
  assert.equal(installedApp("rows", true).address, null);
  assert.ok(answer("rows", false).some((f) => f.note === "leak"));
  assert.ok(!answer("own", false).some((f) => f.note === "leak"));
});

test("remote: the guided path reveals the answer and meets the challenges", () => {
  let s = run(init(), { type: "predict", value: "same" }, { type: "place", place: "phone" });
  assert.equal(s.revealed, false);
  s = run(s, { type: "style", style: "parallel" }, { type: "style", style: "facade" });
  assert.ok(s.revealed && challengeDone(s, "fast"));
  s = run(s, { type: "split" });
  assert.ok(challengeDone(s, "break") && !challengeDone(s, "survive"));
  s = run(s, { type: "shape", shape: "own" });
  assert.ok(challengeDone(s, "survive"));
  assert.deepEqual([s.worst, s.best], [960, 123]);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
