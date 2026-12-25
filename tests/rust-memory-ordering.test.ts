import { test } from "node:test";
import assert from "node:assert/strict";
import { ADD_ORDS, ANSWER, CHALLENGES, LOAD_ORDS, STORE_ORDS, byTheRules, init, instructions, onX86, step, verdict, type Action, type Job, type Ord, type Pick, type State } from "../src/playgrounds/rust-memory-ordering/model.ts";

const p = (store: Ord, load: Ord, add: Ord = "Relaxed"): Pick => ({ store, load, add });
const bad = (os: { bad: boolean }[]) => os.some((o) => o.bad);
const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const run: Action = { type: "run" };
const set = (knob: keyof Pick, ord: Ord): Action => ({ type: "set", knob, ord });
const job = (j: Job): Action => ({ type: "job", job: j });

test("rust-memory-ordering: the hand-over needs both Release and Acquire", () => {
  for (const w of STORE_ORDS) for (const r of LOAD_ORDS) {
    assert.equal(bad(byTheRules("hand", p(w, r))), w === "Relaxed" || r === "Relaxed", `${w} ${r}`);
  }
  assert.equal(verdict("hand", p("Release", "Acquire")), "right");
  assert.equal(verdict("hand", p("SeqCst", "SeqCst")), "more");
});

test("rust-memory-ordering: a relaxed flag is still a correct flag", () => {
  const keys = byTheRules("hand", p("Relaxed", "Relaxed")).map((o) => o.key);
  assert.deepEqual(keys, ["pay250", "wait", "pay100"]);
});

test("rust-memory-ordering: x86 never shows the broken hand-over", () => {
  for (const w of STORE_ORDS) for (const r of LOAD_ORDS) assert.equal(bad(onX86("hand", p(w, r))), false);
});

test("rust-memory-ordering: a counter is right with every ordering", () => {
  for (const o of ADD_ORDS) {
    assert.deepEqual(byTheRules("count", p("Relaxed", "Relaxed", o)).map((x) => x.key), ["n2"]);
    assert.deepEqual(onX86("count", p("Relaxed", "Relaxed", o)).map((x) => x.key), ["n2"]);
  }
  assert.equal(verdict("count", p("Relaxed", "Relaxed", "Relaxed")), "right");
  assert.equal(verdict("count", p("Relaxed", "Relaxed", "SeqCst")), "more");
});

test("rust-memory-ordering: write mine, read yours needs SeqCst on all four, and x86 shows this one", () => {
  for (const w of STORE_ORDS) for (const r of LOAD_ORDS) {
    assert.equal(bad(byTheRules("both", p(w, r))), !(w === "SeqCst" && r === "SeqCst"), `${w} ${r}`);
    assert.equal(bad(onX86("both", p(w, r))), w !== "SeqCst");
  }
});

test("rust-memory-ordering: the bad execution shows the stale load", () => {
  const o = byTheRules("hand", p("Release", "Relaxed")).find((x) => x.bad)!;
  assert.deepEqual(o.trace.map((l) => l.t), [0, 0, 1, 1]);
  assert.match(o.trace[3].text, /cents\.load\(Relaxed\) gives 100, although 250 is written/);
  assert.ok(o.trace[3].stale && !o.trace[2].stale);
});

test("rust-memory-ordering: instructions as rustc made them", () => {
  assert.equal(instructions("hand", p("Release", "Acquire")).arm, "stlrb, ldarb");
  assert.equal(instructions("hand", p("Release", "Acquire")).x86, instructions("hand", p("Relaxed", "Relaxed")).x86);
  assert.equal(instructions("both", p("SeqCst", "SeqCst")).x86, "xchgb, movzbl");
});

test("rust-memory-ordering: the guided scenarios meet every challenge", () => {
  let s = play(init(), run);
  assert.ok(s.revealed && s.done.includes("half"));
  assert.equal(ANSWER, "yes");
  s = play(s, set("load", "Acquire"), run, job("count"), set("add", "Relaxed"), run, job("both"), run, set("store", "SeqCst"), set("load", "SeqCst"), run);
  assert.equal(s.done.length, CHALLENGES.length);
  assert.equal(s.rows.length, 5);
  assert.equal(play(s, run).rows.length, 5, "the same setting is listed once");
  assert.deepEqual(play(s, { type: "reset" }), init());
});
