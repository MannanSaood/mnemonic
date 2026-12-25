import { test } from "node:test";
import assert from "node:assert/strict";
import { MONTHS, NEVER, init, isDone, share, step, toilNow, total, type Work } from "../src/playgrounds/reliability-sre-mindset-and-toil/model.ts";

function play(wait: number, order: Work[]) {
  let s = init();
  if (wait) s = step(s, { type: "next", months: wait });
  for (const work of order) {
    s = step(s, { type: "work", work });
    while (s.work === work && s.month < MONTHS) s = step(s, { type: "next", months: 3 });
  }
  while (s.month < MONTHS) s = step(s, { type: "next", months: MONTHS });
  return s;
}

test("toil: without projects the chores outgrow the team", () => {
  const h = NEVER.history.map((m) => share(m.total));
  assert.deepEqual([h[0], h[10], h[11]], [47, 101, 109]);
  assert.equal(Math.round(NEVER.features), 2054);
});

test("toil: removing it first gives more feature hours", () => {
  const s = play(0, ["certs", "restarts", "access", "releases"]);
  assert.equal(Math.round(s.features), 5646);
  assert.equal(share(s.history[4].total), 4);
  assert.ok(share(total(toilNow(s))) < 10);
});

test("toil: after eight months it is too late", () => {
  const s = play(8, ["certs"]);
  assert.ok(!isDone(s, "certs"));
  assert.ok(s.features < NEVER.features);
});

test("toil: the run pauses when a project is finished, and the year ends at 12", () => {
  let s = step(step(init(), { type: "work", work: "certs" }), { type: "next", months: 3 });
  assert.equal(s.month, 1);
  assert.equal(s.work, "features");
  assert.equal(step(s, { type: "work", work: "certs" }).work, "features");
  s = step(s, { type: "next", months: 50 });
  assert.equal(step(s, { type: "next", months: 1 }).month, MONTHS);
  assert.equal(step(s, { type: "again" }).history.length, 0);
});
