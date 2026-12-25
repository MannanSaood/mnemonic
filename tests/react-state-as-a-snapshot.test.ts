import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement as h, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { explain, init, result, revealed, step, work, type Op, type Press } from "../src/playgrounds/react-state-as-a-snapshot/model.ts";

/** Runs the same lines on React's own queue: a set call during render makes React render again. */
function real(start: number, ops: Op[]): number {
  let out = NaN;
  function Cart() {
    const [qty, setQty] = useState(start);
    const [ran, setRan] = useState(false);
    if (!ran) { setRan(true); for (const op of ops) { if (op === "plain") setQty(qty + 1); else if (op === "fn") setQty((q) => q + 1); else setQty(5); } }
    out = qty;
    return h("p", null, qty);
  }
  renderToStaticMarkup(h(Cart));
  return out;
}
const press = (photo: number, ops: Op[], guess = 0): Press => ({ photo, ops, guess, got: result(photo, ops), renders: 1 });

test("react-state-as-a-snapshot: the model's queue gives what React gives", () => {
  const all: Op[] = ["plain", "fn", "five"];
  const lists: Op[][] = [[], ...all.map((a) => [a]), ...all.flatMap((a) => all.map((b) => [a, b])), ...all.flatMap((a) => all.flatMap((b) => all.map((c) => [a, b, c])))];
  for (const start of [0, 1, 7]) for (const ops of lists) assert.equal(result(start, ops), real(start, ops), `${start} ${ops}`);
});

test("react-state-as-a-snapshot: three values add one, three functions add three", () => {
  assert.equal(result(1, ["plain", "plain", "plain"]), 2);
  assert.equal(result(1, ["fn", "fn", "fn"]), 4);
  assert.deepEqual(work(0, ["fn", "five", "fn"]).map((q) => q.after), [1, 5, 6]);
});

test("react-state-as-a-snapshot: goals and explanations", () => {
  let s = step(init(), { type: "predict", value: "four" });
  s = step(s, { type: "pressed", press: press(1, ["plain", "plain", "plain"], 2) });
  assert.ok(revealed(s) && s.hits === 1);
  assert.match(explain(s.last!), /asked for 2/);
  s = step(s, { type: "pressed", press: press(2, ["fn", "fn", "fn"]) });
  s = step(s, { type: "pressed", press: press(5, ["plain", "five", "fn", "fn"]) });
  assert.match(explain(s.last!), /Line 2 replaces everything above it with 5\. The 2 functions below add 2/);
  s = step(s, { type: "message", message: { ordered: 2, shown: 2, reads: "photo", later: 6 } });
  assert.deepEqual([...s.done].sort(), ["all", "late", "mix", "one"]);
});
