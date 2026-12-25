import { test } from "node:test";
import assert from "node:assert/strict";
import { FRAME, SHOTS, STACK, TOP, init, run, step, type Action, type Setup, type State } from "../src/playgrounds/computer-architecture-procedures-and-the-stack/model.ts";

const play = (s: State, ...a: Action[]) => a.reduce(step, s);
const setup = (s: Partial<Setup>): Setup => ({ shape: "side", count: 100000, version: "recursive", limit: false, ...s });

test("call stack: seven calls, three open at most, and addresses are reused", () => {
  assert.equal(SHOTS.at(-1)!.calls, 7);
  assert.equal(Math.max(...SHOTS.map((s) => s.frames.length)), 3);
  const at = (name: string) => SHOTS.flatMap((s) => s.frames).find((f) => f.name === name)!.at;
  assert.equal(at("desk"), at("lamp"));
  assert.equal(at("top"), at("bulb"));
  assert.equal(at("office set"), TOP - FRAME);
});

test("call stack: the root returns the whole total", () => {
  assert.match(SHOTS.at(-1)!.text, /returns 371/);
  assert.equal(SHOTS.at(-2)!.frames[0].sum, 371);
});

test("call stack: the same number of calls, another depth", () => {
  const side = run(setup({})), nested = run(setup({ shape: "nested" }));
  assert.deepEqual([side.calls, side.depth, side.end], [100001, 2, "ok"]);
  assert.equal(nested.end, "overflow");
  assert.equal(nested.depth, Math.floor(STACK / FRAME));
  assert.equal(run(setup({ shape: "nested", count: 10000 })).end, "ok");
  assert.equal(run(setup({ count: 1000000 })).depth, 2);
});

test("call stack: the loop needs one frame, the limit gives an error", () => {
  const loop = run(setup({ shape: "nested", version: "loop" }));
  assert.deepEqual([loop.end, loop.depth], ["ok", 1]);
  for (const version of ["loop", "recursive"] as const) {
    const r = run(setup({ shape: "nested", version, limit: true }));
    assert.deepEqual([r.end, r.at], ["refused", 1001]);
  }
  assert.equal(run(setup({ limit: true })).end, "ok");
});

test("call stack: guided scenarios reach their goals", () => {
  let s = play(init(), ...SHOTS.slice(1).map((): Action => ({ type: "next" })));
  assert.equal(s.goals.small, true);
  s = play(s, { type: "run" }, { type: "shape", shape: "nested" }, { type: "run" });
  assert.ok(s.goals.wide && s.goals.crash);
  s = play(s, { type: "version", version: "loop" }, { type: "run" }, { type: "limit" }, { type: "run" });
  assert.ok(s.goals.loop && s.goals.refuse);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
