import { test } from "node:test";
import assert from "node:assert/strict";
import { CASES, current, extraOpen, init, inside, letIn, next, path, solved, step, works, type State } from "../src/playgrounds/delivery-and-cloud-cloud-networks/model.ts";

test("ranges and the most exact route", () => {
  assert.ok(inside("10.0.3.30", "10.0.0.0/16")); assert.ok(!inside("10.1.4.40", "10.0.0.0/16")); assert.ok(inside("203.0.113.7", "0.0.0.0/0"));
  assert.equal(next([{ to: "0.0.0.0/0", via: "a" }, { to: "10.0.0.0/16", via: "local" }], "10.0.2.1")!.via, "local");
});
test("each case fails at first, and at the promised point", () => {
  assert.deepEqual(CASES.map((c) => path(c.net).find((h) => h.ok === false)!.point), ["back", "door", "there", "back", "there"]);
});
test("opening the report case to the world does not help", () => {
  const s = step(init(), { type: "fix", id: "world" });
  assert.equal(works(current(s)), false); assert.ok(s.wideTried); assert.equal(extraOpen(s), 2 ** 32);
});
test("only the best fix works, except in the app case, where the world also works", () => {
  for (const c of CASES) for (const f of c.fixes) assert.equal(works(f.apply(c.net)), f.id === c.best || (c.id === "app" && f.id === "world"), `${c.id}/${f.id}`);
  const app = CASES.find((c) => c.id === "app")!;
  assert.equal(letIn(app.fixes.find((f) => f.id === "app")!.apply(app.net)) - letIn(app.net), 256);
});
test("all best fixes solve five cases with a small opening", () => {
  let s: State = init();
  CASES.forEach((c, i) => { s = step(step(s, { type: "case", value: i }), { type: "fix", id: c.best }); });
  assert.equal(solved(s), 5); assert.ok(extraOpen(s) <= 512);
});
