import { test } from "node:test";
import assert from "node:assert/strict";
import { CHANGES, JOBS, code, done, files, gettersDesign, hiddenDesign, init, step, total, touched, type Action, type State } from "../src/playgrounds/code-craft-abstraction-and-information-hiding/model.ts";

const go = (s: State, ...a: Action[]) => a.reduce(step, s);
const spread = (s: Parameters<typeof touched>[1]) => CHANGES.map((c) => touched(c.id, s).length);
const hideAll: Action[] = JOBS.map((job) => ({ type: "face", job, value: "job" }));

test("information hiding: with getters, a new provider reaches all seven callers and not the class", () => {
  const t = touched("provider", init());
  assert.equal(t.length, 7);
  assert.ok(!t.includes("attachment"));
});

test("information hiding: spread per change in each design", () => {
  assert.deepEqual(spread(gettersDesign(false)), [3, 7, 1, 2, 1]);
  assert.deepEqual(spread(hiddenDesign(false)), [1, 1, 1, 1, 2]);
  assert.deepEqual(spread({ ...gettersDesign(false), parts: "fields" }), [3, 7, 8, 2, 1]);
});

test("information hiding: a getter differs from a field for one change only", () => {
  const g = spread(gettersDesign(false)), f = spread({ ...gettersDesign(false), parts: "fields" });
  assert.deepEqual(CHANGES.filter((_, i) => g[i] !== f[i]).map((c) => c.id), ["derived"]);
});

test("information hiding: guided run, all five changes and then the jobs move inside", () => {
  let s = go(init(), { type: "apply", change: "provider" }, { type: "applyAll" });
  assert.ok(done(s));
  assert.equal(total(s.applied, s), 14);
  s = go(s, { type: "face", job: "link", value: "job" });
  assert.equal(total(s.applied, s), 11);
  s = go(s, ...hideAll);
  assert.equal(total(s.applied, s), 6);
});

test("information hiding: more callers cost the getters and not the hidden design", () => {
  const ids = CHANGES.map((c) => c.id);
  assert.equal(total(ids, gettersDesign(true)), 19);
  assert.equal(total(ids, hiddenDesign(true)), 6);
});

test("information hiding: a new need costs more when the class makes the links", () => {
  assert.deepEqual(touched("preview", gettersDesign(false)), ["email"]);
  assert.deepEqual(touched("preview", hiddenDesign(false)), ["attachment", "email"]);
});

test("information hiding: the code on screen matches the face of the class", () => {
  const s = init();
  assert.match(code(s, "web").join(), /getBucket\(\).*getKey\(\)/);
  const h = go(s, ...hideAll);
  assert.deepEqual(code(h, "web"), ["file.link()"]);
  for (const f of files(false).slice(1)) assert.doesNotMatch(code(h, f.id).join(), /bucket|key|s3/i);
  assert.doesNotMatch(code(h, "attachment").join(), /bucket/i);
  assert.match(code(go(s, { type: "parts", value: "fields" }), "scan").join(), /file\.bucket/);
});

test("information hiding: removing a file that is open falls back, and reset starts over", () => {
  const s = go(init(), { type: "more" }, { type: "open", file: "chat" }, { type: "more" });
  assert.equal(s.open, "web");
  assert.equal(go(s, { type: "open", file: "chat" }), s);
  assert.equal(go(s, { type: "pick", change: "expire" }), s);
  assert.deepEqual(go(s, { type: "applyAll" }, { type: "reset" }), init());
});
