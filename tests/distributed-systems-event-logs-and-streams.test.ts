import { test } from "node:test";
import assert from "node:assert/strict";
import { STORY, init, lane, lost, partOf, step, waiting, type Action, type State } from "../src/playgrounds/distributed-systems-event-logs-and-streams/model.ts";

const run = (s: State, ...as: Action[]) => as.reduce(step, s);
const h = (part: 0 | 1): Action => ({ type: "handle", part }), crash = (part: 0 | 1): Action => ({ type: "crash", part });
const all = (s: State) => { while (waiting(s)) s = step(s, h(lane(s, 0).length > s.mailer[0] ? 0 : 1)); return s; };

test("event log: a new reader gets everything the mailer already handled (the predict answer)", () => {
  const s = run(init(), h(0), h(0), h(1), h(1), { type: "report" });
  assert.equal(s.past, 4);
  assert.deepEqual(s.report, [lane(s, 0).length, lane(s, 1).length]);
  assert.deepEqual(s.mailer, [2, 2], "the mailer did not move");
  assert.equal(lane(s, 0).length + lane(s, 1).length, 6, "handling removes nothing");
  assert.ok(s.done.includes("past"));
  assert.equal(step(s, { type: "report" }), s, "nothing new to read");
  assert.deepEqual(run(s, { type: "rewind" }).report, [0, 0]);
  const early = run(init(), { type: "report" }, h(0), h(0), h(0), { type: "rewind" }, { type: "report" });
  assert.equal(early.past, 3, "a report that came too early can go back");
});

test("event log: commit after the work repeats, commit before the work loses", () => {
  const twice = run(init(), crash(0), h(0));
  assert.deepEqual(twice.mails.map((m) => m.repeat), [false, true]);
  assert.equal(lost(twice).length, 0);
  assert.ok(twice.done.includes("twice"));
  const never = all(run(init(), { type: "commitFirst", on: true }, crash(0)));
  assert.deepEqual(lost(never), [0]);
  assert.ok(!never.mails.some((m) => m.repeat));
  assert.ok(never.done.includes("never") && !never.done.includes("safe"));
});

test("event log: without a key, events of one order can be handled the wrong way round", () => {
  const s = run(init(), { type: "keyed", on: false }, h(1));
  assert.equal(STORY[s.mails[0].event].stage, "paid");
  assert.ok(s.mails[0].early && s.done.includes("order"));
});

test("event log: with the order as key, no reading order is ever early, and crashes never lose", () => {
  let seed = 5;
  const rnd = (k: number) => { seed = (seed * 48271) % 2147483647; return seed % k; };
  for (let game = 0; game < 300; game++) {
    let s = init();
    for (let i = 0; i < 25; i++) s = step(s, ([h(0), h(1), crash(0), crash(1), { type: "publish" }, { type: "report" }] as Action[])[rnd(6)]);
    s = all(s);
    assert.ok(!s.mails.some((m) => m.early));
    assert.equal(lost(s).length, 0);
    if (s.crashes) assert.ok(s.done.includes("safe"));
  }
});

test("event log: one order stays in one partition only with a key", () => {
  const parts = (keyed: boolean) => new Set(STORY.flatMap((e, i) => (e.order === "A" ? [partOf(keyed, i)] : []))).size;
  assert.equal(parts(true), 1);
  assert.equal(parts(false), 2);
});

test("event log: changing the key starts a new topic and keeps the goals; reset clears all", () => {
  const s = run(init(), crash(0), h(0), { type: "keyed", on: false });
  assert.deepEqual(s.mailer, [0, 0]);
  assert.deepEqual(s.done, ["twice"]);
  assert.deepEqual(run(s, { type: "reset" }), init());
  let p = init();
  for (let i = 0; i < 9; i++) p = step(p, { type: "publish" });
  assert.equal(p.published, STORY.length);
});
