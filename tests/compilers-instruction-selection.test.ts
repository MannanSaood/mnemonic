import { test } from "node:test";
import assert from "node:assert/strict";
import { RULES, TREES, best, cost, greedy, init, matches, nodes, open, step, type Action, type Cover, type Cpu, type State, type Tree } from "../src/playgrounds/compilers-instruction-selection/model.ts";

const root = (t: Tree) => TREES[t].root;
const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const lay = (s: State, c: Cover) => play(s, ...c.picks.map((p): Action => ({ type: "pick", rule: p.rule })));

test("selection: one instruction for each step", () => {
  const c = greedy("x86", root("value"), false);
  assert.equal(c.cost, 11);
  assert.equal(c.picks.length, 6);
});

test("selection: one load covers the whole value on x86-64", () => {
  const c = best("x86", root("value"));
  assert.equal(c.cost, 4);
  assert.equal(c.picks.length, 1);
});

test("selection: the largest instruction is not the cheapest for the address", () => {
  assert.equal(greedy("x86", root("address"), true).cost, 3);
  assert.equal(best("x86", root("address")).cost, 2);
});

test("selection: ARM64 needs two instructions for the value", () => {
  const c = best("arm", root("value"));
  assert.equal(c.cost, 5);
  assert.deepEqual(c.picks.map((p) => RULES.arm[p.rule].asm), ["ldr r, [r, #]", "add r, r, r, lsl 3"]);
});

test("selection: a cover holds every step exactly once", () => {
  for (const cpu of ["x86", "arm"] as Cpu[]) for (const t of ["value", "address"] as Tree[]) {
    const all = nodes(root(t)).filter((x) => x.op !== "reg").map((x) => x.id).sort();
    for (const c of [best(cpu, root(t)), greedy(cpu, root(t), true), greedy(cpu, root(t), false)]) assert.deepEqual(c.picks.flatMap((p) => p.covers).sort(), all);
  }
});

test("selection: guided scenarios reach their goals", () => {
  let s = lay(init(), greedy("x86", root("value"), false));
  assert.ok(s.goals.plain && open(s).length === 0 && cost(s) === 11);
  s = lay(step(s, { type: "clear" }), best("x86", root("value")));
  assert.equal(s.goals.one, true);
  s = lay(step(s, { type: "tree", tree: "address" }), greedy("x86", root("address"), true));
  assert.equal(s.goals.large, false);
  s = lay(step(s, { type: "undo" }), best("x86", root("address")));
  assert.equal(s.goals.large, true);
  s = play(s, { type: "tree", tree: "value" }, { type: "cpu", cpu: "arm" });
  assert.ok(matches("arm", open(s)[0]).length > 1);
  s = lay(s, best("arm", root("value")));
  assert.equal(s.goals.port, true);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
