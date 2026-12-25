import { test } from "node:test";
import assert from "node:assert/strict";
import { START, boot, init, step, type Action, type Setup, type State } from "../src/playgrounds/linux-boot-and-systemd/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const run = (x: Partial<Setup>) => boot({ ...START, ...x });

test("systemd: After= and Requires= with a simple service still start the api too early", () => {
  const r = run({});
  assert.deepEqual([r.rates.started, r.rates.answers, r.tries, r.why], [2, 22, [2], "too-early"]);
});

test("systemd: a service that says when it is ready makes the order true", () => {
  const r = run({ kind: "notify" });
  assert.deepEqual([r.rates.started, r.tries, r.up, r.why], [22, [22], 22, "up"]);
});

test("systemd: After= alone starts nothing, Requires= alone orders nothing", () => {
  const alone = run({ need: "none", kind: "notify" });
  assert.deepEqual([alone.rates.begin, alone.tries, alone.why], [null, [2], "not-pulled-in"]);
  const unordered = run({ after: false, kind: "notify" });
  assert.deepEqual([unordered.rates.begin, unordered.tries, unordered.why], [2, [2], "too-early"]);
});

test("systemd: when rates fails, Requires= holds the api back and Wants= does not", () => {
  const hard = run({ kind: "notify", fault: "crash" }), soft = run({ kind: "notify", fault: "crash", need: "wants" });
  assert.deepEqual([hard.tries, hard.why], [[], "dependency-failed"]);
  assert.deepEqual([soft.tries, soft.why], [[3], "gone"]);
  assert.deepEqual(run({ fault: "crash" }).tries, [2], "a simple service has already counted as started");
});

test("systemd: notify without the message ends at the time limit, although rates works", () => {
  const r = run({ kind: "notify", fault: "silent" });
  assert.deepEqual([r.rates.answers, r.rates.started, r.rates.ends, r.why], [22, null, 92, "dependency-failed"]);
  assert.deepEqual(run({ kind: "notify", fault: "silent", need: "wants" }).tries, [92]);
  assert.equal(run({ fault: "silent" }).rates.ends, null, "a simple service need not say anything");
});

test("systemd: restarting at once hits the limit, with a pause it works", () => {
  const now = run({ retry: "now" }), later = run({ retry: "later" });
  assert.deepEqual([now.tries.length, now.up, now.why], [5, null, "start-limit"]);
  assert.deepEqual([later.tries, later.up], [[2, 7, 12, 17, 22], 22]);
  assert.equal(run({ retry: "later", fault: "crash" }).why, "gone");
  assert.equal(run({ retry: "later", need: "none" }).why, "not-pulled-in");
  assert.deepEqual(run({ retry: "now", kind: "notify" }).tries, [22], "no restart without a failure");
});

test("systemd: guided run and controls", () => {
  let s = play(init(), { type: "predict", value: "refused" }, { type: "boot" }, { type: "predict", value: "waits" }, { type: "set", value: { kind: "notify" } });
  assert.deepEqual([s.prediction, s.ran, s.setup.kind, s.boots], ["refused", true, "notify", 2]);
  assert.equal(boot(s.setup).why, "up");
  assert.deepEqual(step(s, { type: "reset" }), init());
});
