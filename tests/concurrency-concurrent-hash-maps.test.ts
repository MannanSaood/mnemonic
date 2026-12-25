import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, DESIGNS, NEW, OLD, PAID, REQUESTS, STRIPES, init, revealed, simulate, startFrame, step, verdict, type Action, type Call, type State } from "../src/playgrounds/concurrency-concurrent-hash-maps/model.ts";

const T = "concurrency-concurrent-hash-maps: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const CALLS: Call[] = ["two", "claim"];

test(T + "the traffic: retries of paid payments, new ones, and 29 twice at once", () => {
  assert.equal(REQUESTS.length, 24);
  assert.equal(REQUESTS.filter((r) => PAID.includes(r.key)).length, 11);
  assert.deepEqual(REQUESTS.filter((r) => r.key === 29).map((r) => r.at), [0, 0]);
  assert.equal(OLD % STRIPES + NEW % STRIPES, 0, "a key keeps its lock when the table doubles");
});

test(T + "every request is answered once, and one step never has two holders of a lock", () => {
  for (const d of DESIGNS) for (const c of CALLS) {
    const r = simulate(d, c);
    assert.deepEqual(r.done.map((x) => x.id).sort((a, b) => a - b), REQUESTS.map((x) => x.id), d + c);
    assert.ok(r.done.every((x) => x.wait >= 0));
    const last = r.frames[r.frames.length - 1];
    assert.ok(last.moved.every(Boolean));
    for (const f of r.frames) {
      const seen = [...f.held.filter((h) => typeof h === "number"), ...f.lines.flat()];
      assert.equal(new Set(seen).size, seen.length);
    }
  }
});

test(T + "waits: one lock is worst, four locks still stop for the growth, bucket by bucket is short", () => {
  assert.equal(simulate("one", "two").longest, 33);
  assert.equal(simulate("all", "two").longest, 13);
  assert.equal(simulate("sign", "two").longest, 2);
  assert.equal(simulate("one", "claim").longest, 20);
  assert.equal(simulate("all", "claim").longest, 11);
  assert.equal(simulate("sign", "claim").longest, 1);
});

test(T + "check then put charges 29 twice under every lock design; one call does not", () => {
  for (const d of DESIGNS) assert.ok(simulate(d, "two").doubles.includes(29), d);
  for (const d of ["one", "all", "sign"] as const) assert.deepEqual(simulate(d, "claim").doubles, [], d);
});

test(T + "without a sign, retries look into an emptied bucket and pay again", () => {
  const r = simulate("nosign", "claim");
  assert.deepEqual(r.doubles, [32, 10, 3]);
  assert.ok(r.doubles.every((k) => PAID.includes(k)));
  assert.match(verdict({ design: "nosign", call: "claim" }).text, /already moved/);
});

test(T + "nothing is lost in the move when callers follow the sign", () => {
  for (const d of ["one", "all", "sign"] as const) {
    const last = simulate(d, "claim").frames.at(-1)!;
    const keys = last.next.flat().sort((a, b) => a - b);
    const want = [...new Set([...PAID, ...REQUESTS.map((r) => r.key)])].sort((a, b) => a - b);
    assert.deepEqual(keys, want, d);
    last.next.forEach((b, i) => b.forEach((k) => assert.equal(k % NEW, i)));
  }
});

test(T + "the guided run: one lock, four locks, no sign, sign with one call", () => {
  let s = play(init(), { type: "guess", guess: "none" }, { type: "end" });
  assert.equal(revealed(s), false);
  s = play(s, { type: "design", design: "all" }, { type: "end" });
  assert.equal(revealed(s), true);
  assert.equal(ANSWER, "both");
  assert.equal(play(s, { type: "guess", guess: "both" }).guess, "none");
  s = play(s, { type: "design", design: "sign" }, { type: "call", call: "claim" }, { type: "end" });
  assert.equal(verdict(s).good, true);
  assert.equal(s.tried.length, 3);
  assert.equal(play(s, { type: "end" }).tried.length, 3);
});

test(T + "stepping, seeking and reset", () => {
  let s = play(init(), { type: "next" }, { type: "next" });
  assert.equal(s.at, 2);
  s = play(s, { type: "seek", at: 999 });
  assert.equal(s.at, simulate("one", "two").end);
  assert.equal(play(s, { type: "seek", at: -5 }).at, 0);
  assert.deepEqual(play(s, { type: "reset" }), init());
  assert.deepEqual(startFrame().old.flat().sort((a, b) => a - b), PAID);
});
