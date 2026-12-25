import { test } from "node:test";
import assert from "node:assert/strict";
import { ARRIVAL, ARRIVAL_READS, FEWEST, SORTED, WANTED, init, pageOf, price, read, step, summary, time, type State } from "../src/playgrounds/algorithms-cost-models-and-memory-hierarchy/model.ts";

test("arrival order jumps between pages, sorted order reads each page once", () => {
  assert.equal(new Set(WANTED).size, 16);
  assert.equal(FEWEST, 5);
  assert.equal(read(SORTED).reads, FEWEST);
  assert.equal(ARRIVAL_READS, 16);
  assert.ok(new Set(WANTED.map(pageOf)).size === read(SORTED).missed.filter(Boolean).length);
});
test("no order needs fewer reads than there are pages", () => {
  for (let k = 0; k < 200; k++) assert.ok(read([...ARRIVAL].sort((a, b) => ((a * 7919 + k * 31) % 17) - ((b * 7919 + k * 31) % 17))).reads >= FEWEST);
});
test("scenario: by hand, then priced on an SSD, over a network and in memory", () => {
  let s: State = init();
  for (const i of SORTED) s = step(s, { type: "serve", i });
  assert.match(summary(s), /with 5 page reads/);
  s = step(s, { type: "store", store: "ssd" });
  assert.equal(time(price("arrival", "ssd").ns), "100 s");
  assert.equal(time(price("sorted", "ssd").ns), "10.2 s");
  assert.match(summary(s), /19,931,569 comparisons and saves 900,000 reads.*10\.2 s against 100 s/);
  assert.equal(time(price("arrival", "network").ns), "16.7 min");
  s = step(s, { type: "store", store: "memory" });
  assert.ok(price("sorted", "memory").ns > price("arrival", "memory").ns);
  assert.match(summary(s), /other winner/);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
