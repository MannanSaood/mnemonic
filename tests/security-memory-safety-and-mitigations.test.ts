import { test } from "node:test";
import assert from "node:assert/strict";
import { challengeDone, copy, init, step, sweep, type Defence, type On } from "../src/playgrounds/security-memory-safety-and-mitigations/model.ts";

const on = (...d: Defence[]): On => ({ bounds: d.includes("bounds"), guard: d.includes("guard"), noexec: d.includes("noexec"), random: d.includes("random") });

test("memory safety: the neighbour changes in silence although three defences are on", () => {
  const r = copy(10, on("guard", "noexec", "random"));
  assert.equal(r.end, "changed");
  assert.deepEqual(r.hit, ["limit"]);
});

test("memory safety: each later defence acts where it should", () => {
  assert.equal(copy(16, on("guard", "noexec", "random")).end, "stopped");
  assert.equal(copy(20, on("noexec", "random")).end, "crash");
  assert.equal(copy(20, on("noexec")).end, "taken", "existing code can still be reused");
  assert.equal(copy(20, on()).end, "taken");
  assert.equal(copy(8, on()).end, "fine");
});

test("memory safety: only the bounds check keeps every length harmless", () => {
  assert.ok(sweep(on("bounds")).every((e) => e === "fine" || e === "refused"));
  assert.ok(sweep(on("guard", "noexec", "random")).includes("changed"));
});

test("memory safety: challenges, live updates and reset", () => {
  let s = step(init(), { type: "length", n: 10 });
  assert.equal(s.result, null, "nothing runs before the first copy");
  s = step(step(s, { type: "predict", value: "on" }), { type: "copy" });
  assert.ok(challengeDone(s, "quiet") && !challengeDone(s, "only"));
  for (const defence of ["guard", "noexec", "random", "bounds"] as const) s = step(s, { type: "toggle", defence });
  assert.equal(s.result!.end, "refused");
  assert.ok(challengeDone(s, "only"));
  assert.deepEqual(step(s, { type: "reset" }), init());
});
