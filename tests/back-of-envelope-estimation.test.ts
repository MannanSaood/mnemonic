import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULTS, SECONDS_PER_DAY, bits, bytes, challengeDone, count, dominant, estimate, init, magnitude, perSec, rightGuesses,
  shortfall, step, summary,
  type Action, type State,
} from "../src/playgrounds/back-of-envelope-estimation/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const near = (a: number, b: number, eps: number, msg = "") => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} vs ${b}`);

test("back-of-envelope: a day is 86,400 seconds, about 10^5", () => {
  assert.equal(SECONDS_PER_DAY, 24 * 60 * 60);
  assert.equal(magnitude(SECONDS_PER_DAY), 4);
  assert.ok(Math.abs(Math.log10(1e5 / SECONDS_PER_DAY)) < 0.07, "within 16% of 10^5");
});

test("back-of-envelope: the default feed, rung by rung", () => {
  const e = estimate(DEFAULTS);
  near(e.readAvg, 1e8 / 86_400, 1e-9);           // 10M users x 10 loads
  near(e.writeAvg, 1e6 / 86_400, 1e-9);          // 10M users x 0.1 uploads
  near(e.peakQps, 3506.9, 0.1);
  assert.equal(e.servers, 4);
  assert.equal(e.bytesPerDay, 2e12);             // 2 TB of new photos a day
  near(e.storage, 2e12 * 365 * 5 * 3, 1);        // about 11 PB
  assert.equal(e.drives, 548);
  near(e.egressPeak, 2.7778e11, 1e8);            // about 280 Gbit/s
  assert.equal(e.links, 28);
  near(e.napkinAvg / e.avgQps, 0.864, 1e-9);     // the mental-math version is 13.6% low
});

test("back-of-envelope: guessing the default feed's powers of ten", () => {
  const s = run(init(),
    { type: "guess", metric: "qps", exp: 3 },
    { type: "guess", metric: "storage", exp: 16 },
    { type: "guess", metric: "egress", exp: 10 });
  assert.equal(s.guesses.qps!.actual, 3);        // thousands
  assert.equal(s.guesses.storage!.actual, 16);   // tens of PB
  assert.equal(s.guesses.egress!.actual, 11);    // hundreds of Gbit/s
  assert.equal(rightGuesses(s), 2);
  assert.ok(challengeDone(s, "guess"));
  // a guess is final until Reset
  assert.equal(step(s, { type: "guess", metric: "egress", exp: 11 }), s);
});

test("back-of-envelope: users move every number by orders of magnitude", () => {
  const s = run(init(), { type: "set", key: "users", value: 1e5 }, { type: "set", key: "users", value: 1e8 });
  near(s.moved.users!, 3, 1e-9);
  const e = estimate(s.a);
  assert.equal(magnitude(e.peakQps), 4);
  assert.equal(e.servers, 36);
  assert.equal(dominant(s)!.key, "users");
});

test("back-of-envelope: a bigger photo moves storage and egress, not requests", () => {
  const before = estimate(DEFAULTS);
  const s = run(init(), { type: "set", key: "size", value: 1e7 });
  const after = estimate(s.a);
  assert.equal(after.peakQps, before.peakQps);
  near(after.storage / before.storage, 5, 1e-9);
  near(after.egressPeak / before.egressPeak, 5, 1e-9);
  assert.ok(after.egressPeak > 1e12, "over a terabit at peak");
  assert.equal(after.links, 139);
});

test("back-of-envelope: retention moves storage only; peak moves rates, not storage", () => {
  const before = estimate(DEFAULTS);
  const longer = estimate(run(init(), { type: "set", key: "years", value: 10 }).a);
  near(longer.storage / before.storage, 2, 1e-9);
  assert.equal(longer.peakQps, before.peakQps);
  const spiky = estimate(run(init(), { type: "set", key: "peak", value: 5 }).a);
  assert.equal(spiky.storage, before.storage);
  near(spiky.peakQps / before.peakQps, 5 / 3, 1e-9);
});

test("back-of-envelope: dominant assumption and the reader's takeaway", () => {
  const s = run(init(), { type: "set", key: "peak", value: 5 }, { type: "set", key: "views", value: 100 });
  assert.equal(dominant(s)!.key, "views");
  near(s.moved.views!, 1, 0.001);
  near(s.moved.peak!, Math.log10(5 / 3), 1e-9);
  const t = summary(s).takeaway;
  assert.match(t, /feed loads per user per day moved the answer the most: 1 order of magnitude/);
  assert.match(t, /Peak factor moved it by 1\.7×/);
  assert.match(summary(init()).takeaway, /Change one assumption/);
});

test("back-of-envelope: planning from the average at 100M users leaves two thirds of the peak without a server", () => {
  const s = run(init(), { type: "set", key: "users", value: 1e8 }, { type: "forgetPeak" });
  const sf = shortfall(s);
  assert.equal(sf.servers!.have, 12);
  assert.equal(sf.servers!.need, 36);
  near(sf.servers!.refused, 0.658, 0.001);
  assert.equal(sf.links!.have, 93);
  assert.equal(sf.links!.need, 278);
  assert.match(summary(s).takeaway, /12 app servers for a peak that needs 36: about 66%/);
  assert.ok(challengeDone(s, "peak"));
});

test("back-of-envelope: at 100k users the missing peak factor hides inside the rounding", () => {
  const s = run(init(), { type: "set", key: "users", value: 1e5 }, { type: "forgetPeak" });
  const sf = shortfall(s);
  assert.equal(sf.servers!.have, 1);
  assert.equal(sf.servers!.need, 1);
  assert.equal(sf.servers!.refused, 0);
  assert.match(summary(s).takeaway, /happened not to change/);
});

test("back-of-envelope: forgetting three replicas fills the drives in a third of the retention", () => {
  const s = run(init(), { type: "forgetReplicas" });
  const sf = shortfall(s);
  assert.equal(sf.drives!.have, 183);
  assert.equal(sf.drives!.need, 548);
  near(sf.drives!.fullAfterYears, 5 / 3, 1e-9);
  assert.match(summary(s).takeaway, /fill after 1\.7 years of the 5/);
  assert.ok(challengeDone(s, "replicas"));
});

test("back-of-envelope: smaller photos bring peak egress under 100 Gbit/s at 10M users", () => {
  assert.ok(!challengeDone(init(), "egress"));
  const s = run(init(), { type: "set", key: "size", value: 2e5 });
  near(estimate(s.a).egressPeak, 2.7778e10, 1e7);
  assert.ok(challengeDone(s, "egress"));
});

test("back-of-envelope: unknown values are ignored and reset restores the start", () => {
  const s = init();
  assert.equal(step(s, { type: "set", key: "users", value: 42 }), s);
  assert.equal(step(s, { type: "set", key: "users", value: 1e7 }), s);
  const busy = run(s, { type: "set", key: "years", value: 1 }, { type: "forgetPeak" }, { type: "guess", metric: "qps", exp: 2 });
  assert.deepEqual(step(busy, { type: "reset" }), init());
});

test("back-of-envelope: formatting", () => {
  assert.equal(count(1e7), "10M");
  assert.equal(count(1e5), "100k");
  assert.equal(bytes(2e12), "2 TB");
  assert.equal(bytes(1.095e16), "11 PB");
  assert.equal(bits(2.7778e11), "280 Gbit/s");
  assert.equal(perSec(3506.9), "3,500/s");
  assert.equal(perSec(1157.4), "1,200/s");
  assert.match(summary(init()).numbers, /≈ 3,500\/s, so 4 app servers/);
  assert.match(summary(init()).numbers, /≈ 11 PB, so 548 drives/);
});
