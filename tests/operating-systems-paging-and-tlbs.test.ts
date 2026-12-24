import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BIG, ENTRIES, CHECKS, access, batch, init, reach, result, step, walks,
  type Action, type State,
} from "../src/playgrounds/operating-systems-paging-and-tlbs/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);

test("a table inside the TLB reach needs one walk per page", () => {
  const s = run(init(), { type: "run" });
  assert.equal(s.done.length, CHECKS);
  assert.equal(walks(s), 4);
});

test("the big table in sign-in order needs more than 30 walks for the same checks", () => {
  const s = run(init(), { type: "set", setup: { size: "big" } }, { type: "run" });
  assert.ok(result(s, BIG)! > 30, String(result(s, BIG)));
  assert.equal(new Set(batch("big", "signin").map((a) => a >> 12)).size, 16);
});

test("sorting brings it down to one walk per page, and bigger pages to one per big page", () => {
  const sorted = run(init(), { type: "set", setup: { size: "big", order: "sorted" } }, { type: "run" });
  assert.equal(walks(sorted), 16);
  const pages = run(init(), { type: "set", setup: { size: "big", page: "16" } }, { type: "run" });
  assert.equal(walks(pages), 4);
  assert.equal(reach("16"), 64);
  assert.deepEqual([...batch("big", "signin")].sort((a, b) => a - b), batch("big", "sorted"));
});

test("the TLB drops the least recently used page", () => {
  let s = run(init(), { type: "set", setup: { size: "big" } });
  for (const block of [0, 1, 2, 3, 0, 4]) s = run(s, { type: "touch", block });
  assert.equal(s.last!.evicted, 1);
  assert.deepEqual(s.tlb, [2, 3, 0, 4]);
  assert.equal(run(s, { type: "touch", block: 0 }).last!.hit, true);
  assert.equal(run(s, { type: "touch", block: 1 }).last!.hit, false);
});

test("page and offset rebuild the address, and the TLB never overflows", () => {
  let tlb: number[] = [];
  for (const va of batch("big", "signin")) {
    const r = access(tlb, va, "4");
    assert.equal(r.access.page * 4096 + r.access.offset, va);
    assert.ok(r.tlb.length <= ENTRIES);
    tlb = r.tlb;
  }
});

test("stepping one by one gives the same run, and touching by hand drops the batch", () => {
  let s = run(init(), { type: "set", setup: { size: "big" } });
  for (let i = 0; i < CHECKS; i++) s = run(s, { type: "next" });
  assert.equal(walks(s), result(run(s, { type: "run" }), BIG));
  const t = run(s, { type: "touch", block: 3 });
  assert.equal(t.done.length, 0);
  assert.equal(run(t, { type: "run" }).done.length, CHECKS);
  assert.deepEqual(run(t, { type: "reset" }), init());
});
