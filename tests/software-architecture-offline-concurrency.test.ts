import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LOCK_MINUTES, MODES, MORNING, PAUSE_MINUTES, allowed, challengeDone, init, replay, step, time, world, move,
  type Action, type Move, type State, type User,
} from "../src/playgrounds/software-architecture-offline-concurrency/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const m = (type: "open" | "edit" | "save" | "redo" | "close", user: User): Action => ({ type: "move", move: { type, user } });
const pause: Action = { type: "move", move: { type: "pause" } };

test("offline concurrency: with no protection the second save erases the first, and both saves succeed", () => {
  const w = replay("none", MORNING);
  assert.equal(w.row.address, "9 Mill Rd");
  assert.equal(w.row.phone, "555 0142");
  assert.equal(w.row.version, 3);
  assert.deepEqual(w.tally, { erased: 1, refused: 0, redone: 0, waited: 0 });
});

test("offline concurrency: a version number refuses the late save, and typing again keeps both", () => {
  const w = replay("version", MORNING);
  assert.equal(w.row.address, "12 Canal St");
  assert.equal(w.row.phone, "none");
  assert.deepEqual(w.tally, { erased: 0, refused: 1, redone: 0, waited: 0 });
  const done = ([{ type: "redo", user: "ben" }, { type: "save", user: "ben" }] as Move[]).reduce(move, w);
  assert.equal(done.row.address, "12 Canal St");
  assert.equal(done.row.phone, "555 0142");
  assert.equal(done.tally.redone, 2);
});

test("offline concurrency: a lock turns the second person away before any work is done, and counts the wait", () => {
  let w = replay("lock", MORNING);
  assert.equal(w.row.phone, "none");
  assert.equal(w.tally.refused, 0);
  w = move(w, { type: "open", user: "ben" });
  assert.equal(w.tally.waited, 6);
  assert.equal(w.tabs.ben?.row.address, "12 Canal St");
});

test("offline concurrency: nothing is erased when the edits do not overlap in time", () => {
  const moves: Move[] = [...MORNING.filter((x) => x.type !== "pause" && x.user === "ana"), ...MORNING.filter((x) => x.type !== "pause" && x.user === "ben")];
  for (const mode of MODES) {
    const w = replay(mode, moves);
    assert.deepEqual(w.tally, { erased: 0, refused: 0, redone: 0, waited: 0 });
    assert.deepEqual([w.row.address, w.row.phone], ["12 Canal St", "555 0142"]);
  }
});

test("offline concurrency: closing the form gives the lock back, walking away does not until it runs out", () => {
  assert.ok(PAUSE_MINUTES > LOCK_MINUTES);
  const held = replay("lock", [{ type: "open", user: "ana" }, { type: "open", user: "ben" }]);
  assert.equal(held.tabs.ben, null);
  assert.ok(replay("lock", [{ type: "open", user: "ana" }, { type: "close", user: "ana" }, { type: "open", user: "ben" }]).tabs.ben);
  assert.ok(replay("lock", [{ type: "open", user: "ana" }, { type: "pause" }, { type: "open", user: "ben" }]).tabs.ben);
});

test("offline concurrency: a lock that ran out is refused only if someone took it", () => {
  const alone = replay("lock", [{ type: "open", user: "ana" }, { type: "edit", user: "ana" }, { type: "pause" }, { type: "save", user: "ana" }]);
  assert.equal(alone.tally.refused, 0);
  const s = run(init(), { type: "mode", mode: "lock" }, m("open", "ana"), m("edit", "ana"), pause, m("open", "ben"), m("save", "ana"));
  assert.equal(s.world.tally.refused, 1);
  assert.ok(challengeDone(s, "lock"));
});

test("offline concurrency: the guided path meets the first two challenges and replays the same actions in each design", () => {
  let s = run(init(), { type: "predict", value: "both" }, m("open", "ana"), m("open", "ben"), m("edit", "ana"), m("save", "ana"), m("edit", "ben"), m("save", "ben"));
  assert.ok(challengeDone(s, "erase") && s.revealed);
  assert.deepEqual(s.moves, MORNING);
  s = run(s, { type: "mode", mode: "version" });
  assert.equal(s.world.tally.refused, 1);
  s = run(s, m("redo", "ben"), m("save", "ben"));
  assert.ok(challengeDone(s, "both"));
  assert.deepEqual(run(s, { type: "reset" }), init());
});

test("offline concurrency: moves that make no sense are ignored", () => {
  assert.equal(allowed(world("none"), { type: "save", user: "ana" }), false);
  const s = run(init(), m("save", "ana"));
  assert.deepEqual(s, init());
  assert.equal(time(606), "10:06");
});
