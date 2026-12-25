import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HAPPENED, MOMENTS, NO_PINS, OBJS,
  alive, explain, holders, init, pinCount, report, revealed, solved, step,
  type Action, type Pins, type State,
} from "../src/playgrounds/performance-ebpf-program-lifecycle/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const pins = (...o: (keyof Pins)[]): Pins => ({ ...NO_PINS, ...Object.fromEntries(o.map((x) => [x, true])) });
const survivors = (p: Pins) => OBJS.filter((o) => alive(holders(p, "stopped"), o));
const all: Pins[] = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => ({ link: !!(n & 1), prog: !!(n & 2), map: !!(n & 4) }));

test("ebpf lifecycle: without pins the agent takes everything with it", () => {
  assert.deepEqual(survivors(NO_PINS), []);
  const r = report(NO_PINS);
  assert.equal(HAPPENED, 640);
  assert.equal(r.reported, 300);
  assert.equal(r.missed, 340);
});

test("ebpf lifecycle: a loaded program has no link and never ran", () => {
  assert.ok(!alive(holders(NO_PINS, "loaded"), "link"));
  assert.ok(alive(holders(NO_PINS, "loaded"), "prog"));
  assert.deepEqual(holders(NO_PINS, "attached").prog, ["agent", "link"]);
});

test("ebpf lifecycle: references run from link to program to map, never back", () => {
  assert.deepEqual(survivors(pins("map")), ["map"]);
  assert.deepEqual(survivors(pins("prog")), ["prog", "map"]);
  assert.deepEqual(survivors(pins("link")), ["link", "prog", "map"]);
});

test("ebpf lifecycle: a pinned map keeps the total and loses the gap", () => {
  const r = report(pins("map"));
  assert.equal(r.reported, 600);
  assert.equal(r.missed, 40);
});

test("ebpf lifecycle: a pinned program that nothing calls saves no event", () => {
  assert.equal(report(pins("prog")).reported, 300);
  assert.equal(report(pins("prog", "map")).reported, 600);
});

test("ebpf lifecycle: a pinned link alone counts everything where nobody looks", () => {
  const r = report(pins("link"));
  assert.equal(r.reported, 300);
  assert.equal(r.stranded, 640);
  assert.ok(alive(holders(pins("link"), "back"), "link"));
});

test("ebpf lifecycle: link and map together are the smallest answer", () => {
  assert.equal(report(pins("link", "map")).reported, 640);
  for (const p of all) {
    assert.equal(solved(p), p.link && p.map);
    if (solved(p)) assert.ok(pinCount(p) >= 2);
    for (const m of MOMENTS) assert.ok(explain(p, m).length > 20);
  }
  assert.ok(!alive(holders(pins("link", "map"), "back"), "link"));
});

test("ebpf lifecycle: the prediction is revealed when the agent stops, then locked", () => {
  let s = run(init(), { type: "guess", value: "goes-on" }, { type: "moment", value: "attached" });
  assert.ok(!revealed(s));
  s = run(s, { type: "moment", value: "stopped" }, { type: "guess", value: "gone" });
  assert.ok(revealed(s));
  assert.equal(s.guess, "goes-on");
  s = run(s, { type: "moment", value: "back" }, { type: "pin", obj: "map" }, { type: "pin", obj: "link" });
  assert.equal(s.tried.length, 3);
  assert.ok(solved(s.pins));
  assert.deepEqual(step(s, { type: "reset" }), init());
});
