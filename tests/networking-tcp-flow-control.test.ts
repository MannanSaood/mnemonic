import { test } from "node:test";
import assert from "node:assert/strict";
import {
  APP_RATE, SEND_BUF, advertised, inFlight, inReceiveBuffer, inSendBuffer, init, step, stuck, usable,
  type Action, type State,
} from "../src/playgrounds/networking-tcp-flow-control/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const T = (n: number): Action => ({ type: "tick", n });
const rate = (r: number): Action => ({ type: "rate", rate: r });

test("flow: a reader that keeps up never blocks the sender", () => {
  const s = run(init(), T(300));
  assert.equal(s.blockedTicks, 0);
  assert.ok(advertised(s) > 0);
});

test("flow: a stopped reader closes the window, write() blocks, nothing is lost", () => {
  const s = run(init(), { type: "predict", value: "blocks" }, T(20), rate(0), T(100));
  assert.equal(advertised(s), 0);
  assert.equal(inReceiveBuffer(s), 64);
  assert.equal(inSendBuffer(s), SEND_BUF);
  assert.equal(s.blocked, true);
  assert.equal(s.revealed, true);
  assert.equal(s.written, s.read + inReceiveBuffer(s) + inFlight(s) + inSendBuffer(s));
  assert.ok(s.probesSent >= 1);
});

test("flow: the sender settles at the reader's speed whatever the buffer size", () => {
  for (const buf of [32, 64, 256]) {
    const a = run(init(), { type: "buf", buf }, rate(3), T(300));
    const b = run(a, T(200));
    assert.ok(Math.abs((b.written - a.written) / 200 - 3) < 0.1, `buf ${buf}`);
  }
});

test("flow: a bigger buffer only delays the first block", () => {
  const first = (buf: number) => run(init(), { type: "buf", buf }, rate(0), T(200)).blockedAfter!;
  assert.ok(first(32) < first(64) && first(64) < first(256));
  // Everything the two buffers hold, written at 8 KB per tick, then one blocked tick.
  assert.equal(first(256), (256 + SEND_BUF) / APP_RATE + 1);
});

test("flow: a reader that resumes reopens the window", () => {
  const s = run(init(), rate(0), T(100), rate(10), T(100));
  assert.equal(s.blocked, false);
  assert.ok(usable(s) > 0);
});

test("flow: with updates lost, probes recover and no probes means stuck for good", () => {
  const base = run(init(), { type: "loseUpdates", on: true }, rate(0), T(60));
  const probed = run(base, rate(10), T(200));
  assert.ok(probed.updatesLost > 0);
  assert.equal(stuck(probed), false);
  assert.ok(probed.read > base.read + 64);
  const dead = run(base, { type: "probes", on: false }, rate(10), T(1000));
  assert.equal(stuck(dead), true);
  assert.equal(dead.read, base.rcvNxt, "the reader drained its buffer and then waited forever");
});

test("flow: the window's right edge never moves back and the sender never passes it", () => {
  let s = init(), edge = s.rcvEdge;
  for (let i = 0; i < 600; i++) {
    if (i % 40 === 0) s = step(s, rate([0, 3, 10, 1, 8][(i / 40) % 5]));
    s = step(s, T(1));
    assert.ok(s.rcvEdge >= edge);
    assert.ok(s.sndNxt <= s.rcvEdge);
    assert.ok(inReceiveBuffer(s) <= s.buf);
    edge = s.rcvEdge;
  }
});
