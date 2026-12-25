import { test } from "node:test";
import assert from "node:assert/strict";
import { init, jobs, path, risk, step, type Ability } from "../src/playgrounds/ai-engineering-prompt-injection/model.ts";

test("prompt injection: a warning that holds 95% lets one of 50 through with 92%", () => {
  const s = step(init(), { type: "run" });
  assert.equal(Math.round(risk(s) * 100), 92);
  assert.equal(risk({ ...s, warning: false }), 1);
});

test("prompt injection: taking away sending alone leaves the picture", () => {
  const s = step(step(init(), { type: "run" }), { type: "toggle", id: "send" });
  assert.deepEqual(path(s.can).out, ["images"]);
  assert.ok(path(s.can).open);
});

test("prompt injection: closing both ways out keeps three jobs", () => {
  let s = step(init(), { type: "toggle", id: "send" });
  s = step(s, { type: "toggle", id: "images" });
  assert.equal(risk(s), 0);
  assert.equal(jobs(s.can).length, 3);
});

test("prompt injection: any missing ability closes the leak, files cost more work", () => {
  const all: Ability[] = ["mail", "files", "send", "images"];
  assert.ok(!path(all.filter((a) => a !== "files")).open && !path(all.filter((a) => a !== "mail")).open);
  assert.ok(jobs(["mail", "send", "images"]).length < jobs(["mail", "files"]).length);
});

test("prompt injection: opening links brings strangers in and data out", () => {
  assert.ok(path(["files", "web"]).open);
  assert.equal(step(init(), { type: "num", name: "holds", value: 100 }).holds, 99.9);
});
