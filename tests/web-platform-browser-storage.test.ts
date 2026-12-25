import { test } from "node:test";
import assert from "node:assert/strict";
import { MISHAPS, init, solved, step, type Action, type State } from "../src/playgrounds/web-platform-browser-storage/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const all: Action[] = [{ type: "save" }, ...MISHAPS.map((what) => ({ type: "mishap", what }) as const)];

test("browser-storage: with everything in localStorage the photos do not fit", () => {
  const s = run(init(), { type: "save" });
  assert.deepEqual(s.refused.map((r) => r.item), ["photos"]);
  assert.equal(s.saved!.length, 5);
});

test("browser-storage: a script reads the login unless it is an HttpOnly cookie", () => {
  let s = run(init(), ...all);
  assert.deepEqual(s.results.script!.map((l) => l.item), ["login"]);
  s = run(s, { type: "home", item: "login", home: "cookie" }, ...all);
  assert.deepEqual(s.results.script, []);
});

test("browser-storage: a full disk takes the report until it is on the server", () => {
  const idb: Action[] = [{ type: "home", item: "text", home: "idb" }, { type: "home", item: "photos", home: "idb" }];
  let s = run(init(), ...idb, ...all);
  assert.deepEqual(s.results.disk!.map((l) => l.item), ["text", "photos"]);
  s = run(s, { type: "send" }, ...all);
  assert.deepEqual(s.results.disk, []);
});

test("browser-storage: a variable is gone after a reload and unknown to a second tab", () => {
  const s = run(init(), { type: "home", item: "login", home: "memory" }, ...all);
  assert.equal(s.results.reload![0].item, "login");
  assert.ok(s.results.tab!.some((l) => l.item === "login"));
});

test("browser-storage: one good setting survives everything", () => {
  const s = run(init(), { type: "home", item: "login", home: "cookie" }, { type: "home", item: "photos", home: "idb" }, { type: "home", item: "text", home: "idb" },
    { type: "home", item: "parts", home: "idb" }, { type: "home", item: "filter", home: "session" }, { type: "send" }, ...all);
  assert.equal(solved(s), true);
  assert.equal(solved(run(init(), ...all)), false);
  assert.equal(run(init(), { type: "home", item: "text", home: "cookie" }, { type: "save" }).refused[0].item, "text");
  assert.deepEqual(run(s, { type: "reset" }), init());
});
