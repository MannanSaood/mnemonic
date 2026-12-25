import { test } from "node:test";
import assert from "node:assert/strict";
import { CLASSES, FACTS, START, init, modules, step, toKnow, uploadFacts, verdict, visible, webPage, whole, type Action, type State } from "../src/playgrounds/design-patterns-deep-modules/model.ts";

const go = (s: State, ...a: Action[]) => a.reduce(step, s);
const seam = (index: number): Action => ({ type: "seam", index });

test("deep modules: five small classes make a caller know 11 things", () => {
  assert.equal(START, 11);
  assert.equal(modules(init()).length, 6);
  assert.ok(CLASSES.every((c) => c.lines < 20));
});

test("deep modules: joining the five upload classes leaves two things and all the work", () => {
  const s = go(init(), { type: "joinUpload" });
  assert.equal(toKnow(s), 2);
  const [up] = modules(s);
  assert.equal(up.name, "Uploader");
  assert.equal(up.lines, 75);
  assert.equal(up.facts, 2);
});

test("deep modules: a join hides only what callers carried between the two", () => {
  assert.equal(toKnow(go(init(), seam(0))), START, "splitter and hasher share nothing");
  assert.equal(toKnow(go(init(), seam(1))), START - 2, "hasher and sender share two facts");
});

test("deep modules: adding the thumbnail to the uploader hides nothing and widens the interface", () => {
  const five = go(init(), { type: "joinUpload" }), six = go(five, seam(4));
  assert.equal(FACTS.filter((f) => visible(six, f)).length, FACTS.filter((f) => visible(five, f)).length);
  assert.equal(toKnow(six), 4);
  assert.match(verdict(six), /came along for nothing/);
});

test("deep modules: too small an interface leaves the web page out, and one option fixes it", () => {
  let s = go(init(), { type: "joinUpload" });
  assert.equal(webPage(s), "stuck");
  s = go(s, { type: "option", id: "progress" });
  assert.equal(webPage(s), "ok");
  assert.equal(toKnow(s), 3);
  assert.match(verdict(s), /nothing else/);
  s = go(s, { type: "option", id: "partSize" }, { type: "option", id: "tries" });
  assert.equal(toKnow(s), 5);
  assert.match(verdict(s), /Two settings/);
});

test("deep modules: options need one module to live in, and come back off", () => {
  assert.deepEqual(go(init(), { type: "option", id: "tries" }), init());
  const s = go(init(), { type: "joinUpload" }, { type: "option", id: "tries" }, { type: "option", id: "tries" });
  assert.equal(toKnow(s), 2);
  assert.ok(whole(s));
  const split = go(s, { type: "option", id: "tries" }, seam(2));
  assert.equal(uploadFacts(split).some((f) => /how often/.test(f.text)), false);
});

test("deep modules: a seam toggles, a bad index is ignored, reset starts over", () => {
  const s = go(init(), seam(1), seam(1));
  assert.deepEqual(s.joined, init().joined);
  assert.equal(go(s, seam(9)), s);
  assert.deepEqual(go(s, { type: "joinUpload" }, { type: "reset" }), init());
});
