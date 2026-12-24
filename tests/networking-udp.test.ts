import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHANGES, PRESETS, TCP_READ, arrivals, init, receive, step, tcpReads, truth, type Action, type Design, type State,
} from "../src/playgrounds/networking-udp/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const off = (s: State, d: Design) => receive(d, arrivals(s.faults, s.later)).value - truth(s);

test("udp: a clean link gives one read per send and every design is right", () => {
  const s = run(init(), { type: "preset", preset: "clean" }, { type: "toEnd" });
  assert.equal(s.cursor, CHANGES.length);
  for (const d of ["change", "total", "numbered"] as Design[]) assert.equal(off(s, d), 0);
});

test("udp: a lost change stays lost, a lost total does not matter", () => {
  let s = run(init(), { type: "predict", value: "never" }, { type: "preset", preset: "lose" }, { type: "toEnd" });
  assert.equal(off(s, "change"), -4);
  assert.equal(off(s, "numbered"), 0);
  assert.equal(s.revealed, false);
  s = run(s, { type: "another" }, { type: "another" }, { type: "another" }, { type: "another" });
  assert.equal(s.later, 3);
  assert.equal(off(s, "change"), -4, "later reports never repair a lost change");
  assert.equal(s.revealed, true);
});

test("udp: a late datagram breaks the total without a number", () => {
  const s = run(init(), { type: "preset", preset: "swap" }, { type: "toEnd" });
  assert.deepEqual(arrivals(s.faults, 0).map((a) => a.n), [1, 2, 3, 4, 5, 6, 8, 7]);
  assert.equal(off(s, "change"), 0, "addition does not care about order");
  assert.equal(off(s, "total"), 4);
  assert.equal(off(s, "numbered"), 0);
});

test("udp: a copy is counted twice by changes and ignored by a number", () => {
  const s = run(init(), { type: "preset", preset: "copy" }, { type: "toEnd" });
  assert.equal(off(s, "change"), 5);
  assert.equal(off(s, "numbered"), 0);
  assert.equal(receive("numbered", arrivals(s.faults, 0)).steps.filter((x) => !x.used).length, 1);
});

test("udp: losing the newest report leaves even a numbered total stale until the next one", () => {
  let s = run(init(), { type: "preset", preset: "clean" }, { type: "fault", n: 8 }, { type: "toEnd" });
  assert.equal(s.faults[7], "lost");
  assert.equal(off(s, "numbered"), 4);
  s = run(s, { type: "another" });
  assert.equal(off(s, "numbered"), 0);
  assert.equal(off(s, "change"), 4);
});

test("udp: TCP delivers every byte in order but not the boundaries", () => {
  const whole = tcpReads(PRESETS.clean).join("");
  for (const p of Object.values(PRESETS)) {
    const reads = tcpReads(p);
    assert.equal(reads.join(""), whole);
    assert.ok(reads.every((r) => r.length <= TCP_READ));
    assert.ok(reads.some((r) => !r.endsWith("↵")), "some read ends inside a message");
  }
});
