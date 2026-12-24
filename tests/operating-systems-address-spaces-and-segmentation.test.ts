import { test } from "node:test";
import assert from "node:assert/strict";
import {
  KINDS, MEM, OS, SCHEMES, free, holes, init, largest, step, translate, used, waste,
  type Action, type State,
} from "../src/playgrounds/operating-systems-address-spaces-and-segmentation/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const count = (s: State, k: "base" | "seg" | "page") => Object.keys(s.mem[k].procs).length;

test("segmentation: after the busy morning 20 KB is free in holes of 5, and the cache is refused", () => {
  const s = run(init(), { type: "script" });
  assert.equal(free(s.mem.seg), 20);
  assert.equal(largest(s.mem.seg), 5);
  assert.equal(count(s, "seg"), 4);
  const t = run(s, { type: "start", kind: "cache" });
  assert.equal(t.last!.got.seg, false);
  assert.equal(t.last!.got.page, true);
  assert.equal(t.stuck!.segFree, 20);
  assert.ok(t.stuck!.segFree >= used("cache"));
});

test("segmentation: compaction makes one hole and the cache then starts, at a copying cost", () => {
  const s = run(init(), { type: "script" }, { type: "start", kind: "cache" }, { type: "compact" });
  assert.equal(holes(s.mem.seg).length, 1);
  assert.equal(largest(s.mem.seg), 20);
  assert.equal(s.copied, 30);
  assert.equal(run(s, { type: "start", kind: "cache" }).last!.got.seg, true);
});

test("base and bounds: only three processes fit, and most of their space is unused", () => {
  const s = run(init(), { type: "start", kind: "cron" }, { type: "start", kind: "cron" }, { type: "start", kind: "cron" }, { type: "start", kind: "cron" });
  assert.equal(count(s, "base"), 3);
  assert.equal(waste(s.mem.base), 33);
  assert.equal(count(s, "seg"), 4);
  assert.equal(waste(s.mem.seg), 0);
});

test("paging: a start fails only when the free frames run out, and waste stays under a page per part", () => {
  let s = init();
  for (let i = 0; i < 12; i++) {
    const before = free(s.mem.page);
    s = run(s, { type: "start", kind: i % 2 ? "cron" : "api" });
    const need = i % 2 ? 6 : 10;
    assert.equal(s.last!.got.page, before >= need);
    if (i % 3 === 2) s = run(s, { type: "exit", pid: s.procs[0].pid });
  }
  for (const pieces of Object.values(s.mem.page.procs)) assert.ok(pieces.every((p) => p.waste < 2));
});

test("translation: base adds, the bound and the gaps fault", () => {
  const s = run(init(), { type: "start", kind: "api" }, { type: "start", kind: "api" });
  assert.equal(translate("base", s.mem.base.procs[2], 300).physical, (OS + 16) * 1024 + 300);
  assert.equal(translate("base", s.mem.base.procs[1], 16 * 1024).ok, false);
  const middle = 10 * 1024;
  assert.equal(translate("base", s.mem.base.procs[1], middle).ok, true);
  assert.equal(translate("seg", s.mem.seg.procs[1], middle).ok, false);
  assert.equal(translate("page", s.mem.page.procs[1], middle).ok, false);
  assert.equal(translate("seg", s.mem.seg.procs[1], 15 * 1024).ok, true);
});

test("memory: pieces never overlap and free plus used covers all of it", () => {
  let s = run(init(), { type: "script" }, { type: "start", kind: "cache" }, { type: "start", kind: "cron" }, { type: "compact" }, { type: "start", kind: "cache" });
  for (const k of SCHEMES) {
    const pieces = Object.values(s.mem[k].procs).flat().sort((a, b) => a.at - b.at);
    pieces.forEach((p, i) => { if (i) assert.ok(p.at >= pieces[i - 1].at + pieces[i - 1].size); });
    assert.equal(pieces.reduce((n, p) => n + p.size, 0) + free(s.mem[k]) + OS, MEM);
  }
  s = run(s, { type: "reset" });
  assert.equal(s.procs.length, 0);
  assert.equal(KINDS.cache.size.heap, 10);
});
