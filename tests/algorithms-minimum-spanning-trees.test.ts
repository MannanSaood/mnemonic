import { test } from "node:test";
import assert from "node:assert/strict";
import { AT, BEST, LINKS, SITES, crossing, detour, done, init, island, kruskal, linkOf, prim, route, step, summary, total, type Action, type Site, type State } from "../src/playgrounds/algorithms-minimum-spanning-trees/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const site = (s: Site): Action => ({ type: "site", site: s });
const link = (id: string): Action => ({ type: "link", id });
const ids = (s: State) => s.bought.map((b) => b.id);

test("spanning tree: both methods buy the same seven links in a different order", () => {
  assert.deepEqual(kruskal(), ["FH", "AD", "CF", "EF", "AB", "DE", "DG"]);
  assert.deepEqual(prim("A"), ["AD", "AB", "DE", "EF", "FH", "CF", "DG"]);
  assert.equal(BEST, 44);
  for (const s of SITES) assert.deepEqual([...prim(s)].sort(), [...kruskal()].sort());
});

test("spanning tree: 44 km is the least over every set of seven links", () => {
  let least = Infinity;
  for (let bits = 0; bits < 1 << LINKS.length; bits++) {
    const set = LINKS.filter((_, i) => bits & (1 << i)).map((x) => x.id);
    if (set.length === 7 && total(set) < least && island("A", set).length === 8) least = total(set);
  }
  assert.equal(least, BEST);
});

test("spanning tree: the cheapest link across any splits, in any order, ends at 44 km", () => {
  for (let seed = 1; seed < 400; seed++) {
    let s = init(), x = seed;
    while (!done(s)) {
      s = { ...s, side: [] };
      for (const v of SITES) { x = (x * 48271) % 2147483647; if (x % 2 && !s.side.includes(v)) s = step(s, site(v)); }
      s = step(s, { type: "cheapest" });
    }
    assert.equal(total(ids(s)), BEST);
    assert.match(summary(s), /^You bought across 7 splits of your own .* 44 km\. That is the least possible/);
  }
});

test("spanning tree: marking A and buying the cheapest seven times is growing from A", () => {
  const s = run(init(), site("A"), ...Array.from({ length: 7 }, (): Action => ({ type: "cheapest" })));
  assert.deepEqual(ids(s), prim("A"));
});

test("spanning tree: connected sites change sides together", () => {
  const s = run(init(), site("A"), { type: "cheapest" }, site("D"));
  assert.deepEqual(s.side, []);
  assert.deepEqual(step(s, site("A")).side, ["A", "D"]);
});

test("spanning tree: a more expensive link across the split costs you at the end", () => {
  const s = run(init(), site("C"), link("BC"), { type: "rest", how: "sort" });
  assert.equal(total(ids(s)), 45);
  assert.match(summary(s), /45 km\. The least possible is 44\. The difference began when you bought BC for 9 km with CF on offer for 5/);
});

test("spanning tree: the blame goes to the purchase that cost something", () => {
  // DE is not the cheapest link across this split, and still belongs to the best network.
  const fine = run(init(), site("D"), link("DE"), { type: "rest", how: "sort" });
  assert.equal(fine.bought[0].cheapest, "AD");
  assert.match(summary(fine), /least possible\. Sorting/);
});

test("spanning tree: loops and links inside one side are refused with a reason", () => {
  let s = run(init(), link("AB"));
  assert.equal(s.bought.length, 0);
  assert.match(s.note, /same side/);
  s = run(init(), site("A"), { type: "cheapest" }, { type: "cheapest" }, { type: "cheapest" }, link("BE"));
  assert.match(s.note, /would add 10 km and close a loop/);
  assert.equal(s.bought.length, 3);
});

test("spanning tree: the finished network has a long detour and no spare link", () => {
  const s = run(init(), { type: "rest", how: "grow" });
  assert.deepEqual(detour(ids(s)), { a: "B", b: "C", here: 30, direct: 9 });
  assert.equal(route("G", "H", ids(s)), 28);
  assert.match(summary(s), /^You connected 8 sites with 7 links and 44 km.*from B to C it takes 30 km.*takes 9\./);
  for (const id of ids(s)) assert.match(step(s, link(id)).note, new RegExp(`Without ${id},.*cannot reach each other`));
});

test("spanning tree: every purchase marked cheapest is so, and no bought link crosses a split", () => {
  let s = run(init(), site("E"), site("G"), { type: "cheapest" });
  for (const v of SITES) { s = step(s, site(v)); for (const x of crossing(s.side)) assert.ok(!ids(s).includes(x.id)); }
  assert.deepEqual(step(s, { type: "reset" }), init());
});

test("spanning tree map: numbers and sites keep clear of each other and of foreign links", () => {
  const H = 340;
  for (const W of [280, 330, 480, 700]) {
    const p = (s: Site) => ({ x: (AT[s].x * W) / 100, y: (AT[s].y * H) / 100 });
    const boxes = [
      ...SITES.map((s) => ({ name: s as string, ...p(s), w: 34, h: 30, own: LINKS.filter((l) => l.a === s || l.b === s).map((l) => l.id) })),
      ...LINKS.map((l) => ({ name: l.id, x: (p(l.a).x + p(l.b).x) / 2, y: (p(l.a).y + p(l.b).y) / 2, w: 28, h: 24, own: [l.id] })),
    ];
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) > (a.w + b.w) / 2 + 2 || Math.abs(a.y - b.y) > (a.h + b.h) / 2 + 2, `${a.name} touches ${b.name} at ${W}`)));
    for (const l of LINKS) for (let t = 0; t <= 1; t += 0.01) {
      const a = p(l.a), b = p(l.b), x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      for (const o of boxes) if (!o.own.includes(l.id)) assert.ok(Math.abs(x - o.x) > o.w / 2 + 2 || Math.abs(y - o.y) > o.h / 2 + 2, `${l.id} runs behind ${o.name} at ${W}`);
    }
  }
  assert.equal(linkOf("AB").km, 7);
});
