import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, fields, init, judge, sizeOf, step, traits, type Action, type BodyUse, type Caller, type State, type TriesUse } from "../src/playgrounds/rust-closures/model.ts";

const play = (s: State, ...actions: Action[]) => actions.reduce(step, s);

test("rust-closures: a move closure that reads is called three times, as the prediction says", () => {
  const s = play(init(), { type: "guess", guess: "many" }, { type: "run" });
  assert.equal(ANSWER, "many");
  assert.equal(s.result?.code, null);
  assert.equal(s.result?.calls.length, 3);
  assert.ok(s.revealed && s.done.includes("move"));
  assert.match(s.result!.outer!.body, /moved/);
  assert.equal(s.moveMany, 3);
});

test("rust-closures: giving body away makes it FnOnce, with or without move", () => {
  for (const on of [true, false]) {
    const s = play(init(), { type: "move", on }, { type: "body", use: "consume" }, { type: "run" });
    assert.deepEqual(traits(s), ["FnOnce"]);
    assert.equal(s.result?.code, "E0525");
    assert.match(s.result!.message, /`FnMut` trait, but this closure only implements `FnOnce`/);
    assert.equal(fields(s)[0].type, "Vec<u8>", "owned either way");
    assert.equal(play(s, { type: "caller", caller: "once" }, { type: "run" }).result?.code, null);
  }
});

test("rust-closures: move copies a u32, so the outer counter stays at 0", () => {
  const s = play(init(), { type: "tries", use: "change" }, { type: "run" });
  assert.equal(s.result?.outer?.tries, "0");
  assert.ok(s.done.includes("copy"));
  const t = play(s, { type: "move", on: false }, { type: "run" });
  assert.equal(t.result?.outer?.tries, "3");
});

test("rust-closures: a background thread needs owned fields", () => {
  const s = play(init(), { type: "move", on: false }, { type: "caller", caller: "spawn" }, { type: "run" });
  assert.equal(s.result?.code, "E0373");
  assert.equal(play(s, { type: "move", on: true }, { type: "run" }).result?.code, null);
});

test("rust-closures: every combination agrees with what rustc 1.90 said", () => {
  // Expected codes written as rules over the compiler's output, checked independently of traits().
  for (const body of ["none", "read", "change", "consume"] as BodyUse[])
    for (const tries of ["none", "read", "change"] as TriesUse[])
      for (const move of [true, false])
        for (const caller of ["once", "retry", "fan", "spawn"] as Caller[]) {
          const got = judge({ body, tries, move }, caller).code;
          const changes = body === "change" || tries === "change";
          const want = caller === "retry" ? (body === "consume" ? "E0525" : null)
            : caller === "fan" ? (body === "consume" || changes ? "E0525" : null)
            : caller === "spawn" && !move && (tries !== "none" || body === "read" || body === "change") ? "E0373" : null;
          assert.equal(got, want, `${body}/${tries}/${move}/${caller}`);
        }
});

test("rust-closures: move never changes the traits, only the fields", () => {
  for (const body of ["none", "read", "change", "consume"] as BodyUse[])
    for (const tries of ["none", "read", "change"] as TriesUse[])
      assert.deepEqual(traits({ body, tries, move: true }), traits({ body, tries, move: false }));
  assert.equal(sizeOf({ body: "read", tries: "none", move: false }), 8);
  assert.equal(sizeOf({ body: "read", tries: "none", move: true }), 24);
  assert.equal(sizeOf({ body: "read", tries: "read", move: true }), 32);
  assert.equal(sizeOf({ body: "none", tries: "none", move: true }), 0);
});

test("rust-closures: reset and late guesses", () => {
  const s = play(init(), { type: "guess", guess: "once" }, { type: "run" }, { type: "guess", guess: "many" });
  assert.equal(s.guess, "once");
  assert.deepEqual(play(s, { type: "reset" }), init());
});
