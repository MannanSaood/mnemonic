import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CAP, CASES, atLeast, byMemory, claim, firstFit, init, nodesOf, step, summary, total, trial,
  type Action, type State,
} from "../src/playgrounds/algorithms-approximation-and-heuristics/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const id = (s: State, name: string) => CASES[s.which].list.findIndex((x) => x.name === name);

/** The true minimum, by trying every placement. Only the tests use it. */
function best(gbs: number[]): number {
  let low = gbs.length;
  const go = (i: number, used: number[]): void => {
    if (used.length >= low) return;
    if (i === gbs.length) { low = used.length; return; }
    used.forEach((u, n) => { if (u + gbs[i] <= CAP) go(i + 1, used.with(n, u + gbs[i])); });
    go(i + 1, [...used, gbs[i]]);
  };
  go(0, []);
  return low;
}

test("approximation: cluster A needs 6 nodes in the given order and meets the bound largest first", () => {
  const s = run(init(), { type: "predict", value: "total" }, { type: "place", method: "arrival" });
  assert.deepEqual([claim(s)!.nodes, claim(s)!.low], [6, 4]);
  assert.match(claim(s)!.text, /At most 2 too many/);
  const t = run(s, { type: "place", method: "largest" });
  assert.deepEqual([claim(t)!.nodes, claim(t)!.low], [4, 4]);
  assert.match(claim(t)!.text, /no placement uses fewer/);
  assert.match(summary(t), /used 4 nodes for Cluster A\. 4 nodes are needed in any case/);
});

test("approximation: in cluster B a few moves by hand beat largest first and meet the bound", () => {
  let s = run(init(), { type: "load", which: "stuck" }, { type: "place", method: "largest" });
  assert.deepEqual([claim(s)!.nodes, claim(s)!.low], [4, 3]);
  // api 9 + cart 7, auth 9 + mail 3 + search... : reach 9+7 | 9+4+3 | 5+5+3+3
  const goal = [["api", "cart"], ["auth", "web", "mail"], ["feed", "tax", "pay", "search"]];
  const where = goal.flatMap((names, n) => names.map((x) => [id(s, x), n] as const)).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  for (const names of goal) assert.ok(total(names.map((n) => CASES.stuck.list[id(s, n)])) <= CAP);
  assert.equal(nodesOf(CASES.stuck.list, where).length, 3);
  // The same by single moves, with a spare node while things are moved about.
  const moves = path(s.where!, 3);
  assert.ok(moves, "three nodes can be reached by single moves");
  for (const [who, to] of moves!) s = run(s, { type: "hold", id: who }, { type: "move", node: to });
  assert.deepEqual([claim(s)!.nodes, claim(s)!.low], [3, 3]);
  assert.match(summary(s), new RegExp(`${moves!.length} moves by hand brought it to 3 nodes`));
  assert.ok(moves!.length <= 6, `${moves!.length} moves`);
});

/** Shortest list of single moves to `goal` nodes, found by breadth-first search over the model itself. */
function path(from: number[], goal: number): [number, number][] | null {
  const start = run(init(), { type: "load", which: "stuck" }, { type: "place", method: "largest" });
  assert.deepEqual(start.where, from);
  let front: { s: State; p: [number, number][] }[] = [{ s: start, p: [] }];
  const seen = new Set([key(start)]);
  while (front.length) {
    const next: typeof front = [];
    for (const { s, p } of front) for (let who = 0; who < 9; who++) for (let n = 0; n <= 4; n++) {
      const t = run(s, { type: "hold", id: who }, { type: "move", node: n });
      if (t.moves === s.moves || seen.has(key(t))) continue;
      seen.add(key(t));
      const q: [number, number][] = [...p, [who, n]];
      if (claim(t)!.nodes === goal) return q;
      next.push({ s: t, p: q });
    }
    front = next;
  }
  return null;
}
const key = (s: State) => nodesOf(CASES.stuck.list, s.where!).map((n) => n.map((x) => x.gb).sort().join("")).sort().join("|");

test("approximation: in cluster C the sharper bound proves that 4 nodes are the best", () => {
  const s = run(init(), { type: "load", which: "gap" }, { type: "place", method: "largest" });
  assert.deepEqual([claim(s)!.nodes, claim(s)!.low], [4, 3]);
  const t = run(s, { type: "sharp" });
  assert.equal(claim(t)!.low, 4);
  assert.match(claim(t)!.text, /You can stop/);
});

test("approximation: a full node refuses a service, and an emptied node goes away", () => {
  const s = run(init(), { type: "place", method: "largest" });
  const full = run(s, { type: "hold", id: 0 }, { type: "move", node: 0 });
  assert.match(full.note, /node 1 has \d+ free|stays where/);
  assert.equal(full.moves, 0);
  const opened = run(s, { type: "hold", id: 1 }, { type: "move", node: 4 });
  assert.equal(claim(opened)!.nodes, 5);
  const back = run(opened, { type: "hold", id: 1 }, { type: "move", node: s.where![1] });
  assert.equal(claim(back)!.nodes, 4);
  assert.match(back.note, /empty and can go/);
});

test("approximation: neither bound is ever above the true minimum, and largest first keeps its guarantee", () => {
  let seed = 9;
  const rnd = (n: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
  for (let r = 0; r < 300; r++) {
    const gbs = Array.from({ length: 8 }, () => 1 + rnd(12)), list = gbs.map((gb, i) => ({ id: i, name: "", gb }));
    const opt = best(gbs), got = Math.max(...firstFit(list, "largest")) + 1;
    assert.ok(byMemory(list) <= opt && atLeast(list, true) <= opt && opt <= got);
    assert.ok(got <= (11 * opt + 6) / 9);
  }
});

test("approximation: over random clusters largest first is closer to the bound", () => {
  const { result } = trial(5);
  assert.ok(result.hit.largest > 2 * result.hit.arrival, JSON.stringify(result));
  assert.ok(result.worst.largest <= result.worst.arrival, JSON.stringify(result));
  assert.match(summary(run(init(), { type: "random" })), /On 1,000 random clusters, largest first met the bound \d+ times/);
});

test("approximation: reset starts over", () => {
  assert.deepEqual(run(init(), { type: "random" }, { type: "load", which: "gap" }, { type: "reset" }), init());
});
