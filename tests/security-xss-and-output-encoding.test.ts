import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ENCODERS, FILTERS, PLACES, PROBES, RIGHT, cell, goals, init, parse, rows, score, step,
  type Action, type Filter, type Place, type State,
} from "../src/playgrounds/security-xss-and-output-encoding/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const T = Object.fromEntries(PROBES.map((p) => [p.id, p.text]));
const at = (s: State, place: Place, id: string) => cell(s, place, T[id]).verdict;
const filter = (value: Filter): Action => ({ type: "filter", value });
const right: Action[] = PLACES.map((p) => ({ type: "encoder", place: p.id, value: RIGHT[p.id] }));

test("xss: with no cleaning, each hostile text is code in some places and a name in others", () => {
  const s = init();
  assert.deepEqual(PLACES.map((p) => at(s, p.id, "tag")), ["runs", "right", "right", "right"]);
  assert.equal(at(s, "text", "quote"), "right");
  assert.equal(at(s, "attr", "quote"), "runs");
  assert.equal(at(s, "text", "string"), "right");
  assert.equal(at(s, "script", "string"), "runs");
  // The same text breaks the attribute without running anything, and the other way round.
  assert.equal(at(s, "attr", "string"), "broken");
  assert.equal(at(s, "script", "quote"), "broken");
  assert.deepEqual(PLACES.map((p) => at(s, p.id, "scheme")), ["right", "right", "right", "runs"]);
});

test("xss: no single filter gets every place right (the predict answer)", () => {
  for (const f of Object.keys(FILTERS) as Filter[]) {
    const r = score(step(init(), filter(f)));
    assert.ok(r.right < r.of, f);
    assert.ok(r.runs > 0, `${f} lets something run`);
  }
});

test("xss: the script address passes every filter unchanged", () => {
  for (const f of Object.values(FILTERS)) assert.equal(f(T.scheme), T.scheme);
});

test("xss: looking at the script address behind a filter meets its challenge", () => {
  const look: Action = { type: "look", probe: "scheme", place: "link" };
  assert.equal(goals(step(init(), look)).scheme, false);
  assert.equal(goals(run(init(), filter("remove"), look)).scheme, true);
});

test("xss: HTML escaping at save time garbles the script and leaves the link open", () => {
  const s = step(init(), filter("html"));
  assert.equal(at(s, "text", "name"), "right");
  assert.equal(at(s, "script", "name"), "garbled");
  assert.equal(at(s, "link", "scheme"), "runs");
});

test("xss: one encoder for each place gets all 24 right", () => {
  const s = run(init(), { type: "mode", value: "print" }, ...right);
  assert.deepEqual(score(s), { right: 24, runs: 0, of: 24 });
  assert.equal(goals(s).all, true);
  assert.equal(goals(s).mismatch, false);
});

test("xss: the right encoder in the wrong place is a hole", () => {
  // A backslash does not escape a quote in HTML.
  let s = run(init(), { type: "mode", value: "print" }, { type: "encoder", place: "attr", value: "js" });
  assert.equal(at(s, "attr", "quote"), "runs");
  assert.equal(goals(s).mismatch, true);
  s = run(init(), { type: "mode", value: "print" }, { type: "encoder", place: "link", value: "html" });
  assert.equal(at(s, "link", "scheme"), "runs");
});

test("xss: the parsers follow the browser's rules at the edges", () => {
  assert.equal(parse("text", "I <3 you", "I <3 you").verdict, "right");
  assert.equal(parse("text", "<b>hi</b>", "<b>hi</b>").verdict, "broken");
  assert.equal(parse("script", "Acme\\", "Acme\\").verdict, "broken");
  assert.equal(parse("script", "</script><img onerror=mark()>", "").verdict, "runs");
  assert.equal(parse("link", " java\tscript:mark()", "x").verdict, "runs");
  // Entities are decoded before the browser looks at the scheme.
  assert.equal(parse("attr", ENCODERS.html(`a"b'c&d<e>`), `a"b'c&d<e>`).verdict, "right");
  for (const t of ['\\', '"\\"', "</script>", "a\nb", "\u2028"]) assert.equal(parse("script", ENCODERS.js(t), t).verdict, "right", JSON.stringify(t));
});

test("xss: a web address is linked, anything else is dropped", () => {
  assert.equal(ENCODERS.web(T.scheme), null);
  assert.equal(ENCODERS.web("JavaScript:mark()"), null);
  assert.equal(cell(run(init(), { type: "mode", value: "print" }, ...right), "link", T.site).seen, T.site);
});

test("xss: own text adds a row, and clearing it removes the row", () => {
  let s = step(init(), { type: "own", value: "O'Brien" });
  assert.deepEqual([rows(s).length, s.probe], [7, "own"]);
  s = step(s, { type: "own", value: "" });
  assert.deepEqual([rows(s).length, s.probe], [6, "tag"]);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
