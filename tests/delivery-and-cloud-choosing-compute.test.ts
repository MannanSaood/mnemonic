import { test } from "node:test";
import assert from "node:assert/strict";
import { cheapest, connections, copies, cost, crossover, init, step, type State } from "../src/playgrounds/delivery-and-cloud-choosing-compute/model.ts";

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);
const preset = (id: string): State => step(init(), { type: "preset", id });

test("the three bills of the shop", () => {
  const s = init();
  near(cost(s, "machine"), 8 * 720 * 0.05);
  near(cost(s, "container"), (2 * 8 + 2 * 14 + 8 * 2) * 30 * 0.06);
  near(cost(s, "fn"), 224.64 * 0.2 + 12480 * 0.06);
  assert.equal(cheapest(s), "container");
});
test("rare calls suit a function, a flat load suits machines", () => {
  assert.equal(cheapest(preset("rare")), "fn");
  assert.equal(cheapest(preset("flat")), "machine");
});
test("two hours of care take the win from the machines", () => {
  assert.equal(cheapest(step(preset("flat"), { type: "price", key: "care", value: 2 })), "container");
});
test("slow calls make the functions exceed the connections", () => {
  const s = step(init(), { type: "load", key: "ms", value: 1000 });
  assert.equal(connections(s, "fn"), 400); assert.ok(connections(s, "fn") > s.limit);
  assert.equal(connections(s, "container"), 200); assert.equal(connections(init(), "fn"), 80);
});
test("at the crossover both cost the same", () => {
  const s = preset("rare"), k = crossover(s)!;
  assert.ok(k > 1);
  const t: State = { ...s, load: { ...s.load, night: 0, day: s.load.day * k, peak: s.load.peak * k } };
  assert.ok(Math.abs(cost(t, "fn") / cost(t, "container") - 1) < 0.01);
  assert.ok(crossover(init())! < 1);
});
test("no load and odd input stay harmless", () => {
  let s = step(init(), { type: "load", key: "peak", value: NaN });
  assert.equal(s.load.peak, 0);
  s = step(step(s, { type: "load", key: "day", value: -5 }), { type: "load", key: "night", value: 0 });
  assert.equal(cost(s, "fn"), 0); assert.equal(copies(s, "day"), 2); assert.equal(crossover(s), null);
});
