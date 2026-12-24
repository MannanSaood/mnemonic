import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BYTES, LATENCY, init, key, longestChain, program, simulate, step,
  type Code, type Width, type Window,
} from "../src/playgrounds/computer-architecture-out-of-order-and-superscalar/model.ts";

const CODES: Code[] = ["chain", "grouped"], WIDTHS: Width[] = [2, 4, 8], WINDOWS: Window[] = [6, 64];

test("out of order: both programs have 24 instructions and the same, right hash", () => {
  let h = 0;
  for (const b of BYTES) h = (Math.imul(h, 31) + b) >>> 0;
  for (const c of CODES) {
    assert.equal(program(c).length, 24);
    assert.equal(simulate(c, 4, 64).hash, h);
  }
});

test("out of order: a wider CPU does nothing for the chain", () => {
  for (const w of WIDTHS) for (const n of WINDOWS) assert.equal(simulate("chain", w, n).cycles, 33);
  assert.equal(longestChain("chain"), 33);
});

test("out of order: grouped bytes shorten the chain, and then width helps up to a point", () => {
  assert.equal(longestChain("grouped"), 14);
  assert.deepEqual(WIDTHS.map((w) => simulate("grouped", w, 64).cycles), [17, 14, 14]);
  assert.deepEqual(WIDTHS.map((w) => simulate("grouped", w, 6).cycles), [20, 18, 18]);
});

test("out of order: no instruction starts before its inputs, and no slot is used twice", () => {
  for (const c of CODES) for (const w of WIDTHS) for (const n of WINDOWS) {
    const r = simulate(c, w, n);
    const seen = new Set<string>();
    r.prog.forEach((p, i) => {
      assert.ok(p.deps.every((d) => r.finish[d] <= r.start[i]));
      assert.equal(r.finish[i] - r.start[i], LATENCY[p.op]);
      assert.ok(r.slot[i] < w);
      const at = `${r.start[i]}/${r.slot[i]}`;
      assert.ok(!seen.has(at));
      seen.add(at);
    });
    assert.ok(r.cycles >= longestChain(c));
  }
});

test("out of order: the marked chain in the first program is all of h", () => {
  const r = simulate("chain", 4, 64);
  assert.equal(r.critical.size, 16);
  assert.equal([...r.critical].reduce((n, i) => n + LATENCY[r.prog[i].op], 0), 33);
});

test("out of order: the reader's path from 33 to 14 cycles is recorded", () => {
  let s = init();
  assert.equal(s.tried["chain-4-64"], 33);
  s = step(s, { type: "width", value: 8 });
  assert.equal(s.tried["chain-8-64"], 33);
  s = step(s, { type: "code", value: "grouped" });
  assert.equal(s.tried[key(s)], 14);
  s = step(s, { type: "select", index: 3 });
  assert.equal(s.selected, 3);
  assert.equal(step(s, { type: "select", index: 3 }).selected, null);
  assert.equal(step(s, { type: "select", index: 99 }), s);
  assert.equal(step(s, { type: "window", value: 6 }).tried["grouped-8-6"], 18);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
