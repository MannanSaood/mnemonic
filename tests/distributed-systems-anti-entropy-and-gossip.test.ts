import { test } from "node:test";
import assert from "node:assert/strict";
import { DEPTHS, FANOUT, ROWS, compare, gossip, informed, init, oneByOne, spreadDone, step, totalKB, trees, type Action, type Size, type State } from "../src/playgrounds/distributed-systems-anti-entropy-and-gossip/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const costs = (s: State) => { const t = trees(s.stale); return DEPTHS.map((d) => compare(t.a, t.b, d, s.stale.length)); };

test("gossip: 32 times the machines needs about twice the rounds", () => {
  const mean = (n: Size) => {
    let s = run(init(), { type: "size", n }), sum = 0;
    for (let i = 0; i < 20; i++) { s = run(s, { type: "finish" }); sum += s.spread.round; s = run(s, { type: "again" }); }
    return sum / 20;
  };
  const small = mean(32), mid = mean(256), big = mean(1024);
  assert.ok(small < mid && mid < big);
  assert.ok(big / small > 1.4 && big / small < 2.3, `${small} ${mid} ${big}`);
  assert.equal(oneByOne(1024), 512);
});

test("gossip: the first run a reader sees shows the same thing", () => {
  const s = run(init(), { type: "finish" }, { type: "size", n: 1024 }, { type: "finish" });
  const [a, b] = s.finished;
  assert.ok(b.rounds >= a.rounds * 1.4 && b.rounds <= a.rounds * 2.5, `${a.rounds} ${b.rounds}`);
});

test("gossip: one round tells at most FANOUT new machines per informed machine", () => {
  let s = run(init(), { type: "size", n: 256 });
  while (!spreadDone(s.spread)) {
    const before = informed(s.spread);
    s = step(s, { type: "round" });
    assert.ok(informed(s.spread) >= before && informed(s.spread) <= before * (1 + FANOUT));
  }
});

test("gossip: losing half the messages costs rounds and loses no machine", () => {
  const clean = run(init(), { type: "size", n: 1024 }, { type: "finish" });
  const lossy = run(init(), { type: "size", n: 1024 }, { type: "loss" }, { type: "finish" });
  assert.ok(spreadDone(lossy.spread));
  assert.ok(lossy.spread.round > clean.spread.round && lossy.spread.round < clean.spread.round * 2.5);
});

test("gossip: the machine that started it may crash", () => {
  assert.equal(step(init(), { type: "crash" }).spread.originDead, false, "not before it told anybody");
  const s = run(init(), { type: "size", n: 1024 }, { type: "round" }, { type: "crash" }, { type: "finish" });
  assert.ok(s.spread.originDead && spreadDone(s.spread));
});

test("gossip: nobody calls itself and a finished spread stays put", () => {
  const s = run(init(), { type: "round" });
  assert.equal(gossip(init().spread, 1, false).sent, FANOUT);
  assert.ok(informed(s.spread) >= 2);
  const end = run(s, { type: "finish" });
  assert.equal(step(end, { type: "round" }), end);
});

test("hash tree: equal replicas need one hash", () => {
  for (const c of costs(init())) assert.deepEqual([c.hashes, c.ranges, c.rows], [1, 0, 0]);
});

test("hash tree: one missed row is found with 25 hashes among 16,384 rows", () => {
  const c = costs(run(init(), { type: "miss", kind: "one" }));
  assert.deepEqual(c.map((x) => x.hashes), [9, 17, 25]);
  assert.deepEqual(c.map((x) => x.rows), [1024, 64, 4]);
  assert.ok(totalKB(c[2]) < 5);
});

test("hash tree: 40 scattered rows spoil a coarse tree, a fine one still helps", () => {
  const [coarse, , fine] = costs(run(init(), { type: "miss", kind: "scatter" }));
  assert.ok(coarse.ranges >= 14, `${coarse.ranges}`);
  assert.ok(coarse.rows > ROWS * 0.85);
  assert.ok(fine.rows <= 160 && totalKB(fine) < 200);
});

test("hash tree: 40 neighbouring rows sit in one coarse range", () => {
  const [coarse, , fine] = costs(run(init(), { type: "miss", kind: "block" }));
  assert.equal(coarse.ranges, 1);
  assert.equal(fine.rows, 40);
});

test("hash tree: a differing row always shows, repair clears it, reset restores", () => {
  let s = init();
  for (let r = 0; r < 16; r++) s = step(s, { type: "toggle", range: r });
  assert.equal(costs(s)[0].ranges, 16);
  s = step(s, { type: "toggle", range: 3 });
  assert.equal(costs(s)[0].ranges, 15);
  const done = step(s, { type: "repair" });
  assert.equal(done.repair!.stale, 15);
  assert.equal(done.repair!.rows, 60);
  assert.equal(done.stale.length, 0);
  assert.deepEqual(step(done, { type: "reset" }), init());
});
