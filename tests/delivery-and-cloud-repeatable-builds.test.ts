import { test } from "node:test";
import assert from "node:assert/strict";
import { build, differing, init, step, total, type Action, type State } from "../src/playgrounds/delivery-and-cloud-repeatable-builds/model.ts";

const play = (...a: Action[]): State => a.reduce(step, init());
const ALL: Action = { type: "pin", value: { base: "digest", deps: "hash", tool: "fixed", date: "commit" } };

test("without pins four inputs move and the invoice changes", () => {
  const b = play({ type: "build" }).built!;
  assert.deepEqual(differing(b), ["Base image", "Package money", "Compiler", "Build date"]);
  assert.notEqual(b.monday.hash, b.friday.hash);
  assert.notEqual(total(b.monday), total(b.friday));
});

test("each pin removes exactly one difference", () => {
  const pins: Action[] = [{ type: "pin", value: { base: "digest" } }, { type: "pin", value: { deps: "exact" } }, { type: "pin", value: { tool: "fixed" } }, { type: "pin", value: { date: "commit" } }];
  let s = init();
  pins.forEach((p, i) => {
    s = step(step(s, p), { type: "build" });
    assert.equal(differing(s.built!).length, 3 - i);
  });
  assert.ok(s.seen.same);
});

test("an exact version does not notice a replaced file, a hash does", () => {
  const exact = play(ALL, { type: "pin", value: { deps: "exact" } }, { type: "swap" }, { type: "build" });
  assert.deepEqual(differing(exact.built!), ["Package money"]);
  const hash = play(ALL, { type: "swap" }, { type: "build" });
  assert.ok(hash.seen.stopped && hash.built!.friday.error);
  assert.equal(hash.built!.monday.error, null);
});

test("Monday is never affected by what happens on Wednesday", () => {
  const p = init().pins;
  assert.deepEqual(build("monday", p, true), build("monday", p, false));
});
