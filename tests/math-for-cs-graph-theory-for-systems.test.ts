import { test } from "node:test";
import assert from "node:assert/strict";
import { H, POS, SITES, START, W, after, cutPairs, degree, groups, init, key, spots, step, weakSpots, type Action, type Link, type Site, type State } from "../src/playgrounds/math-for-cs-graph-theory-for-systems/model.ts";

const go = (s: State, ...a: Action[]) => a.reduce(step, s);
const tap = (id: string): Action => ({ type: "tap", id });
const LAY: Action = { type: "mode", value: "lay" };
const CHECK: Action = { type: "check" };

test("graph theory: two links or more per site, and three single failures split the network", () => {
  assert.ok(SITES.every((s) => degree(START, s) >= 2));
  assert.equal(SITES.length + START.length, 19);
  assert.deepEqual(weakSpots(START), ["LON", "NYC", "LON-NYC"]);
  assert.deepEqual(go(init(), CHECK).checked, ["LON", "NYC", "LON-NYC"]);
});

test("graph theory: the degrees add up to twice the number of links", () => {
  assert.equal(SITES.reduce((n, s) => n + degree(START, s), 0), 2 * START.length);
});

test("graph theory: taking things down", () => {
  assert.equal(after(START, "FRA").length, 1);
  assert.equal(cutPairs(after(START, "LON-NYC")), 16);
  assert.equal(cutPairs(after(START, "LON")), 12);
  const s = go(init(), tap("LON"));
  assert.equal(s.down, "LON");
  assert.equal(go(s, tap("LON")).down, null);
  assert.deepEqual(go(s, tap("LON-NYC")).tried, ["LON", "LON-NYC"]);
});

test("graph theory: three links per site and still split by the same three", () => {
  const s = go(init(), LAY, tap("LON"), tap("FRA"), tap("NYC"), tap("DAL"), CHECK);
  assert.ok(SITES.every((x) => degree(s.links, x) >= 3));
  assert.deepEqual(s.checked, ["LON", "NYC", "LON-NYC"]);
});

test("graph theory: a second cable from London saves the link and not the site", () => {
  assert.deepEqual(go(init(), LAY, tap("LON"), tap("ATL"), CHECK).checked, ["LON"]);
});

test("graph theory: one cable that avoids both ends removes every weak spot", () => {
  const good: string[] = [];
  for (let i = 0; i < SITES.length; i++) for (let j = i + 1; j < SITES.length; j++) {
    const l: Link = [SITES[i], SITES[j]];
    if (!START.some((x) => key(x) === key(l)) && weakSpots([...START, l]).length === 0) good.push(key(l));
  }
  assert.equal(good.length, 9);
  assert.ok(good.includes("PAR-ATL") && good.every((k) => !k.includes("LON") && !k.includes("NYC")));
});

test("graph theory: laying cables, the budget and taking one back", () => {
  let s = go(init(), LAY, tap("LON"), tap("NYC"));
  assert.equal(s.links.length, 11);
  assert.match(s.note!, /already/);
  s = go(s, tap("PAR"), tap("PAR"));
  assert.equal(s.from, null);
  s = go(s, tap("PAR"), tap("ATL"), tap("FRA"), tap("DAL"), tap("AMS"), tap("CHI"), tap("LON"), tap("FRA"), tap("AMS"));
  assert.equal(s.links.length, 15);
  assert.match(s.note!, /budget/);
  assert.equal(go(s, { type: "undo" }).links.length, 14);
  assert.equal(go(init(), { type: "undo" }).links.length, 11);
  assert.deepEqual(go(s, { type: "reset" }), init());
});

test("graph theory: a graph in pieces is judged by what a failure adds", () => {
  assert.equal(groups(SITES, []).length, 8);
  assert.deepEqual(weakSpots([]), []);
  assert.deepEqual(weakSpots([["LON", "AMS"], ["AMS", "FRA"]]), ["AMS", "LON-AMS", "AMS-FRA"]);
});

test("graph theory: on a 300 px map no line runs behind a site and no two buttons touch", () => {
  const k = 300 / W, half = { w: 20, h: 14 };
  for (const a of SITES) {
    assert.ok(POS[a].x * k >= half.w && POS[a].x * k <= 300 - half.w && POS[a].y * k >= half.h && POS[a].y * k <= H * k - half.h, a);
    for (const b of SITES) for (const c of SITES) {
      if (a === b || c === a || c === b) continue;
      for (let t = 0; t <= 1; t += 0.01) {
        const x = POS[a].x + (POS[b].x - POS[a].x) * t, y = POS[a].y + (POS[b].y - POS[a].y) * t;
        assert.ok(Math.abs(x - POS[c].x) * k > half.w + 2 || Math.abs(y - POS[c].y) * k > half.h + 2, `${a}-${b} behind ${c}`);
      }
    }
  }
  const boxes = (links: Link[]) => {
    const at = spots(links);
    at.forEach((p, i) => {
      at.slice(i + 1).forEach((q, j) => assert.ok(Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) * k >= 22, `${key(links[i])} and ${key(links[i + 1 + j])}`));
      for (const s of SITES) assert.ok(Math.abs(p.x - POS[s].x) * k >= half.w + 11 || Math.abs(p.y - POS[s].y) * k >= half.h + 11, `${key(links[i])} and ${s}`);
    });
  };
  const all: Link[] = [];
  SITES.forEach((a, i) => SITES.slice(i + 1).forEach((b: Site) => { if (!START.some((l) => key(l) === key([a, b]))) all.push([a, b]); }));
  boxes(START);
  for (let i = 0; i < all.length; i++) { boxes([...START, all[i]]); for (let j = i + 1; j < all.length; j++) boxes([...START, all[i], all[j]]); }
});
