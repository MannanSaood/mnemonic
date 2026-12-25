import { test } from "node:test";
import assert from "node:assert/strict";
import { START, best, init, revealed, run, step, type Setup } from "../src/playgrounds/linux-ebpf-fundamentals/model.ts";

const s = (p: Partial<Setup>): Setup => ({ ...START, ...p });

test("ebpf fundamentals: where the call begins, failures cannot be told apart", () => {
  const r = run(s({ hook: "enter" }));
  assert.equal(r.rows[0].name, "nginx");
  assert.equal(r.found, false);
});

test("ebpf fundamentals: where it ends, the culprit is on top", () => {
  const r = run(s({ hook: "exit" }));
  assert.deepEqual(r.rows, [{ name: "cron-sync", n: 30_000 }, { name: "php-fpm", n: 13_000 }]);
  assert.ok(r.found);
});

test("ebpf fundamentals: an unchecked pointer is refused, and nothing runs", () => {
  const r = run(s({ hook: "exit", check: false }));
  assert.ok(!r.loads && r.rows.length === 0);
  assert.ok(run(s({ hook: "exit", check: false, out: "lines" })).loads); // no lookup, no pointer
});

test("ebpf fundamentals: a line for each event means 4,300 a second", () => {
  assert.equal(run(s({ hook: "exit", out: "lines" })).read, 43_000);
  assert.equal(run(s({ hook: "exit", out: "map" })).read, 2);
  assert.ok(best(s({ hook: "exit" })) && !best(s({ hook: "exit", out: "lines" })));
});

test("ebpf fundamentals: playing the scenarios", () => {
  let st = step(init(), { type: "guess", value: "exit" });
  assert.ok(!revealed(st));
  st = step(st, { type: "run" });
  assert.ok(revealed(st) && st.ran);
  assert.ok(!step(st, { type: "set", value: { hook: "exit" } }).ran);
});
