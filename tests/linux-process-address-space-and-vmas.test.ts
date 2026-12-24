import { test } from "node:test";
import assert from "node:assert/strict";
import { CRASHES, GB, LIMIT_KB, MAX_BUFFERS, access, find, fmt, init, rss, rssAnon, step, vsz, type Action, type State } from "../src/playgrounds/linux-process-address-space-and-vmas/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("address space: mapping 40 GB adds 40 GB of VSZ and no RSS", () => {
  const a = init(), b = run(a, { type: "map" });
  assert.equal(vsz(b) - vsz(a), 40 * GB);
  assert.equal(rss(b), rss(a));
  assert.equal(fmt(vsz(a)), "1.0 GB");
  assert.equal(fmt(vsz(b)), "41.0 GB");
  assert.equal(step(b, { type: "map" }), b);
});

test("address space: lookups cost one page each, and count as file memory", () => {
  const b = run(init(), { type: "map" }), c = run(b, { type: "lookup" });
  assert.equal(rss(c) - rss(b), 4000);
  assert.equal(rssAnon(c), rssAnon(b));
});

test("address space: malloc is free, writing costs, and the RssAnon guard catches a real leak", () => {
  let s = run(init(), ...Array(5).fill({ type: "reserve" }));
  assert.equal(rss(s), rss(init()));
  assert.ok(vsz(s) > LIMIT_KB, "a VSZ guard would already restart");
  assert.ok(rssAnon(s) < LIMIT_KB);
  s = run(s, ...Array(4).fill({ type: "fill" }));
  assert.ok(rssAnon(s) > LIMIT_KB);
  assert.equal(run(s, { type: "fill" }, { type: "fill" }).regions.find((r) => r.id === "buffers")!.touched, MAX_BUFFERS * GB);
});

test("address space: rows never overlap and stay sorted", () => {
  const s = run(init(), { type: "map" }, ...Array(6).fill({ type: "reserve" }));
  for (let i = 1; i < s.regions.length; i++) assert.ok(s.regions[i - 1].end <= s.regions[i].start);
});

test("address space: each crash is explained by the list, whatever else is mapped", () => {
  for (const before of [[], [{ type: "map" }], Array(5).fill({ type: "reserve" })] as Action[][]) for (const c of CRASHES) {
    const s = run(init(), ...before, { type: "crash", id: c.id });
    assert.equal(find(s, c.addr)?.id ?? null, c.row);
    assert.equal(access(s, c.addr, c.access), c.code);
    const right = step(s, { type: "pick", row: c.row });
    assert.equal(right.answer!.right, true);
    assert.deepEqual(right.solved, [c.id]);
    assert.equal(step(s, { type: "pick", row: "heap" }).answer!.right, false);
  }
  assert.equal(access(init(), 0x55d0a5f00010, "write"), "ok");
});
