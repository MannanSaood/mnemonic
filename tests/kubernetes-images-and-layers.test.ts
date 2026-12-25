import { test } from "node:test";
import assert from "node:assert/strict";
import { LIGHT, imageMb, init, leak, step, visibleMb, type Action, type State } from "../src/playgrounds/kubernetes-images-and-layers/model.ts";

const act = (s: State, ...as: Action[]) => as.reduce(step, s);
const code: Action = { type: "commit", what: "code" }, deps: Action = { type: "commit", what: "deps" };
const down = (id: "source"): Action => ({ type: "move", step: id, by: 1 });
/** tools, package files, install, source, build */
const good: Action[] = [{ type: "split" }, down("source"), down("source"), down("source")];

test("scenario: with the source copied first, one line of code rebuilds and sends everything after it", () => {
  const s = act(init(), code);
  assert.deepEqual(s.last.layers.filter((l) => l.reused).map((l) => l.id), ["base"]);
  assert.equal(s.last.sent, 420);
  assert.ok(s.found.dragged);
});

test("scenario: package files first, source last: a code commit sends two small layers", () => {
  const s = act(init(), code, ...good, code);
  assert.deepEqual(s.order, ["tools", "manifest", "install", "source", "build"]);
  assert.deepEqual(s.last.layers.filter((l) => !l.reused).map((l) => l.id), ["source", "build"]);
  assert.equal(s.last.sent, 20);
  assert.ok(s.last.sent < LIGHT && s.found.light);
  assert.equal(s.firstCommit!.sent, 420);
  assert.equal(s.lastCommit!.sent, 20);
});

test("a new dependency still reuses what lies below the package files", () => {
  const s = act(init(), ...good, deps);
  assert.deepEqual(s.last.layers.filter((l) => l.reused).map((l) => l.id), ["base", "tools"]);
});

test("moving the source below the install without the package files breaks the build", () => {
  const s = act(init(), down("source"), down("source"));
  assert.ok(!s.last.ok && /package\.json/.test(s.last.error!));
  assert.equal(s.last.sent, 0);
  assert.ok(act(s, { type: "split" }).last.ok);
  assert.ok(!act(init(), { type: "move", step: "build", by: -1 }).last.ok);
});

test("scenario: clearing the cache in a later step hides 90 MB and saves nothing; in the same step it saves them", () => {
  const before = init().last;
  const later = act(init(), { type: "cache", mode: "later" });
  assert.equal(imageMb(later.last), imageMb(before));
  assert.equal(visibleMb(later.last), visibleMb(before) - 90);
  assert.ok(later.found.hidden);
  const same = act(init(), { type: "cache", mode: "same" });
  assert.equal(imageMb(same.last), imageMb(before) - 90);
  assert.equal(imageMb(same.last), visibleMb(same.last));
});

test("scenario: a deleted key is still in its layer; a mounted key is in none", () => {
  const s = act(init(), { type: "scan" });
  assert.equal(leak(s.last)!.id, "key");
  assert.ok(s.last.layers.some((l) => l.id === "rmkey"));
  assert.ok(!s.found.clean);
  const m = act(s, { type: "key", mode: "mounted" });
  assert.equal(m.scanned, false);
  assert.equal(leak(m.last), null);
  assert.ok(act(m, { type: "scan" }).found.clean);
});

test("bounds, purity, reset, and going back to an old Dockerfile is a cache hit", () => {
  const s = init(), copy = structuredClone(s);
  act(s, code, ...good, { type: "scan" });
  assert.deepEqual(s, copy);
  assert.equal(step(s, { type: "move", step: "source", by: -1 }), s);
  assert.deepEqual(act(s, code, { type: "reset" }), init());
  assert.equal(act(s, { type: "key", mode: "mounted" }, { type: "key", mode: "copied" }).last.rebuilt, 0);
  assert.equal(act(s, { type: "split" }, { type: "split" }).order.length, 5);
});
