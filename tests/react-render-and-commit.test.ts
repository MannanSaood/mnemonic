import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { difference, idle, init, lost, makeOrders, matching, revealed, step, textOf, verdict, type Run } from "../src/playgrounds/react-render-and-commit/model.ts";

const orders = makeOrders(8);
const run = (r: Partial<Run>): Run => ({ what: "x", mode: "react", size: 8, ran: 10, rowsRan: 8, touched: 0, ms: 1, ticksBefore: 0, ticksAfter: 0, ticksExpected: 0, ...r });

test("react-render-and-commit: typing ord matches all orders at each letter, and calls every row", () => {
  for (const q of ["o", "or", "ord"]) {
    assert.equal(matching(orders, q).length, 8, q);
    assert.deepEqual(difference(orders, matching(orders, q)), { added: [], removed: [] });
    let calls = 0;
    const Row = ({ text }: { text: string }) => { calls++; return h("li", null, text); };
    renderToStaticMarkup(h("ul", null, matching(orders, q).map((o) => h(Row, { key: o.id, text: textOf(o) }))));
    assert.equal(calls, 8);
  }
});

test("react-render-and-commit: typing 412 keeps two rows and removes six", () => {
  assert.deepEqual(difference(orders, matching(orders, "41")), { added: [], removed: [] });
  assert.deepEqual(matching(orders, "412").map((o) => o.id), ["ORD-4121", "ORD-4128"]);
  assert.equal(difference(orders, matching(orders, "412")).removed.length, 6);
});

test("react-render-and-commit: goals follow from the measurements", () => {
  let s = step(init(), { type: "predict", value: "eight" });
  s = step(s, { type: "measured", run: run({}) });
  assert.ok(idle(s.runs[0]) && revealed(s) && s.done.includes("idle"));
  assert.equal(step(s, { type: "predict", value: "none" }).predict, "eight");
  s = step(s, { type: "measured", run: run({ touched: 3, ticksBefore: 2, ticksExpected: 1, ticksAfter: 1 }) });
  assert.ok(s.done.includes("part") && lost(s.runs[1]) === 0);
  s = step(s, { type: "measured", run: run({ mode: "rewrite", touched: 16, ticksBefore: 2, ticksExpected: 2 }) });
  assert.ok(s.done.includes("lost"));
  assert.match(verdict(s.runs[2]), /2 ticks went/);
  assert.equal(s.ran, 30);
  assert.equal(s.touched, 19);
});
