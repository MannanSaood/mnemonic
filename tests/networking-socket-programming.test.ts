import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEADLINE_S, HUGE_BYTES, MESSAGES, allRight, cells, face, init, parse, preset, reads, results, step,
  type Action, type State,
} from "../src/playgrounds/networking-socket-programming/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("sockets: with one read per message the naive server looks correct", () => {
  assert.equal(allRight(init()), true);
  assert.deepEqual(results(init()).map((r) => r.text), MESSAGES);
});

test("sockets: a cut inside the amount pays the wrong sum without any error", () => {
  const s = run(init(), { type: "predict", value: "wrong" }, { type: "preset", preset: "split" });
  const r = results(s);
  assert.deepEqual(r[1], { text: "PAY 90", verdict: "wrong" });
  assert.deepEqual(r[2], { text: "0", verdict: "rejected" });
  assert.equal(r[3].verdict, "right");
  assert.equal(s.revealed, true);
  assert.equal(s.brokenByReader, true);
});

test("sockets: messages that arrive together are lost to the naive server", () => {
  assert.deepEqual(results(run(init(), { type: "preset", preset: "joined" })), [{ text: "PAY 25PAY 900REF 40", verdict: "rejected" }]);
});

test("sockets: with a separator or a length every possible cut gives the same messages", () => {
  for (const f of ["newline", "length"] as const) {
    const ids = cells(f).map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length);
    for (let seed = 1; seed < 400; seed++) {
      let x = seed * 7919;
      const cuts = ids.filter(() => { x = (x * 1103515245 + 12345) % 2147483648; return x % 3 === 0; });
      assert.deepEqual(parse(f, reads(f, cuts)).map((r) => r.text), MESSAGES);
    }
    for (const p of ["local", "joined", "split", "bytes"] as const) assert.deepEqual(parse(f, reads(f, preset(p))).map((r) => r.text), MESSAGES);
  }
});

test("sockets: cuts survive a change of framing", () => {
  const s = run(init(), { type: "preset", preset: "split" }, { type: "framing", framing: "length" });
  assert.equal(allRight(s), true);
  assert.equal(allRight(run(s, { type: "framing", framing: "none" })), false);
});

test("sockets: clicking a byte toggles a cut", () => {
  const s = run(init(), { type: "cut", id: "1:4" });
  assert.equal(reads("none", s.cuts)[1], "PAY 9");
  assert.deepEqual(run(s, { type: "cut", id: "1:4" }).cuts, init().cuts);
});

test("sockets: a limit stops a huge length, and only a whole-message deadline stops a dripping peer", () => {
  assert.equal(face("huge", false, "message").memory, HUGE_BYTES);
  assert.equal(face("huge", true, "none").safe, true);
  assert.equal(face("silent", true, "none").seconds, Infinity);
  assert.equal(face("silent", true, "read").seconds, DEADLINE_S);
  assert.deepEqual([face("drip", true, "read").safe, face("drip", true, "read").seconds], [false, 4000]);
  assert.equal(face("drip", true, "message").seconds, DEADLINE_S);
});
