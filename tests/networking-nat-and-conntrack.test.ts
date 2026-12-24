import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CAPACITY, clock, feed, init, left, start, step, type Action, type State,
} from "../src/playgrounds/networking-nat-and-conntrack/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const HOUR: Action = { type: "wait", seconds: 3600 };

test("nat: an hour of silence loses the message and tells nobody", () => {
  const s = run(init(), { type: "predict", value: "nothing" }, HOUR, { type: "server" });
  assert.equal(feed(s), undefined);
  assert.equal(s.expiredAt, 350);
  assert.equal(s.client, "open", "the client still calls it open");
  assert.equal(s.lost, 1);
  assert.equal(s.revealed, true);
});

test("nat: under the timeout the row is refreshed by traffic", () => {
  const five: Action = { type: "wait", seconds: 300 };
  const s = run(init(), five, { type: "server" }, five, { type: "client" }, five, { type: "server" });
  assert.equal(s.delivered, 2);
  assert.equal(left(s, feed(s)!), 350);
});

test("nat: the two hour default finds out too late, sixty seconds never loses the row", () => {
  const late = run(init(), { type: "wait", seconds: 10800 });
  assert.equal(late.client, "reset");
  assert.equal(late.events[0].t, 7200);
  const good = run(init(), { type: "keepalive", value: 60 }, { type: "wait", seconds: 10800 }, { type: "server" });
  assert.equal(good.probes, 180);
  assert.equal(good.delivered, 1);
  assert.equal(good.client, "open");
});

test("nat: without keepalive a writing client learns by reset, and can reconnect", () => {
  let s = run(start(350, 0), HOUR, { type: "client" });
  assert.equal(s.client, "reset");
  s = run(s, { type: "reconnect" }, { type: "server" });
  assert.equal(s.delivered, 1);
  assert.notEqual(feed(s)!.outside, feed(init())!.outside);
});

test("nat: a long timeout keeps the feed and fills the table with dead rows", () => {
  const burst: Action = { type: "burst" };
  const s = run(init(), { type: "timeout", value: 432_000 }, burst, HOUR, burst, HOUR, burst);
  assert.equal(s.rows.length, CAPACITY);
  assert.equal(s.refused, 2);
  assert.equal(run(s, { type: "server" }).delivered, 1, "existing rows still work");
  const short = run(init(), { type: "keepalive", value: 60 }, burst, HOUR, burst, HOUR, burst);
  assert.equal(short.refused, 0);
  assert.equal(short.rows.length, 4);
});

test("nat: a full table also blocks a reconnect", () => {
  const burst: Action = { type: "burst" };
  const s = run(start(350, 0), HOUR, { type: "client" }, burst, burst, burst, { type: "reconnect" });
  assert.equal(s.client, "reset");
  assert.equal(s.refused, 2);
});

test("nat: changing a setting starts over but keeps the prediction", () => {
  const s = run(init(), { type: "predict", value: "late" }, HOUR, { type: "timeout", value: 3600 });
  assert.equal(s.t, 0);
  assert.equal(s.prediction, "late");
  assert.equal(clock(5400), "1 h 30 min");
  assert.equal(clock(432_000), "5 days");
});
