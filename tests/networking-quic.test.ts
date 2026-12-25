import { test } from "node:test";
import assert from "node:assert/strict";
import { delayed, init, PACKETS, runs, simulate, step, total, type Action, type State } from "../src/playgrounds/networking-quic/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const MOVE: Action = { type: "move", after: 10 }, LOSE: Action = { type: "lose", on: true };

test("quic: a new connection sends after one round trip, TCP with TLS 1.3 after two", () => {
  const [tcp, quic] = runs(init());
  assert.equal(tcp.packets[0].sent, 200);
  assert.equal(quic.packets[0].sent, 100);
  assert.equal(total(tcp) - total(quic), 100);
});

test("quic: a new address silences TCP for two round trips and QUIC not at all", () => {
  const s = run(init(), { type: "predict", value: "two" }, MOVE);
  const [tcp, quic] = runs(s);
  assert.equal(s.revealed, true);
  assert.deepEqual([tcp.silent, quic.silent], [200, 0]);
  assert.deepEqual([tcp.connections, quic.connections], [2, 1]);
  assert.equal(total(tcp) - total(quic), 300);
  assert.equal(total(quic), total(runs(init())[1]), "the move costs QUIC nothing here");
});

test("quic: the saving grows with the round trip", () => {
  const saved = (ms: number) => { const [t, q] = runs(run(init(), MOVE, { type: "rtt", ms })); return total(t) - total(q); };
  assert.equal(saved(300), 900);
  assert.equal(saved(20), 60);
});

test("quic: a loss delays every photo on TCP and one on QUIC", () => {
  const s = run(init(), LOSE);
  const [tcp, quic] = runs(s);
  assert.deepEqual(delayed(tcp, s), [0, 1, 2, 3]);
  assert.deepEqual(delayed(quic, s), [0]);
});

test("quic: each run delivers every packet once and in order within its queue", () => {
  for (const proto of ["tcp", "quic"] as const) for (const move of [0, 1, 5, 19]) for (const lose of [true, false]) {
    const r = simulate(proto, 100, move, lose);
    assert.equal(r.packets.length, PACKETS);
    assert.ok(r.packets.every((p) => p.deliver >= p.arrive && p.arrive >= p.sent + 50));
    for (let i = 1; i < PACKETS; i++) assert.ok(r.packets[i].sent > r.packets[i - 1].sent);
  }
});

test("quic: a copy that is due after the move uses the new TCP connection", () => {
  const r = simulate("tcp", 100, 5, true);
  assert.ok(r.packets[4].arrive >= r.moved! + 200 + 50);
});

test("quic: inputs are clamped, the prediction is fixed, reset clears all", () => {
  const s = run(init(), { type: "rtt", ms: 9999 }, { type: "move", after: 99 }, { type: "predict", value: "same" });
  assert.equal(s.rtt, 300);
  assert.equal(s.moveAfter, PACKETS - 1);
  assert.equal(s.prediction, null);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
