import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FEATURES, NOUNS, ONE, SLOTS, challengeDone, init, measure, measures, openSlots, passed, services, step,
  type Action, type Feature, type Grouping, type Slot, type State,
} from "../src/playgrounds/software-architecture-service-granularity-and-decomposition/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const move = (feature: Feature, to: Slot): Action[] => [{ type: "select", feature }, { type: "move", to }];
const missed = (g: Grouping) => measures(g).filter((m) => !m.ok).map((m) => m.id);

test("granularity: one service meets every reason to keep together and misses every reason to split", () => {
  assert.deepEqual(missed(ONE), ["down", "memory", "others"]);
  assert.equal(measure(ONE, "latency").value, 104);
  assert.equal(measure(ONE, "down").value, 103);
  assert.equal(measure(ONE, "others").value, 11);
  assert.equal(measure(ONE, "memory").text, "122 GB");
});

test("granularity: one service per noun doubles the time to place an order and fails every reason to keep together", () => {
  assert.equal(measure(NOUNS, "latency").value, 208);
  assert.deepEqual(missed(NOUNS), ["latency", "half", "together", "down"]);
  assert.equal(measure(NOUNS, "together").value, 3);
  assert.equal(measure(NOUNS, "down").value, 172);
  const s = run(init(), { type: "predict", value: "double" }, { type: "preset", which: "nouns" });
  assert.ok(challengeDone(s, "nouns"));
});

test("granularity: moving Search and Images out of the one service meets all six targets", () => {
  const s = run(init(), ...move("search", 2));
  assert.deepEqual(missed(s.grouping), ["down", "memory", "others"]); // Images still sits with Orders
  assert.equal(measure(s.grouping, "others").value, 1);
  assert.deepEqual(missed({ ...NOUNS, stock: 1, pricing: 1 }), []);
  const t = run(s, ...move("images", 3));
  assert.equal(passed(t.grouping), 6);
  assert.equal(services(t.grouping).length, 3);
});

test("granularity: Payments may sit on either side", () => {
  let s = run(init(), ...move("search", 2), ...move("images", 3));
  assert.equal(measure(s.grouping, "down").value, 43);
  s = run(s, ...move("payments", 4));
  assert.equal(measure(s.grouping, "latency").value, 112);
  assert.equal(measure(s.grouping, "down").value, 86);
  assert.ok(challengeDone(s, "either"));
});

test("granularity: cutting Stock or Pricing away from Orders always fails", () => {
  const all: Grouping[] = [];
  const rec = (i: number, g: Partial<Grouping>) => {
    if (i === FEATURES.length) { all.push(g as Grouping); return; }
    for (const slot of SLOTS) rec(i + 1, { ...g, [FEATURES[i]]: slot });
  };
  rec(0, {});
  const good = all.filter((g) => passed(g) === 6);
  assert.ok(good.length > 0);
  for (const g of good) {
    assert.equal(g.stock, g.orders);
    assert.equal(g.pricing, g.orders);
    assert.notEqual(g.search, g.orders);
    assert.notEqual(g.images, g.orders);
    assert.notEqual(g.images, g.search);
  }
});

test("granularity: the reader is offered the services in use and one new one", () => {
  assert.deepEqual(openSlots(ONE), [{ slot: 1, empty: false }, { slot: 2, empty: true }]);
  assert.equal(openSlots(NOUNS).length, 6);
  assert.deepEqual(run(init(), ...move("search", 2), { type: "reset" }), init());
});
