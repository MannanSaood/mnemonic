import { test } from "node:test";
import assert from "node:assert/strict";
import { build, dayMinutes, init, step, type Setup } from "../src/playgrounds/delivery-and-cloud-building-images-fast/model.ts";

const S = (p: Partial<Setup> = {}): Setup => ({ order: "list", machine: "stays", store: "none", folder: false, ...p });
const sec = (p: Partial<Setup>, c: "code" | "package" | "nothing") => build(S(p), c).seconds;

test("a good order on a fresh machine reuses nothing", () => {
  assert.equal(sec({}, "code"), 126);
  assert.equal(sec({ machine: "fresh" }, "code"), 226);
  assert.ok(build(S({ machine: "fresh" }), "code").lines.every((l) => l.status !== "hit"));
});

test("storing the result only does not save the install, storing all stages does", () => {
  assert.equal(sec({ machine: "fresh", store: "min" }, "code"), 229);
  assert.equal(sec({ machine: "fresh", store: "max" }, "code"), 147);
  assert.ok(sec({ machine: "fresh", store: "min" }, "nothing") < 5);
});

test("only a cache folder on a machine that stays makes a package change cheap", () => {
  assert.equal(sec({}, "package"), 216);
  assert.equal(sec({ folder: true }, "package"), 44);
  assert.equal(sec({ machine: "fresh", folder: true }, "package"), 226);
});

test("the trap: the step is a hit and its packages are missing", () => {
  const b = build(S({ machine: "fresh", store: "max", folder: true }), "code");
  assert.ok(b.trap);
  assert.equal(b.lines.find((l) => l.name === "install packages")!.status, "hit");
  assert.ok(b.seconds > 226);
  assert.ok(step({ ...init(), setup: S({ machine: "fresh", store: "max", folder: true }) }, { type: "build", change: "code" }).seen.trap);
});

test("copying everything first makes an edit install again", () => {
  assert.equal(sec({ order: "all" }, "code"), 216);
  assert.ok(dayMinutes(S({ order: "all" })) > dayMinutes(S()));
});
