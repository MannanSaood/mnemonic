import { test } from "node:test";
import assert from "node:assert/strict";
import { CALL_LIMIT, PRESETS, canWrap, cursor, deepest, explain, init, lex, openCalls, openPath, parse, step, wrap, type Action, type State } from "../src/playgrounds/compilers-recursive-descent-parsing/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const NESTED = PRESETS[1].src;

test("rd: at every moment the open calls are the open path of the tree", () => {
  for (const src of [...PRESETS.map((p) => p.src), wrap(wrap(NESTED)), NESTED.slice(0, -1), "when cpu"])
    for (const lr of [false, true]) {
      const p = parse(src, lr);
      for (let i = 0; i <= p.events.length; i++) assert.deepEqual(openCalls(p.events, i).map((c) => c.id), openPath(p, i), `${src} @${i}`);
    }
});

test("rd: five calls are open when the parser is about to read page (the prediction)", () => {
  const p = parse(NESTED);
  const s = run(init(), { type: "to", token: p.tokens.findIndex((t) => t.text === "page") });
  assert.deepEqual(openCalls(p.events, s.shown).map((c) => c.fn), ["rule", "block", "step", "block", "step"]);
  assert.equal(p.tokens[cursor(p.events, s.shown)].text, "page");
  assert.equal(s.sawPage, true);
});

test("rd: good rules parse, every token is taken once and every call returns", () => {
  for (const { src } of PRESETS) {
    const p = parse(src);
    assert.equal(p.error, null);
    assert.deepEqual(p.events.filter((e) => e.type === "take").map((e) => e.at), p.tokens.slice(0, -1).map((_, i) => i));
    assert.deepEqual(openCalls(p.events, p.events.length), []);
  }
});

test("rd: each extra if adds two open calls", () => {
  const d0 = deepest(parse(NESTED).events), d1 = deepest(parse(wrap(NESTED)).events), d2 = deepest(parse(wrap(wrap(NESTED))).events);
  assert.deepEqual([d0, d1, d2], [5, 7, 9]);
  const s = run(init(), { type: "wrap" }, { type: "wrap" }, { type: "run" });
  assert.equal(s.goals.deep, true);
  assert.equal(s.best, 9);
  let src = NESTED;
  for (let i = 0; i < 20 && canWrap(src); i++) src = wrap(src);
  assert.equal(parse(src).error, null);
  assert.ok(deepest(parse(src).events) < CALL_LIMIT);
});

test("rd: a missing } is reported by the block that was left open", () => {
  const s = run(init(), { type: "unclose" }, { type: "run" });
  const p = parse(s.src);
  assert.equal(p.error, "1:16: the { opened here is never closed");
  assert.deepEqual(openCalls(p.events, s.shown).map((c) => c.fn), ["rule", "block"]);
  assert.equal(s.goals.unclosed, true);
});

test("rd: left recursion opens calls without reading a token", () => {
  const s = run(init(), { type: "leftRecursive" }, { type: "run" });
  const p = parse(s.src, true);
  assert.equal(p.overflow, true);
  assert.equal(p.events.filter((e) => e.type === "take").length, 1); // only "when"
  assert.equal(openCalls(p.events, s.shown).length, CALL_LIMIT);
  assert.equal(s.goals.loop, true);
  assert.equal(s.best, 0);
  assert.match(explain(p.events.at(-1)!, p), /still cpu/);
});

test("rd: errors carry a position", () => {
  assert.equal(parse('when cpu > 0.9 { paeg "x" }').error, "1:18: expected page, notify or if, got paeg");
  assert.equal(parse("when cpu 0.9 { }").error, "1:10: expected a comparison, got 0.9");
  assert.equal(parse("when cpu >\n").error, "2:1: expected a value, got the end of the rule");
  assert.equal(parse('when cpu > 1 { page oncall }').error, "1:21: expected a quoted name, got oncall");
  assert.equal(parse('when "when" > 1 { }').error, '1:6: expected a metric name, got "when"');
  assert.equal(parse("").error, "1:1: expected when, got the end of the rule");
  assert.equal(lex('page "open')[1].kind, "bad");
});

test("rd: stepping, back, editing and reset", () => {
  let s = run(init(), { type: "step" }, { type: "step" }, { type: "back" });
  assert.equal(s.shown, 1);
  s = run(s, { type: "edit", src: "when" });
  assert.equal(s.shown, 0);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
