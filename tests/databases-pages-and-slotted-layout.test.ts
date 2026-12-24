import { test } from "node:test";
import assert from "node:assert/strict";
import { PAGE, found, init, layout, readByOffset, step, summary, type Action, type State } from "../src/playgrounds/databases-pages-and-slotted-layout/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const used = (s: State) => s.slots.reduce((a, r) => a + (r?.len ?? 0), 0);

test("pages-and-slotted-layout: the page starts with one gap, no holes, and both pointers right", () => {
  const s = init();
  assert.deepEqual(layout(s), { lower: 52, upper: 892, gap: 840, holes: [], holeBytes: 0, free: 840 });
  assert.deepEqual(found(s), { total: 7, slotOk: 7, offsetOk: 7 });
});

test("pages-and-slotted-layout: a delete leaves a hole, and a row that fits in total is refused", () => {
  const s = run(init(), { type: "delete" }, { type: "insert" });
  const l = layout(s);
  assert.equal(l.free, 2040);
  assert.equal(l.gap, 840);
  assert.equal(l.holeBytes, 1200);
  assert.equal(s.refused, 1);
  assert.match(s.msg.text, /2,040 free, but the gap is only 840/);
  assert.equal(found(s).offsetOk, 6); // nothing has moved yet
});

test("pages-and-slotted-layout: compaction joins the holes, keeps slot pointers, breaks offsets", () => {
  const s = run(init(), { type: "delete" }, { type: "compact" });
  assert.equal(layout(s).gap, 2040);
  assert.equal(layout(s).holeBytes, 0);
  assert.deepEqual(found(s), { total: 6, slotOk: 6, offsetOk: 1 }); // job 101 sits at the end and never moved
  assert.deepEqual(s.first, { total: 6, slotOk: 6, offsetOk: 1, moved: 5 });
  assert.match(summary(s)!, /6 of 6.*1 of 6 do, so 5/);
  const after = run(s, { type: "insert" });
  assert.equal(after.refused, 0);
  assert.equal(after.index.at(-1)!.slot, 1); // reuses the freed slot
  assert.equal(layout(after).gap, 540);
});

test("pages-and-slotted-layout: an update that grows moves the row, not its slot", () => {
  const s = run(init(), { type: "select", job: 103 }, { type: "update" });
  assert.equal(s.slots[2]!.off, 92);
  assert.equal(layout(s).holeBytes, 600);
  assert.deepEqual(found(s), { total: 7, slotOk: 7, offsetOk: 6 });
  assert.equal(readByOffset(s, s.index[2]).read, "stale");
});

test("pages-and-slotted-layout: rows never overlap and bytes always add up", () => {
  let s = init();
  const script: Action[] = [{ type: "delete" }, { type: "compact" }, { type: "insert" }, { type: "select", job: 105 }, { type: "delete" }, { type: "compact" }, { type: "select", job: 101 }, { type: "update" }, { type: "insert" }, { type: "compact" }, { type: "insert" }];
  for (const a of script) {
    s = step(s, a);
    const l = layout(s);
    assert.equal(l.lower + l.free + used(s), PAGE);
    const rows = s.slots.filter((r) => r !== null).sort((x, y) => x!.off - y!.off);
    rows.forEach((r, i) => assert.ok(i === 0 || rows[i - 1]!.off + rows[i - 1]!.len <= r!.off));
    assert.equal(found(s).slotOk, s.index.length);
  }
});

test("pages-and-slotted-layout: compacting without holes changes nothing; the guess locks; reset", () => {
  let s = run(init(), { type: "compact" });
  assert.equal(s.first, null);
  assert.equal(s.compactions, 0);
  s = run(s, { type: "delete" }, { type: "compact" }, { type: "guess", guess: "both" });
  assert.equal(s.guess, null);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
