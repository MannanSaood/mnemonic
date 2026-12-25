import { test } from "node:test";
import assert from "node:assert/strict";
import { CHALLENGES, hashKind, init, run, source, step, why, type Action, type Methods, type State } from "../src/playgrounds/python-pythonic-object/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const met = (s: State, id: string) => CHALLENGES.find((c) => c.id === id)!.met(s);
const go: Action = { type: "run" };
const set = (methods: Partial<Methods>): Action => ({ type: "set", methods });
const sent = (s: State) => s.last!.rows.filter((r) => r.sent).map((r) => r.name);

test("python-pythonic-object: scenario, the plain class ignores both opt-outs", () => {
  const s = play(init(), go);
  assert.deepEqual(sent(s), ["Ana", "Ben", "Cleo"]);
  assert.equal(s.last!.ignored, 2);
  assert.match(s.last!.rows[0].log, /object at 0x/);
});

test("python-pythonic-object: scenario, __eq__ alone makes it unhashable", () => {
  const s = play(init(), set({ eq: "digits" }), go);
  assert.equal(s.last!.error, "TypeError: unhashable type: 'PhoneNumber'");
  assert.ok(met(s, "refused"));
  assert.ok(!met(s, "right"));
});

test("python-pythonic-object: scenario, a hash from the text finds only identical text", () => {
  const s = play(init(), set({ eq: "digits", hash: "text" }), { type: "guess", guess: "skipped" }, go);
  assert.ok(s.revealed && met(s, "half"));
  assert.deepEqual(sent(s), ["Ana", "Ben"]);
  const ana = s.last!.rows[0];
  assert.deepEqual([ana.equal, ana.sameHash, ana.found], [true, false, false]);
  assert.match(why(s.methods, ana), /never asks/);
});

test("python-pythonic-object: scenario, both from the digits texts only Ben", () => {
  const s = play(init(), set({ eq: "digits", hash: "digits", repr: true }), go);
  assert.deepEqual(sent(s), ["Ben"]);
  assert.equal(s.agreed, 0);
  assert.ok(met(s, "right"));
  assert.equal(s.last!.rows[1].log, "sent to PhoneNumber('+49 30 555123')");
});

test("python-pythonic-object: a hash without __eq__ finds nothing", () => {
  for (const hash of ["text", "digits"] as const) {
    const r = run({ repr: false, eq: "inherited", hash });
    assert.equal(r.ignored, 2);
    assert.match(why(r.methods, r.rows[2]), /== says False/);
  }
  assert.equal(hashKind({ repr: false, eq: "inherited", hash: "none" }), "identity");
});

test("python-pythonic-object: a change clears the last run, guesses lock, reset restores", () => {
  let s = play(init(), go, set({ repr: true }));
  assert.equal(s.last, null);
  s = play(s, { type: "guess", guess: "error" }, { type: "guess", guess: "texted" });
  assert.equal(s.guess, "error");
  assert.match(source({ repr: true, eq: "digits", hash: "text" }).join("\n"), /hash\(self\.text\)/);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
