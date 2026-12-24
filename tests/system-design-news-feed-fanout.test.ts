import { test } from "node:test";
import assert from "node:assert/strict";
import {
  followCount, init, lookups, pending, step,
  type Account, type Action, type Reader, type State,
} from "../src/playgrounds/system-design-news-feed-fanout/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const post = (by: Account): Action => ({ type: "post", by });
const open = (who: Reader): Action => ({ type: "open", who });
const limit = (l: number): Action => ({ type: "limit", limit: l });

test("feed: an ordinary post is cheap in every design", () => {
  const s = run(init(), post("ravi"));
  assert.equal(s.lanes.write.writes, 200);
  assert.equal(s.lanes.read.writes, 0);
  assert.ok(s.lanes.write.worstWait < 0.01);
  assert.equal(s.revealed, false);
});

test("feed: a large post makes a small one wait about 39 s under fan-out on write (the predict answer)", () => {
  const s = run(init(), post("official"), post("ravi"));
  assert.equal(s.lanes.write.writes, 2_000_200);
  assert.ok(s.revealed);
  assert.match(s.lanes.write.last!.text, /^Ravi's post reaches its last follower after 39 s, 39 s of it queueing/);
  assert.ok(s.lanes.mixed.worstWait < 0.01, "mixed never queued the large post");
  assert.equal(s.lanes.mixed.writes, 200);
});

test("feed: a reader who follows 2,000 accounts is slow under fan-out on read only", () => {
  assert.equal(followCount("omar"), 2_000);
  assert.equal(followCount("dana"), 50);
  const s = run(init(), open("omar"));
  assert.equal(s.lanes.read.lookups, 2_000);
  assert.equal(Math.round(s.lanes.read.worstOpen), 200);
  assert.equal(s.lanes.write.lookups, 1);
  assert.equal(s.lanes.mixed.lookups, 4, "the prepared list plus three large accounts");
});

test("feed: the ends of the limit are the two pure designs", () => {
  for (const r of ["dana", "omar"] as const) {
    assert.equal(lookups("mixed", r, 100), 1 + lookups("read", r, 100));
    assert.equal(lookups("mixed", r, 10_000_000), lookups("write", r, 10_000_000));
  }
  assert.equal(lookups("mixed", "omar", 1_000), 301);
});

test("feed: changing the limit replays the same traffic", () => {
  const traffic = [post("official"), post("ravi"), open("omar"), post("studio")];
  const later = run(run(init(), ...traffic), limit(10_000_000));
  const first = run(run(init(), limit(10_000_000)), ...traffic);
  assert.deepEqual(later.lanes.mixed, first.lanes.mixed);
  assert.equal(later.lanes.mixed.worstWait, later.lanes.write.worstWait);
  assert.deepEqual(run(later, limit(10_000)).lanes, run(init(), ...traffic).lanes);
});

test("feed: waiting drains the queue", () => {
  const s = run(init(), post("official"));
  assert.equal(pending(s, "write"), 39);
  const t = run(s, ...Array(4).fill({ type: "wait", seconds: 10 }));
  assert.equal(pending(t, "write"), 0);
  assert.ok(run(t, post("ravi")).lanes.write.last!.text.includes("under 0.1 s"));
});

test("feed: predictions lock once revealed, reset restores the start", () => {
  const s = run(init(), { type: "predict", value: "now" }, post("official"), post("ravi"), { type: "predict", value: "s39" });
  assert.equal(s.prediction, "now");
  assert.deepEqual(run(s, { type: "reset" }), init());
});
