import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL, CLASHES, DEPLOYS, LISTED, LISTED_TRIES, init, search, step, summary, tightestFirst, why, type State } from "../src/playgrounds/algorithms-backtracking-and-pruning/model.ts";

function orders(a: number[]): number[][] { return a.length < 2 ? [a] : a.flatMap((x, i) => orders([...a.slice(0, i), ...a.slice(i + 1)]).map((r) => [x, ...r])); }

test("checking at the end visits the whole tree", () => {
  assert.equal(ALL, 3 + 9 + 27 + 81 + 243 + 729);
  assert.equal(CLASHES.length, 8);
  assert.equal(DEPLOYS.length, 6);
});
test("every order finds the same number of plans, and the work differs more than tenfold", () => {
  const all = orders(LISTED).map((o) => search(o, "each"));
  assert.ok(all.every((r) => r.plans === search(LISTED, "end").plans && r.plans === 4));
  assert.equal(LISTED_TRIES, 354);
  assert.equal(Math.min(...all.map((r) => r.tries)), 30);
});
test("nothing is ever visited below a dead end", () => {
  const { cells } = search(LISTED, "each");
  const dead = new Set(cells.filter((c) => c.dead).map((c) => `${c.depth}:${c.at}`));
  for (const c of cells) for (let d = c.depth - 1, at = Math.floor(c.at / 3); d >= 0; d--, at = Math.floor(at / 3)) assert.ok(!dead.has(`${d}:${at}`));
});
test("scenarios: check each step, move Billing up, take the tightest first", () => {
  let s: State = step(init(), { type: "when", when: "each" });
  assert.match(summary(s), /from 1,092 to 354/);
  for (const at of [4, 3, 2, 1]) s = step(s, { type: "up", at });
  assert.equal(DEPLOYS[s.order[0]], "Billing");
  console.log(search(s.order, "each").tries, why(s));
  s = step(s, { type: "tightest" });
  assert.equal(search(tightestFirst(), "each").tries, 30);
  assert.match(summary(s), /same 4 plans with 30 tries.*354, 11\.8 times/);
  assert.match(why(s), /row 1, where Billing/);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
