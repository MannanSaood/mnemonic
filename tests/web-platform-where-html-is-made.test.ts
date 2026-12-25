import { test } from "node:test";
import assert from "node:assert/strict";
import { PLACES, all, init, open, score, step } from "../src/playgrounds/web-platform-where-html-is-made/model.ts";

test("where-html-is-made: no single place fits all five pages", () => {
  for (const place of PLACES) assert.ok(score(all(place)).good < 5, place);
  assert.equal(score(all("browser")).good, 2);
});

test("where-html-is-made: a mixed plan fits all five", () => {
  const s = score({ help: "build", product: "kept", search: "server", orders: "server", mug: "browser" });
  assert.equal(s.good, 5);
  assert.ok(s.work < score(all("browser")).work);
});

test("where-html-is-made: a kept copy of a personal page is a leak", () => {
  assert.equal(open("orders", "kept").verdict, "bad");
  assert.match(open("orders", "kept").why, /next one/);
});

test("where-html-is-made: the server shows content earlier and reacts later than the browser", () => {
  const a = open("mug", "server"), b = open("mug", "browser");
  assert.ok(a.content < b.content && a.usable > b.usable);
});

test("where-html-is-made: a change hides the results until the shop is opened again", () => {
  let s = step(init(), { type: "open" });
  assert.equal(s.tries.length, 1);
  s = step(s, { type: "place", page: "help", place: "build" });
  assert.equal(s.seen, false);
  s = step(step(s, { type: "open" }), { type: "open" });
  assert.equal(s.tries.length, 2);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
