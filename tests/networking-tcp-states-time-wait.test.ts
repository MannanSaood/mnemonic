import { test } from "node:test";
import assert from "node:assert/strict";
import { byId, init, OPEN_FILES, POOL, PORTS, step, sum, type Action, type State } from "../src/playgrounds/networking-tcp-states-time-wait/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const RUN: Action = { type: "run" }, QUIET: Action = { type: "quiet" };

test("time-wait: a quiet minute clears TIME_WAIT and leaves CLOSE_WAIT", () => {
  let s = run(init(), { type: "predict", value: "forgets" }, RUN);
  assert.equal(sum(byId(s, "closes").waits), 5900, "the first second's entries have just run out");
  assert.equal(byId(s, "forgets").closeWait, OPEN_FILES);
  assert.equal(s.revealed, false);
  s = run(s, QUIET);
  assert.equal(sum(byId(s, "closes").waits), 0);
  assert.equal(byId(s, "forgets").closeWait, OPEN_FILES);
  assert.equal(s.revealed, true);
});

test("time-wait: a slow leak also never shrinks, it only takes longer", () => {
  const s = run(init(), { type: "rate", value: 5 }, RUN, QUIET);
  assert.equal(byId(s, "forgets").closeWait, 300);
  assert.equal(byId(s, "forgets").failed, 0);
  const later = run(s, RUN, RUN, RUN);
  assert.equal(byId(later, "forgets").closeWait, OPEN_FILES);
  assert.ok(byId(later, "forgets").failed > 0);
});

test("time-wait: at 800 a second the ports run out after 35 s, the pool is fine", () => {
  const s = run(init(), { type: "rate", value: 800 }, RUN);
  const c = byId(s, "closes"), p = byId(s, "reuses");
  assert.equal(c.failedAt, 35);
  assert.equal(c.ok, PORTS);
  assert.equal(p.failed, 0);
  assert.equal(p.ok, 48_000);
  assert.equal(p.open, POOL);
});

test("time-wait: the server closing first moves the wait and frees the client's ports", () => {
  const s = run(init(), { type: "rate", value: 800 }, { type: "first", value: "server" }, RUN);
  const c = byId(s, "closes");
  assert.equal(sum(c.waits), 0);
  assert.equal(sum(c.serverWaits), 47_200);
  assert.equal(c.failed, 0);
  assert.ok(byId(s, "forgets").failed > 0);
});

test("time-wait: a restart clears CLOSE_WAIT and not TIME_WAIT", () => {
  const before = run(init(), RUN), s = run(before, { type: "restart" });
  assert.equal(byId(s, "forgets").closeWait, 0);
  assert.equal(sum(byId(s, "closes").waits), sum(byId(before, "closes").waits));
  assert.equal(sum(byId(s, "reuses").waits), POOL);
  assert.ok(byId(run(s, RUN), "forgets").closeWait > 0, "the bug starts over");
});

test("time-wait: a new setting starts over and keeps the prediction, reset clears it", () => {
  const s = run(init(), { type: "predict", value: "both" }, RUN, { type: "rate", value: 5 });
  assert.equal(s.t, 0);
  assert.equal(s.prediction, "both");
  assert.deepEqual(run(s, { type: "reset" }), init());
  assert.equal(run(init(), QUIET).revealed, false, "nothing to see before any traffic");
});
