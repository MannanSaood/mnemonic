import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FIELDS, LIMIT, SHIPPED, byteMap, bySize, fmtGB, init, layout, step, why,
  type Action, type FieldId, type State,
} from "../src/playgrounds/computer-architecture-data-layout-and-alignment/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const withRegion: FieldId[] = [...SHIPPED, "region"];

function* permutations<T>(xs: T[]): Generator<T[]> {
  if (xs.length < 2) { yield xs; return; }
  for (let i = 0; i < xs.length; i++) for (const p of permutations([...xs.slice(0, i), ...xs.slice(i + 1)])) yield [xs[i], ...p];
}

test("layout: sizes and offsets match Go, Rust repr(C), ctypes and numpy align=True", () => {
  // measured with unsafe.Offsetof, size_of, ctypes.sizeof and dtype.itemsize
  const l = layout(withRegion, false);
  assert.deepEqual(l.slots.map((s) => s.offset), [0, 8, 16, 18, 24, 32, 36, 40]);
  assert.equal(l.size, 48);
  assert.equal(layout(SHIPPED, false).size, 40);
  assert.equal(layout(bySize(SHIPPED), false).size, 32);
  assert.equal(layout(bySize(withRegion), false).size, 32);
  assert.equal(layout(withRegion, true).size, 26);
});

test("layout: every order keeps fields aligned and apart, and none beats largest first", () => {
  const best = layout(bySize(withRegion), false).size;
  for (const p of permutations(withRegion)) {
    const l = layout(p, false);
    assert.equal(l.misaligned, 0);
    assert.equal(l.size % l.align, 0);
    assert.ok(l.size >= best);
    assert.equal(byteMap(l).filter((b) => b === -1).length, l.padding);
  }
});

test("layout: scenario 1, one byte costs eight and gets the process killed", () => {
  const s = run(init(), { type: "predict", value: "41" }, { type: "load" }, { type: "region" }, { type: "load" });
  assert.ok(s.revealed);
  assert.equal(s.runs[1].size, 40); assert.equal(s.runs[1].killed, false);
  assert.equal(s.runs[0].size, 48); assert.equal(s.runs[0].killed, true);
  assert.equal(fmtGB(s.runs[0].bytes), "2.88 GB");
  assert.ok(LIMIT > 2.4e9 && LIMIT < 2.88e9);
  assert.ok(s.done.blow);
  assert.equal(step(s, { type: "predict", value: "48" }).prediction, "41");
});

test("layout: scenario 2, largest first holds the new field in the old padding", () => {
  const before = run(init(), { type: "sort" });
  const s = run(before, { type: "region" }, { type: "load" });
  assert.equal(layout(before.order, false).size, layout(s.order, false).size, "no growth");
  assert.equal(fmtGB(s.runs[0].bytes), "1.92 GB");
  assert.ok(s.done.fit && s.done.tail);
});

test("layout: scenario 3, moving one field changes the size", () => {
  const s = run(init(), { type: "move", id: "sampled", by: 1 });
  assert.deepEqual(s.order.slice(0, 2), ["at", "sampled"]);
  assert.equal(layout(s.order, false).size, 32);
  const r = run(init(), { type: "region" }, { type: "move", id: "sampled", by: 1 });
  assert.equal(layout(r.order, false).size, 40, "48 to 40 with region");
  assert.equal(step(init(), { type: "move", id: "sampled", by: -1 }).order, SHIPPED, "cannot move past the top");
});

test("layout: scenario 4, packed is smallest and misaligned", () => {
  const s = run(init(), { type: "region" }, { type: "packed", value: true }, { type: "load" });
  assert.equal(s.runs[0].size, 26);
  assert.equal(s.runs[0].misaligned, 3);
  assert.ok(s.done.pack);
  const at = layout(s.order, true).slots[1];
  assert.equal(at.offset, 1);
  assert.match(why(at, true), /misaligned/);
  assert.match(why(layout(SHIPPED, false).slots[1], false), /7 bytes are skipped/);
  assert.deepEqual(step(s, { type: "reset" }), init());
  assert.equal(FIELDS.at.size, 8);
});
