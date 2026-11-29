import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PIDS_MAX, SCENARIO_DEFAULT, SCENARIO_EXEC, SCENARIO_TINI, SCENARIO_ZOMBIES, find, init, inflight, pid1, step, tasks, zombies,
  type Action, type State,
} from "../src/playgrounds/signals-exit-and-reaping/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const last = (s: State) => s.runs[s.runs.length - 1];
const renderPid = (s: State) => inflight(s)[0].pid;

test("start: sh is PID 1 and the server is its child, with three renders in flight", () => {
  const s = init();
  assert.equal(pid1(s)!.role, "shell");
  assert.equal(find(s, 7)!.role, "app");
  assert.equal(find(s, 7)!.ppid, 1);
  assert.equal(inflight(s).length, 3);
});

test("scenario 1: start.sh without exec drops SIGTERM, waits the grace period and cuts every render", () => {
  const s = run(init(), ...SCENARIO_DEFAULT);
  const r = last(s);
  assert.equal(r.stopS, 10);
  assert.equal(r.dropped, 3);
  assert.equal(r.exit, 137);
  assert.ok(s.timeline.some((t) => /handler never runs/.test(t.text)), "the drain handler never ran");
  assert.equal(s.up, false);
});

test("scenario 2: exec form with a handler drains: no render cut, stop takes the longest render", () => {
  const s = run(init(), ...SCENARIO_EXEC);
  const r = last(s);
  assert.equal(r.dropped, 0);
  assert.equal(r.exit, 0);
  assert.equal(r.stopS, 6, "renders need 3, 6 and 2 s");
});

test("Kubernetes grace period: the ignored signal costs 30 s", () => {
  const s = run(init(), { type: "config", grace: 30 }, { type: "stop", lang: "python" });
  assert.equal(last(s).stopS, 30);
});

test("app as PID 1 with no handler: Go exits 143 at once, the others ignore SIGTERM until SIGKILL", () => {
  const base = run(init(), { type: "config", entry: "exec", handler: false });
  const go = last(run(base, { type: "stop", lang: "go" }));
  assert.deepEqual([go.stopS, go.dropped, go.exit], [0, 3, 143]);
  for (const lang of ["python", "typescript", "rust"] as const) {
    const r = last(run(base, { type: "stop", lang }));
    assert.deepEqual([r.stopS, r.dropped, r.exit], [10, 3, 137], lang);
  }
});

test("tini with no handler: the default action applies to a non-PID-1 server, which dies at once", () => {
  const r = last(run(init(), { type: "config", entry: "exec", init: true, handler: false }, { type: "stop", lang: "rust" }));
  assert.deepEqual([r.stopS, r.dropped, r.exit], [0, 3, 143]);
});

test("tini in front of start.sh: sh dies on the forwarded SIGTERM, tini exits, the renders are cut", () => {
  const s = init();
  const t = run(s, { type: "config", init: true });
  assert.equal(pid1(t)!.role, "init");
  assert.equal(find(t, 7)!.role, "shell");
  assert.equal(find(t, 8)!.ppid, 7);
  const r = last(run(t, { type: "stop", lang: "go" }));
  assert.deepEqual([r.stopS, r.dropped, r.exit], [0, 3, 143]);
});

test("kill one PID: the helpers become orphans, still running, reparented to PID 1", () => {
  const s0 = run(init(), { type: "config", entry: "exec" });
  const r = renderPid(s0);
  const s = run(s0, { type: "kill", pid: r });
  assert.equal(find(s, r), undefined, "the server reaped the browser it started");
  for (const h of [r + 1, r + 2]) {
    assert.equal(find(s, h)!.ppid, 1);
    assert.equal(find(s, h)!.state, "R");
  }
  // An orphan that exits under a PID 1 that never waits for it is a zombie.
  const z = run(s, { type: "exit", pid: r + 1 });
  assert.equal(find(z, r + 1)!.state, "Z");
  assert.equal(zombies(z), 1);
});

test("orphans exiting under sh or tini are reaped, under the server they are zombies", () => {
  for (const [cfg, expected] of [
    [{ type: "config", entry: "exec" } as Action, 2],
    [{ type: "config", entry: "shell" } as Action, 0],
    [{ type: "config", entry: "exec", init: true } as Action, 0],
  ] as const) {
    const s0 = run(init(), cfg);
    const s = run(s0, { type: "killGroup", pid: renderPid(s0) });
    assert.equal(zombies(s), expected);
  }
});

test("finishing a render cleanly leaves nothing behind, even with the server as PID 1", () => {
  const s0 = run(init(), { type: "config", entry: "exec" });
  const before = tasks(s0);
  const s = run(s0, { type: "finish", pid: renderPid(s0) });
  assert.equal(tasks(s), before - 3);
  assert.equal(zombies(s), 0);
});

test("scenario 3: with the server as PID 1, zombies fill pids.max and renders fail with EAGAIN", () => {
  const s = run(init(), ...SCENARIO_ZOMBIES);
  assert.ok(zombies(s) > 40);
  assert.ok(tasks(s) + 3 > PIDS_MAX);
  assert.ok(s.failed > 100);
  const t = run(s, { type: "request" });
  assert.match(t.events[0].text, /EAGAIN/);
});

test("scenario 4: tini as PID 1 reaps every orphan and passes SIGTERM on, so the drain still works", () => {
  const s = run(init(), ...SCENARIO_TINI);
  const r = last(s);
  assert.equal(r.zombies, 0);
  assert.equal(r.dropped, 0);
  assert.equal(r.exit, 0);
  assert.equal(s.failed, 0);
  assert.equal(s.peakZombies, 0);
});

test("deploy again keeps the run history and the reader's prediction", () => {
  let s = run(init(), { type: "predict", value: "wait" }, ...SCENARIO_DEFAULT, { type: "deploy" });
  assert.equal(s.up, true);
  assert.equal(s.runs.length, 1);
  assert.equal(s.prediction, "wait");
  s = run(s, { type: "reset" });
  assert.equal(s.runs.length, 0);
});
