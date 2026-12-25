import { test } from "node:test";
import assert from "node:assert/strict";
import { ORDERS, init, link, littleEndian, step, type Action, type State } from "../src/playgrounds/computer-architecture-static-linking-and-elf/model.ts";

const [LOG_FIRST, LIBS_FIRST, GOOD] = ORDERS;
const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test("linker: a library read too early gives nothing", () => {
  const r = link(LOG_FIRST, "static");
  assert.equal(r.outcome, "undefined");
  assert.deepEqual(r.taken, ["main.o", "reader.o"]);
  assert.match(link(LIBS_FIRST, "static").message, /reader_open/);
});

test("linker: two strong definitions stop the link and name both files", () => {
  const r = link(GOOD, "strong");
  assert.equal(r.outcome, "duplicate");
  assert.match(r.message, /checksum.*main\.o.*log\.o/);
});

test("linker: weak and static both leave the program's own checksum", () => {
  for (const k of ["weak", "static"] as const) {
    const r = link(GOOD, k);
    assert.deepEqual([r.outcome, r.checksum], ["ok", "main.o"]);
    assert.deepEqual(r.taken, ["main.o", "reader.o", "log.o"]);
  }
});

test("linker: holes get the distance from the end of the call", () => {
  const [a, b] = link(GOOD, "static").patches;
  assert.equal(a.value, 0x401040 - 0x401016);
  assert.equal(a.bytes, "2a 00 00 00");
  assert.equal(b.next + b.value, b.target);
  assert.equal(littleEndian(-2), "fe ff ff ff");
});

test("linker: guided scenarios reach their goals", () => {
  let s = play(init(), { type: "link" });
  assert.equal(s.goals.order, true);
  s = play(s, { type: "order", order: GOOD }, { type: "link" });
  assert.equal(s.goals.twice, true);
  s = play(s, { type: "vendor", vendor: "static" }, { type: "link" });
  assert.ok(s.goals.ok && !s.goals.both);
  s = play(s, { type: "vendor", vendor: "weak" }, { type: "link" });
  assert.equal(s.goals.both, true);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
