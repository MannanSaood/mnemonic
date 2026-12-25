import { test } from "node:test";
import assert from "node:assert/strict";
import {
  IDS, MANY, PARTS, arrivals, board, breakEven, init, luck, partOf, pays, step, worstChoice, yearCost,
  type Action,
} from "../src/playgrounds/design-patterns-cost-of-change-and-complexity/model.ts";

const run = (...a: Action[]) => a.reduce(step, init());

test("cost of change: the currency pays at 8%, the plug-in system never does", () => {
  assert.equal(Math.round(breakEven(partOf("currency"))), 8);
  assert.ok(breakEven(partOf("plugins")) > 100);
  assert.ok(breakEven(partOf("rules")) > 100);
});

test("cost of change: three parts pass at the first odds and cost 2.5 days together", () => {
  const p = pays(init());
  assert.deepEqual([...p].sort(), ["currency", "ids", "rounding"]);
  assert.equal(p.reduce((n, id) => n + partOf(id).now, 0), 2.5);
});

test("cost of change: over 200 years, everything early is dearest and picking by odds is cheapest", () => {
  let s = run({ type: "play", years: MANY });
  for (const id of pays(s)) s = step(s, { type: "toggle", id });
  const b = board(s);
  assert.ok(b.all > b.none * 1.4, JSON.stringify(b));
  assert.ok(b.mine < b.none * 0.65, JSON.stringify(b));
  assert.equal(worstChoice(s), null);
});

test("cost of change: no other plan has a lower expected cost than the parts above break-even", () => {
  const s = init();
  const expected = (built: string[]) => PARTS.reduce((n, p) => n + (built.includes(p.id) ? p.now : 0)
    + (s.chance[p.id] / 100) * (built.includes(p.id) ? p.prepared : p.late), 0);
  const best = expected(pays(s));
  for (let m = 0; m < 1 << IDS.length; m++) assert.ok(expected(IDS.filter((_, i) => m & (1 << i))) >= best - 1e-9);
});

test("cost of change: the second database becomes worth it when a customer has signed", () => {
  let s = init();
  assert.ok(!pays(s).includes("database"));
  s = step(s, { type: "chance", id: "database", value: 90 });
  assert.ok(pays(s).includes("database"));
});

test("cost of change: a year does not change with the plan, and the draw matches the chances", () => {
  const s = init();
  assert.deepEqual(arrivals(7, s.chance), arrivals(7, s.chance));
  assert.equal(arrivals(1, s.chance).length > 0, true);
  IDS.forEach((id, i) => {
    let n = 0;
    for (let y = 1; y <= 2000; y++) if (luck(y, i) < s.chance[id]) n++;
    assert.ok(Math.abs(n / 20 - s.chance[id]) < 4, `${id} ${n / 20}`);
  });
  assert.equal(yearCost(["currency"], ["currency"]), 2);
  assert.equal(yearCost([], ["currency"]), 13);
});

test("cost of change: the prediction is locked once a year was played, and reset clears", () => {
  let s = run({ type: "predict", value: "both" }, { type: "play", years: 1 }, { type: "predict", value: "currency" });
  assert.equal(s.predict, "both");
  s = step(s, { type: "play", years: 1 });
  assert.equal(s.years, 2);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
