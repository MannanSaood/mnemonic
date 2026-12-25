import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHANGES, CONSUMERS, DESIGNS, START, broken, canChange, challengeDone, init, move, problem, replay, step, world,
  type Action, type ChangeId, type Consumer, type Design, type Move, type State,
} from "../src/playgrounds/software-architecture-shared-code-and-contracts/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const change = (c: ChangeId): Move => ({ type: "change", change: c });
const release = (c: Consumer): Move => ({ type: "release", consumer: c });
const after = (d: Design, ...m: Move[]) => replay(d, m);

test("contracts: a field one service wants stops all three under a strict shared library, and nobody otherwise", () => {
  assert.deepEqual(DESIGNS.map((d) => broken(after(d, change("gift"))).length), [3, 0, 0]);
});

test("contracts: removing a field nobody reads still breaks every user of either library", () => {
  assert.deepEqual(DESIGNS.map((d) => broken(after(d, change("coupon"))).length), [3, 3, 0]);
  assert.match(problem(after("loose", change("coupon")), "email")!, /never uses/);
});

test("contracts: a rename in one step breaks exactly the consumers that read the field", () => {
  assert.deepEqual(DESIGNS.map((d) => broken(after(d, change("rename")))), [CONSUMERS, CONSUMERS, ["email", "billing"]]);
});

test("contracts: a new status breaks the reader that decides on it, so adding is not always safe", () => {
  assert.deepEqual(DESIGNS.map((d) => broken(after(d, change("hold")))), [CONSUMERS, CONSUMERS, ["billing"]]);
});

test("contracts: add beside, move the readers, then remove breaks nobody", () => {
  const w = after("contract", change("beside"), release("email"), release("billing"), change("drop"));
  assert.equal(w.breaks, 0);
  assert.equal(w.releases, 2);
  assert.deepEqual(broken(w), []);
  const early = after("contract", change("beside"), release("email"), change("drop"));
  assert.deepEqual(broken(early), ["billing"]);
});

test("contracts: the same careful steps still cost library users a second release each", () => {
  const w = after("loose", change("beside"), ...CONSUMERS.map(release), change("drop"));
  assert.deepEqual(broken(w), CONSUMERS);
});

test("contracts: a release repairs a consumer, and only that one", () => {
  const w = after("strict", change("gift"), release("warehouse"));
  assert.deepEqual(broken(w), ["email", "billing"]);
  assert.equal(move(w, release("warehouse")), w);
});

test("contracts: own readers never break more often than the libraries, whatever the order of changes", () => {
  const walk = (moves: Move[], left: ChangeId[]) => {
    const [strict, loose, contract] = DESIGNS.map((d) => replay(d, moves));
    assert.ok(contract.breaks <= loose.breaks && loose.breaks <= strict.breaks);
    for (const c of left) if (canChange(contract.now, c)) walk([...moves, change(c)], left.filter((x) => x !== c));
  };
  walk([], CHANGES);
});

test("contracts: the guided path reveals the answer, replays under each design and meets the challenges", () => {
  let s = run(init(), { type: "predict", value: "1" }, { type: "move", move: change("gift") });
  assert.ok(s.revealed);
  s = run(s, { type: "releaseAll" }, { type: "move", move: change("coupon") });
  assert.ok(challengeDone(s, "unused"));
  assert.equal(s.world.breaks, 6);
  s = run(s, { type: "design", design: "contract" });
  assert.equal(s.world.breaks, 0);
  s = run(s, { type: "move", move: change("beside") }, { type: "move", move: release("email") }, { type: "move", move: release("billing") }, { type: "move", move: change("drop") });
  assert.ok(challengeDone(s, "total"));
  s = run(s, { type: "move", move: change("hold") });
  assert.ok(challengeDone(s, "adding"));
  assert.deepEqual(world("strict").now, START);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
