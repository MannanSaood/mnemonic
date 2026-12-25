import { test } from "node:test";
import assert from "node:assert/strict";
import { JOBS, WAYS, everyOrder, init, lines, step, verdict, type Action, type Job, type State, type Tid, type Way } from "../src/playgrounds/rust-atomics/model.ts";

const play = (...a: Action[]) => a.reduce<State>(step, init());
const run = (job: Job, way: Way, ...order: Tid[]) => play({ type: "job", job }, { type: "way", way }, ...order.map((t): Action => ({ type: "step", t })));

test("atomics: load then store loses a count when the threads alternate", () => {
  const s = run("count", "loadStore", 0, 1, 0, 1);
  assert.equal(s.w.v, 42);
  assert.equal(s.badRuns, 1);
  assert.match(verdict("count", s.w), /41 to 42\. One call is missing/);
  assert.equal(run("count", "loadStore", 0, 0, 1, 1).w.v, 43);
});

test("atomics: every order, counted", () => {
  const bad = Object.fromEntries(JOBS.flatMap((j) => WAYS[j].map((w) => { const r = everyOrder(j, w); return [`${j} ${w}`, `${r.bad}/${r.total}`]; })));
  assert.deepEqual(bad, {
    "count loadStore": "4/6", "count casIgnored": "4/6", "count fetchAdd": "0/2",
    "flush loadStore": "3/6", "flush swap": "0/3", "flush loadSub": "0/6",
    "limit loadAdd": "4/6", "limit casLoop": "0/6",
    "max loadStore": "2/6", "max fetchMax": "0/2",
  });
});

test("atomics: resetting with a store drops the call that came in between", () => {
  const s = run("flush", "loadStore", 0, 1, 0, 1);
  assert.equal(s.w.billed, 42);
  assert.equal(s.w.v, 0);
  assert.match(verdict("flush", s.w), /1 is lost/);
  const t = run("flush", "loadSub", 0, 1, 0, 1);
  assert.deepEqual([t.w.billed, t.w.v], [42, 1]);
});

test("atomics: check then add lets both in, and the loop refuses the second", () => {
  assert.equal(run("limit", "loadAdd", 0, 1, 0, 1).w.v, 101);
  const s = run("limit", "casLoop", 0, 1, 0, 1, 1);
  assert.equal(s.w.v, 100);
  assert.deepEqual(s.w.th.map((t) => t.out), ["let in", "refused"]);
  assert.match(s.trace[3].text, /Start over/);
});

test("atomics: the smaller time overwrites the larger one", () => {
  assert.equal(run("max", "loadStore", 0, 1, 0, 1).w.v, 310);
  assert.equal(run("max", "fetchMax", 0, 1).w.v, 480);
});

test("atomics: an ignored compare_exchange loses the same orders as a store", () => {
  assert.equal(run("count", "casIgnored", 0, 1, 0, 1).w.th[1].out, "not counted");
});

test("atomics: play a failing order without counting it as the reader's run, and reset", () => {
  const s = play({ type: "every" }, { type: "example" });
  assert.equal(s.w.v, 42);
  assert.equal(s.runs, 0);
  assert.equal(s.seenLoss, true);
  assert.equal(step(s, { type: "guess", guess: "no" }).guess, null);
  assert.deepEqual(step(s, { type: "reset" }), init());
  for (const j of JOBS) for (const w of WAYS[j]) for (const t of [0, 1] as Tid[]) assert.ok(lines(j, w, t).length > 0);
});
