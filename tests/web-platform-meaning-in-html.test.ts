import { test } from "node:test";
import assert from "node:assert/strict";
import { acts, init, possible, spoken, step, stops, type Action, type State } from "../src/playgrounds/web-platform-meaning-in-html/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("html: with divs only the email field is reachable", () => {
  const s = init();
  assert.deepEqual(stops(s), ["email"]);
  assert.deepEqual(possible(s), ["email"]);
  const after = run(s, { type: "did", job: "email", keys: true }, { type: "key", worked: false });
  assert.equal(after.best.boxes, 1);
  assert.equal(after.misses, 1);
  const mouse = run(init(), { type: "did", job: "email", keys: false }, { type: "did", job: "pay", keys: false });
  assert.equal(mouse.done.length, 2);
  assert.equal(mouse.best.boxes, null, "jobs done with the mouse do not count");
});

test("html: tabindex gives focus and no action", () => {
  const s = run(init(), { type: "kind", part: "pay", kind: "tab" });
  assert.deepEqual(stops(s), ["email", "pay"]);
  assert.equal(acts(s, "pay", "Enter"), null);
  assert.equal(acts(s, "pay", "Space"), null);
  assert.equal(possible(s).length, 1);
  assert.match(spoken(s, "pay"), /just text/);
});

test("html: real elements finish all four jobs, and Enter in the field submits", () => {
  let s = run(init(), { type: "allReal" });
  assert.equal(stops(s).length, 4);
  assert.equal(acts(s, "email", "Enter"), "pay");
  assert.equal(acts(s, "express", "Space"), "express");
  assert.equal(acts(s, "voucher", "Enter"), "voucher");
  for (const job of possible(s)) s = step(s, { type: "did", job, keys: true });
  assert.equal(s.best.real, 4);
  assert.equal(step(s, { type: "did", job: "pay", keys: true }), s, "a job counts once");
});

test("html: a label names the field, and a change starts the jobs again", () => {
  assert.match(spoken(init(), "email"), /without a name/);
  assert.equal(spoken(run(init(), { type: "label", on: true }), "email"), "Email, edit text");
  const s = run(init(), { type: "did", job: "email", keys: true }, { type: "kind", part: "pay", kind: "real" });
  assert.deepEqual(s.done, []);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
