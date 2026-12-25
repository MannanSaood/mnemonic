import { test } from "node:test";
import assert from "node:assert/strict";
import { bill, FIXES, init, per1000, regret, running, step, total, type State } from "../src/playgrounds/delivery-and-cloud-cloud-cost/model.ts";

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);
const cleanUp = (s: State) => FIXES.reduce((t, id) => step(t, { type: "fix", id }), s);

test("the first bill, line by line", () => {
  assert.deepEqual(bill(init()).map((l) => Math.round(l.cost)), [864, 920, 540, 270, 160]);
  near(total(init()), 2754); near(per1000(init()), 13.77);
});
test("every measure saves something, also after the others", () => {
  for (const id of FIXES) assert.ok(total(step(init(), { type: "fix", id })) < total(init()), id);
  assert.ok(total(cleanUp(init())) < total(init()) * 0.55);
});
test("signing before the clean-up costs more for the same measures", () => {
  const early = cleanUp(step(init(), { type: "sign" })), late = step(cleanUp(init()), { type: "sign" });
  assert.equal(early.signed, 12); assert.equal(late.signed, 7);
  assert.ok(total(early) > total(late)); near(regret(early), (total(early) - total(late)) * 12); near(regret(late), 0);
});
test("a contract stays, and more machines are paid at the full price", () => {
  const s = step(step(init(), { type: "sign" }), { type: "sign" });
  assert.equal(s.signed, 12);
  const more = step(s, { type: "customers", value: 400_000 });
  assert.equal(running(more), 16); near(bill(more)[0].cost, (12 * 0.6 + 4) * 720 * 0.1);
});
test("growth raises the bill and lowers the cost per customer", () => {
  const big = step(init(), { type: "customers", value: 400_000 });
  assert.ok(total(big) > total(init())); assert.ok(per1000(big) < per1000(init()));
});
test("odd input stays harmless", () => {
  assert.equal(step(init(), { type: "customers", value: NaN }).customers, 200_000);
  assert.equal(step(init(), { type: "price", key: "discount", value: 500 }).prices.discount, 90);
});
