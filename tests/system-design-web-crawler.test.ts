import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HOSTS, PAGES, crawl, init, linksOf, step,
  type Action, type Compare, type Frontier, type State,
} from "../src/playgrounds/system-design-web-crawler/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const go = (frontier: Frontier, workers: number, compare: Compare) => crawl({ frontier, workers, compare });

test("crawler: every page can be reached by following links", () => {
  for (const h of HOSTS) {
    const seen = new Set([0]), todo = [0];
    for (let p = todo.pop(); p !== undefined; p = todo.pop()) for (const l of linksOf({ host: h.id, page: p, form: "plain" })) if (!seen.has(l.page)) { seen.add(l.page); todo.push(l.page); }
    assert.equal(seen.size, h.pages);
  }
});

test("crawler: one line with 16 workers is fast, rude and incomplete", () => {
  const r = go("line", 16, "written");
  assert.equal(r.peak, 16);
  assert.equal(r.blocked.length, 3);
  assert.ok(r.found < PAGES);
  assert.ok(r.seconds < 10);
});

test("crawler: with a line per shop, 16 workers are no faster than 4 (the predict answer)", () => {
  const four = go("hosts", 4, "written"), sixteen = go("hosts", 16, "written");
  assert.equal(four.seconds, 75);
  assert.equal(sixteen.seconds, 75);
  assert.equal(sixteen.peak, 1);
  assert.equal(sixteen.found, PAGES);
  assert.equal(sixteen.largest, 75, "the largest shop sets the time");
});

test("crawler: one worker is slower, because it visits one shop at a time", () => {
  assert.equal(go("hosts", 1, "written").seconds, 117);
});

test("crawler: cleaning addresses saves the repeats it can recognise", () => {
  const written = go("hosts", 4, "written"), cleaned = go("hosts", 4, "cleaned");
  assert.equal(written.repeats, 53);
  assert.equal(cleaned.repeats, 5, "pages under a second path are left");
  assert.equal(cleaned.seconds, 43);
  assert.equal(cleaned.found, PAGES);
  for (const r of [written, cleaned]) assert.equal(r.fetched, r.found + r.repeats);
});

test("crawler: the reveal needs both worker counts with a line per shop", () => {
  let s = run(init(), { type: "predict", value: "s19" }, { type: "run" }, { type: "set", config: { frontier: "hosts" } }, { type: "run" });
  assert.equal(s.revealed, false);
  s = run(s, { type: "set", config: { workers: 4 } }, { type: "run" }, { type: "predict", value: "s75" });
  assert.equal(s.revealed, true);
  assert.equal(s.prediction, "s19", "locked");
  assert.equal(s.runs.length, 3);
  assert.equal(run(s, { type: "run" }).runs.length, 3, "a repeated setting replaces its row");
  assert.deepEqual(run(s, { type: "reset" }), init());
});
