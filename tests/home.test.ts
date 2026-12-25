import test from "node:test";
import assert from "node:assert/strict";
import { AREAS } from "../src/lib/areas.ts";
import { getTracks } from "../src/lib/content.ts";
import { PICTURES, fill, inside, rows } from "../src/lib/dots.ts";

test("every track is in exactly one area of the home page", () => {
  assert.deepEqual(AREAS.flatMap((a) => a.tracks).sort(), getTracks().map((t) => t.id).sort());
});
test("each picture holds exactly one dot per lesson, inside its lines and never twice in one place", () => {
  for (const p of PICTURES) for (const n of [669, 759, 1000]) {
    const pts = fill(p, n);
    assert.equal(pts.length, n, p.name);
    assert.ok(pts.every(([x, y]) => inside(p, x, y)), p.name);
    assert.equal(new Set(pts.map(String)).size, n, p.name);
  }
});
test("the dots of a topic stay inside their box on a narrow phone and on a desktop", () => {
  for (const [w, h] of [[216, 78], [280, 78]]) for (const n of [1, 76, 170]) {
    const pts = rows(n, w, h);
    assert.equal(pts.length, n);
    assert.ok(pts.every(([x, y]) => x > 0 && x < w && y > 0 && y < h), `${n} in ${w}`);
  }
});
