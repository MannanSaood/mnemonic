import { test } from "node:test";
import assert from "node:assert/strict";
import { init, release, step, type Settings } from "../src/playgrounds/web-platform-browser-caching/model.ts";

const base = init().settings;
const out = (c: Partial<Settings>) => Object.fromEntries(release({ ...base, ...c }).visits.map((v) => [v.who, v.outcome]));

test("browser-caching: old HTML and deleted files break the page", () => {
  assert.deepEqual(out({}), { ana: "broken", ben: "new", cem: "broken", dana: "new" });
});

test("browser-caching: no-cache for the HTML helps Ana, and not the open page", () => {
  assert.deepEqual(out({ html: "nocache" }), { ana: "new", ben: "new", cem: "broken", dana: "new" });
});

test("browser-caching: old files kept, nobody is broken and only changes are loaded", () => {
  const r = release({ ...base, html: "nocache", keepOld: true });
  assert.deepEqual([r.broken, r.visits[0].kb], [0, 4 + 300 + 80]);
  assert.equal(r.visits.find((v) => v.who === "cem")!.outcome, "old");
  assert.ok(release({ ...base, html: "nocache", keepOld: true, assets: "nostore" }).kb > r.kb);
});

test("browser-caching: a fixed name kept for a year gives old code to those who come back", () => {
  const o = out({ html: "nocache", names: "plain", keepOld: true });
  assert.deepEqual([o.ana, o.dana, o.ben], ["mixed", "mixed", "new"]);
  assert.equal(out({ html: "nocache", names: "plain", assets: "nocache" }).ana, "new");
});

test("browser-caching: runs are remembered and reset clears them", () => {
  let s = step(init(), { type: "predict", value: "broken" });
  s = step(step(s, { type: "release" }), { type: "set", change: { html: "nocache" } });
  s = step(s, { type: "release" });
  assert.deepEqual(s.runs.map((r) => r.broken), [2, 1]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
