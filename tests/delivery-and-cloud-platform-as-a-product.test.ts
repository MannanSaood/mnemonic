import { test } from "node:test";
import assert from "node:assert/strict";
import { best, DAY, hours, init, now, savedPerYear, specialHours, step, THINGS, weeks, type State, type ThingId } from "../src/playgrounds/delivery-and-cloud-platform-as-a-product/model.ts";

const build = (...ids: ThingId[]): State => ids.reduce((s, id) => step(s, { type: "build", id }), init());

test("the start is about eight days, and most of it is waiting", () => {
  assert.equal(hours(init()), 65); assert.equal(Math.round(hours(init()) / DAY), 8);
});
test("databases without a ticket help the most, the portal the least for its price", () => {
  const h = Object.fromEntries(THINGS.map((t) => [t.id, 65 - hours(build(t.id))]));
  assert.equal(Math.max(...Object.values(h)), h.database); assert.equal(h.portal, 6); assert.equal(h.database, 24.5);
  const perWeek = THINGS.map((t) => h[t.id] / t.weeks);
  assert.equal(Math.min(...perWeek), h.portal / 10);
});
test("the best three are the database, the template and the page", () => {
  assert.deepEqual([...best(init())].sort(), ["database", "page", "template"]);
  assert.equal(hours(build("database", "template", "page")), 17.5); assert.equal(weeks(build("database", "template", "page")), 6);
});
test("only three things fit, and one can be taken back", () => {
  const s = build("database", "template", "page", "rules");
  assert.equal(s.built.length, 3); assert.equal(step(s, { type: "build", id: "page" }).built.length, 2);
});
test("without a way out the special team loses everything", () => {
  const s = build("database", "template", "page"), closed = step(s, { type: "wayOut", on: false });
  assert.equal(specialHours(s), 42); assert.equal(specialHours(closed), 65); assert.ok(savedPerYear(closed) < savedPerYear(s));
});
test("a thing never makes a step slower, and odd input stays harmless", () => {
  const s = step(build("page"), { type: "time", id: "find", key: "work", value: 0.5 });
  assert.equal(now(s, "find").work, 0.5);
  assert.equal(step(s, { type: "time", id: "find", key: "wait", value: NaN }).times.find.wait, 0);
  assert.equal(step(init(), { type: "number", key: "services", value: 1 }).special, 1);
});
