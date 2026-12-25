import { test } from "node:test";
import assert from "node:assert/strict";
import { PROGRAMS, assignments, compare, idle, init, lookup, rename, run, step, type Action, type State } from "../src/playgrounds/compilers-ssa-form/model.ts";

const play = (s: State, ...as: Action[]) => as.reduce(step, s);
const { ship, parts } = PROGRAMS;
const subsets = (xs: string[]) => Array.from({ length: 2 ** xs.length }, (_, bits) => xs.filter((_, i) => bits & (1 << i)));

test("the source rules do what the story says", () => {
  assert.deepEqual(ship.inputs.map((t) => run(ship.blocks, t)), [2520, 6020]);
  assert.deepEqual(parts.inputs.map((t) => run(parts.blocks, t)), [3, 2]);
});

test("the parents in the data are the immediate dominators", () => {
  for (const p of [ship, parts]) {
    const reach = (without: number) => { const seen = new Set<number>(), go = (b: number) => { if (b === without || seen.has(b)) return; seen.add(b); p.blocks[b].next.forEach(go); }; go(0); return seen; };
    const doms = p.blocks.map((_, b) => p.blocks.map((_, d) => d).filter((d) => d !== b && !reach(d).has(b)));
    p.blocks.forEach((b, j) => {
      const nearest = doms[j].find((d) => doms[j].every((o) => o === d || doms[d].includes(o)));
      assert.equal(b.parent, nearest ?? null, `${p.id} block ${j}`);
    });
  }
});

test("every name is assigned in exactly one place, whatever the phis", () => {
  for (const p of [ship, parts]) for (const phis of subsets(p.choices)) {
    const names = assignments(rename(p, phis));
    assert.equal(new Set(names).size, names.length);
  }
});

test("without a phi the large order pays for shipping", () => {
  assert.deepEqual(compare(ship, []).map((r) => r.got), [2520, 6520]);
  const s = play(init(), { type: "run" });
  assert.deepEqual([s.goals.miss, s.goals.ship, s.wrong.ship], [true, false, 1]);
});

test("a phi for ship makes both orders right, and one for tax picks between nothing", () => {
  const r = rename(ship, ["ship"]);
  assert.deepEqual(r.phis[2], [{ dst: "ship3", of: "ship", ways: [{ from: 0, name: "ship1" }, { from: 1, name: "ship2" }] }]);
  assert.deepEqual(r.blocks[2].ins[0], { op: "+", dst: "due1", args: ["total", "ship3"] });
  assert.equal(play(init(), { type: "phi", of: "ship" }, { type: "phi", of: "tax" }, { type: "run" }).goals.ship, false);
  assert.equal(play(init(), { type: "phi", of: "ship" }, { type: "run" }).goals.ship, true);
  assert.ok(rename(ship, ["tax"]).phis[2].every(idle));
});

test("the loop never ends without a phi for owed, and counts nothing without one for n", () => {
  assert.deepEqual(compare(parts, []).map((r) => r.got), [null, null]);
  assert.deepEqual(compare(parts, ["owed"]).map((r) => r.got), [0, 0]);
  assert.deepEqual(compare(parts, ["owed", "n"]).map((r) => r.got), [3, 2]);
});

test("exactly the needed phis give a right answer with no idle phi", () => {
  for (const p of [ship, parts]) for (const phis of subsets(p.choices)) {
    const good = compare(p, phis).every((r) => r.got === r.want) && !rename(p, phis).phis.flat().some(idle);
    assert.equal(good, phis.length === p.needs.length && p.needs.every((v) => phis.includes(v)), `${p.id} ${phis}`);
  }
});

test("the phi of the loop reads a name that is assigned below it", () => {
  const r = rename(parts, ["owed", "n"]);
  assert.deepEqual(r.phis[1].map((f) => `${f.dst} = ${f.ways.map((w) => w.name)}`), ["owed2 = owed1,owed3", "n2 = n1,n3"]);
});

test("where did it come from: a lookup", () => {
  const r = rename(ship, ["ship"]);
  assert.deepEqual([lookup(r, "tax1")!.kind, lookup(r, "tax1")!.uses], ["constant", 1]);
  assert.deepEqual([lookup(r, "ship3")!.kind, lookup(r, "ship3")!.block], ["phi", 2]);
  assert.equal(lookup(r, "due2")!.kind, "computed");
  assert.equal(lookup(r, "total"), null);
  assert.equal(lookup(rename(ship, []), "ship2")!.uses, 0);
});

test("the guided path meets every goal, and reset clears it", () => {
  const s = play(init(), { type: "run" }, { type: "phi", of: "ship" }, { type: "run" }, { type: "name", name: "ship3" },
    { type: "program", id: "parts" }, { type: "phi", of: "owed" }, { type: "phi", of: "n" }, { type: "run" });
  assert.ok(Object.values(s.goals).every(Boolean));
  assert.deepEqual(step(s, { type: "reset" }), init());
});
