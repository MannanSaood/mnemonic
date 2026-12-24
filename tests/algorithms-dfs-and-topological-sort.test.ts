import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TABLES, done, init, keys, load, markOf, onSight, open, rejected, reversed, step, summary,
  type Action, type State,
} from "../src/playgrounds/algorithms-dfs-and-topological-sort/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const names = (l: { table: string }[]) => l.map((x) => x.table);

test("dfs: a proper walk leaves tables in an order that loads everything when reversed", () => {
  const s = step(init(), { type: "finish" });
  assert.ok(done(s));
  assert.deepEqual(names(reversed(s)), ["products", "customers", "cards", "orders", "order_lines", "shipments", "invoices", "payments", "refunds"]);
  assert.equal(rejected(reversed(s)).length, 0);
  assert.equal(rejected(load(s, s.left)).length, 7); // not reversed: only the two tables without parents load
});

test("dfs: the order of first sight loses three tables", () => {
  const s = step(init(), { type: "finish" });
  assert.deepEqual(names(rejected(onSight(s))), ["payments", "refunds", "order_lines"]);
  assert.match(summary(s), /loads all 9.*loses 3: payments, refunds and order_lines\. payments was seen before cards/);
});

test("dfs: any start and any route works, as long as tables are left only when finished", () => {
  let seed = 7;
  const pick = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let i = 0; i < 200; i++) {
    let s = init();
    while (!done(s)) {
      const o = open(s);
      s = o.length ? step(s, { type: "enter", id: o[pick(o.length)] }) : step(s, { type: "leave" });
    }
    assert.equal(rejected(reversed(s)).length, 0);
    assert.equal(s.early.length, 0);
  }
});

test("dfs: leaving early breaks the reversed list and the summary names the slip", () => {
  let s = run(init(), { type: "enter", id: "products" }, { type: "enter", id: "order_lines" }, { type: "leave" });
  assert.match(s.note, /You left order_lines while refunds below it was untouched/);
  s = step(s, { type: "finish" });
  assert.ok(rejected(reversed(s)).length > 0);
  assert.match(summary(s), /You left order_lines before refunds/);
});

test("dfs: leaving customers at once loses most tables", () => {
  const s = run(init(), { type: "enter", id: "customers" }, { type: "leave" }, { type: "finish" });
  assert.ok(rejected(reversed(s)).length >= 6);
  assert.match(summary(s), /You left customers before orders and cards/);
});

test("dfs: the extra key closes a loop, found from every start, and the path names it", () => {
  const s = run(init(), { type: "loop", on: true }, { type: "finish" });
  assert.deepEqual(s.cycle, ["orders", "invoices", "orders"]);
  assert.equal(markOf(s, "orders"), "progress");
  assert.deepEqual(open(s), []);
  assert.match(summary(s), /after 3 of 9 tables.*orders → invoices → orders/);
  for (const t of TABLES) {
    const r = run(init(), { type: "loop", on: true }, { type: "enter", id: t.id }, { type: "finish" });
    assert.ok(r.cycle, t.id);
  }
  assert.equal(keys(s).length, 11);
});

test("dfs: guards, prediction lock, restart and reset", () => {
  const a = init();
  assert.equal(step(a, { type: "leave" }), a);
  let s = step(a, { type: "enter", id: "customers" });
  assert.equal(step(s, { type: "enter", id: "refunds" }), s);
  assert.equal(summary(s), "");
  s = run(s, { type: "predict", value: "in" }, { type: "finish" }, { type: "predict", value: "reversed" });
  assert.equal(s.prediction, "in");
  s = step(s, { type: "restart" });
  assert.ok(s.revealed && !s.entered.length);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
