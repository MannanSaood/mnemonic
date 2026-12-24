import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PORTS, REAL_PORTS, forecast, init, maxRate, onServer, step, type Action, type State,
} from "../src/playgrounds/networking-ports-sockets-multiplexing/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("ports: many sockets share one server port, and a segment finds exactly one", () => {
  const s = run(init(), { type: "fill", server: 0 }, { type: "client", client: 1 }, { type: "fill", server: 0 });
  assert.equal(onServer(s.conns, 0).length, 12);
  assert.equal(s.peak, 12);
  const a = run(s, { type: "cell", server: 0, port: PORTS[2] });
  const b = run(s, { type: "client", client: 0 }, { type: "cell", server: 0, port: PORTS[2] });
  assert.notEqual(a.lookup!.hit, b.lookup!.hit, "same ports, different client address, different socket");
});

test("ports: a full destination fails, another destination reuses the same ports", () => {
  let s = run(init(), { type: "predict", value: "fail" }, { type: "fill", server: 0 }, { type: "connect", server: 0 });
  assert.equal(s.failed, true);
  assert.match(s.note, /EADDRNOTAVAIL/);
  assert.equal(s.revealed, false);
  s = run(s, { type: "connect", server: 1 });
  assert.equal(s.failed, false);
  assert.equal(s.reused, true);
  assert.equal(s.revealed, true);
  assert.equal(s.conns.at(-1)!.port, PORTS[0]);
});

test("ports: every 5-tuple in the table is unique", () => {
  const s = run(init(), { type: "fill", server: 0 }, { type: "fill", server: 1 }, { type: "client", client: 1 }, { type: "fill", server: 1 });
  assert.equal(new Set(s.conns.map((c) => `${c.client}/${c.port}/${c.server}`)).size, 18);
});

test("ports: closing does not free the ports until TIME-WAIT ends", () => {
  let s = run(init(), { type: "fill", server: 0 }, { type: "closeAll" }, { type: "connect", server: 0 });
  assert.equal(s.failed, true);
  s = run(s, { type: "wait" }, { type: "connect", server: 0 });
  assert.equal(s.failed, false);
  assert.equal(s.conns.length, 1);
});

test("ports: a segment that matches nothing gets a RST", () => {
  const s = run(init(), { type: "cell", server: 0, port: PORTS[0] });
  assert.equal(s.lookup!.hit, null);
  assert.match(s.note, /RST/);
});

test("ports: the full-size numbers in the lesson", () => {
  assert.equal(REAL_PORTS, 28232);
  assert.equal(maxRate(1), 470);
  assert.equal(forecast(300, 1).ok, true);
  assert.equal(Math.round(forecast(800, 1).failsAfter!), 35);
  assert.equal(forecast(800, 2).ok, true);
});
