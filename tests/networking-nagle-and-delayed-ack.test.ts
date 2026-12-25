import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HEADER, START, WORK, init, pieces, simulate, step, type Action, type Setup, type State,
} from "../src/playgrounds/networking-nagle-and-delayed-ack/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const sim = (c: Partial<Setup> = {}) => simulate({ ...START, ...c });
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("nagle: header then body stalls for the whole acknowledgement delay", () => {
  const r = sim();
  near(r.total, 2 * 0.2 + 40 + WORK);
  assert.equal(r.sent, 2);
  assert.equal(r.held?.bytes, 200);
  near(r.held!.to, 40.2);
  near(r.ackWait!.to - r.ackWait!.from, 40);
});

test("nagle: one write takes one round trip and one packet", () => {
  const r = sim({ writes: "one" });
  near(r.total, 0.2 + WORK);
  assert.equal(r.sent, 1);
  assert.equal(r.held, null);
  assert.equal(r.ackWait, null);
});

test("nagle: TCP_NODELAY is as fast but costs a packet for every write", () => {
  near(sim({ nodelay: true }).total, sim({ writes: "one" }).total);
  assert.equal(sim({ nodelay: true }).sent, 2);
  assert.equal(sim({ nodelay: true, writes: "many" }).sent, 40);
  assert.equal(pieces({ ...START, writes: "many" }).reduce((a, b) => a + b, 0), HEADER + 200);
  assert.equal(sim({ writes: "many" }).sent, 2);
});

test("nagle: with no acknowledgement delay the held packet still costs a round trip", () => {
  near(sim({ ackDelay: 0, rtt: 80 }).total, 160 + WORK);
  near(sim({ writes: "one", rtt: 80 }).total, 80 + WORK);
});

test("nagle: a bigger body does not stall, because full segments force an acknowledgement", () => {
  const r = sim({ body: 3000 });
  near(r.total, 2 * 0.2 + WORK);
  assert.ok(r.total < sim().total);
  assert.equal(r.sent, 4);
});

test("nagle: every setup delivers the whole message in order", () => {
  for (const writes of ["one", "two", "many"] as const) for (const body of [200, 1460, 3000]) for (const nodelay of [true, false]) for (const ackDelay of [0, 40, 200]) for (const rtt of [0.2, 80]) {
    const r = simulate({ writes, body, nodelay, ackDelay, rtt });
    const data = r.packets.filter((p) => p.kind === "data");
    assert.equal(data.reduce((n, p) => n + p.bytes, 0), HEADER + body);
    assert.equal(r.packets.filter((p) => p.kind === "reply").length, 1);
    assert.ok(r.total >= sim({ writes: "one", rtt }).total - 1e-9);
    if (nodelay) assert.equal(r.held, null);
  }
});

test("nagle: the guided path reveals, records and locks the prediction", () => {
  const s = run(init(), { type: "predict", value: "fast" }, { type: "send" }, { type: "predict", value: "stall" }, { type: "set", change: { nodelay: true } }, { type: "set", change: { nodelay: false, writes: "one" } });
  assert.equal(s.prediction, "fast");
  assert.equal(s.history.length, 3);
  assert.ok(s.history[2].total > 40 && s.history[0].total < 1);
  assert.equal(run(init(), { type: "set", change: { rtt: 80 } }).history.length, 0);
  assert.equal(run(init(), { type: "set", change: { body: 3000 } }, { type: "set", change: { writes: "many" } }).setup.body, 200);
});
