import { test } from "node:test";
import assert from "node:assert/strict";
import { TARGET, gains, init, measure, step, total, visit, type Action, type State } from "../src/playgrounds/web-platform-loading-performance/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);

test("loading-performance: the four parts are never negative", () => {
  for (const q of [0.1, 0.5, 0.95]) {
    const p = visit(q, "phones", ["html", "small"]);
    assert.ok(Object.values(p).every((n) => n >= 0) && total(p) > 0);
  }
});

test("loading-performance: naming the photo beats a smaller photo", () => {
  for (const crowd of ["office", "mixed", "phones"] as const) {
    const g = gains(crowd);
    assert.ok(g.html > g.small, crowd);
    assert.equal(g.lazy, 0, "while the script adds the photo, lazy changes nothing");
  }
});

test("loading-performance: the numbers in the lesson", () => {
  const base = measure("mixed", []);
  assert.equal((base.lcp / 1000).toFixed(1), "3.4");
  assert.ok(base.parts.server + base.parts.found > base.lcp / 2);
  assert.equal((measure("mixed", ["small"]).lcp / 1000).toFixed(1), "2.9");
  assert.equal((measure("mixed", ["html", "priority", "defer"]).lcp / 1000).toFixed(1), "2.3");
});

test("loading-performance: lazy loading makes the photo in the HTML slower", () => {
  assert.ok(measure("mixed", ["html", "lazy"]).lcp > measure("mixed", ["html"]).lcp);
  assert.ok(measure("mixed", ["html", "cdn"]).lcp < TARGET);
});

test("loading-performance: at most three changes, and a new crowd starts again", () => {
  let s = run(init(), ...(["small", "html", "cdn", "defer"] as const).map((fix) => ({ type: "fix", fix }) as const));
  assert.equal(s.on.length, 3);
  s = run(s, { type: "measure" }, { type: "measure" });
  assert.equal(s.runs.length, 1);
  assert.equal(run(s, { type: "crowd", crowd: "office" }).runs.length, 0);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
