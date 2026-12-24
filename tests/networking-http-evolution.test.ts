import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PACKETS, PER, PRESETS, PROTOS, RESPONSES, RTT, all, init, owner, ready, simulate, step, summary, type Action, type State,
} from "../src/playgrounds/networking-http-evolution/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const late = (s: State) => all(s).map((r) => r.late.length);

test("http: every protocol carries the same 32 packets, one per millisecond", () => {
  for (const p of PROTOS) for (const c of [1, 6] as const) {
    const pk = simulate(p, [], c).flatMap((r) => r.packets);
    assert.equal(pk.length, PACKETS);
    assert.equal(new Set(pk.map((x) => x.arrive)).size, PACKETS);
    assert.ok(simulate(p, [], c).every((r) => r.packets.length === PER));
  }
});

test("http: without loss HTTP/2 and HTTP/3 are equal and HTTP/1.1 queues requests", () => {
  const [, h2, h3] = all(init());
  assert.equal(h2.end, RTT + PACKETS - 1);
  assert.equal(h3.end, h2.end);
  const one = simulate("h1", [], 1);
  assert.equal(one[1].asked, one[0].done, "the second request waits for the first response");
  const six = simulate("h1", [], 6);
  assert.equal(six.filter((r) => r.asked === 0).length, 6);
  assert.ok(six[6].asked > 0 && six[7].asked > 0);
  assert.ok(Math.max(...one.map((r) => r.done)) > 400);
});

test("http: one lost packet makes all eight late on HTTP/2 and only C on HTTP/3", () => {
  const s = run(init(), { type: "predict", value: "all" }, { type: "preset", preset: "one" });
  assert.equal(owner(11), "C");
  const [, h2, h3] = all(s);
  assert.equal(h2.late.length, RESPONSES);
  assert.deepEqual(h3.late, [2]);
  assert.equal(h2.end, h3.end, "the last response is no faster on HTTP/3");
  assert.equal(ready(h2, 100), 0);
  assert.equal(ready(h3, 100), 7);
  assert.equal(h2.held, 21);
  assert.equal(s.revealed, true);
});

test("http: with HTTP/1.1 a loss stays on its connection", () => {
  const s = run(init(), { type: "preset", preset: "one" });
  assert.ok(late(s)[0] >= 1 && late(s)[0] <= 2);
  assert.equal(summary("h1", [1], 1).late.length, RESPONSES, "on one connection everything behind it is late");
});

test("http: three losses hit three streams, a burst hits all of them", () => {
  const three = run(init(), { type: "preset", preset: "three" });
  assert.equal(new Set(PRESETS.three.map(owner)).size, 3);
  assert.deepEqual(late(three).slice(1), [8, 3]);
  const burst = run(init(), { type: "preset", preset: "burst" });
  assert.deepEqual(late(burst).slice(1), [8, 8]);
});

test("http: a loss at the very end stalls little, and pressing a packet again brings it back", () => {
  let s = run(init(), { type: "toggle", n: PACKETS });
  assert.deepEqual(late(s).slice(1), [1, 1]);
  s = run(s, { type: "toggle", n: PACKETS }, { type: "toggle", n: 99 });
  assert.deepEqual(s.lost, []);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
