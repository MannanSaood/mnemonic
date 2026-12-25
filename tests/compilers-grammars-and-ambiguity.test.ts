import { test } from "node:test";
import assert from "node:assert/strict";
import { GRAMMAR_IDS, MAX_OPS, PRESETS, answers, build, complete, init, legal, line, meant, pending, show, step, trees, value, valueOf, type Action, type Formula, type Op, type State } from "../src/playgrounds/compilers-grammars-and-ambiguity/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const js = (text: string) => Function(`return ${text}`)() as number;
const random = (n: number, seed: number): Formula => {
  let x = seed; const r = (k: number) => (x = (x * 1103515245 + 12345) % 2147483648) % k;
  return { nums: Array.from({ length: n + 1 }, () => 1 + r(30)), ops: Array.from({ length: n }, () => (["+", "-", "*"] as Op[])[r(3)]) };
};

test("grammars: one rule gives a Catalan number of trees, levels give exactly one", () => {
  for (const [n, count] of [[1, 1], [2, 2], [3, 5], [4, 14], [5, 42], [6, 132]])
    for (let seed = 1; seed < 6; seed++) {
      const f = random(n, seed * 7919);
      assert.equal(trees("one", f).length, count);
      assert.equal(trees("left", f).length, 1);
      assert.equal(trees("right", f).length, 1);
      assert.equal(meant(f), js(f.nums.map((v, i) => (i ? f.ops[i - 1] + v : v)).join("")));
      for (const t of trees("one", f)) assert.equal(value(t, f), js(show(t, f)));
      assert.ok(trees("one", f).some((t) => show(t, f) === show(trees("left", f)[0], f)), "the levels keep one of the old trees");
    }
});

test("grammars: 100 - 20 - 10 has two trees, 70 and 90 (the prediction)", () => {
  let s = run(init(), { type: "split", op: 1 }, { type: "split", op: 0 });
  assert.deepEqual(s.found, ["(100 - 20) - 10"]);
  assert.equal(s.sawBoth, false);
  s = run(s, { type: "again" }, { type: "split", op: 0 }, { type: "split", op: 1 });
  assert.deepEqual(s.found.map((t) => valueOf(t, s)), [70, 90]);
  assert.equal(s.sawBoth, true);
  assert.equal(s.goals.both, true);
});

test("grammars: two trees with one answer for plus only", () => {
  const f = PRESETS[2].f;
  assert.equal(trees("one", f).length, 2);
  assert.deepEqual(answers({ grammar: "one", f }), [130]);
});

test("grammars: two more operators give 14 trees", () => {
  const s = run(init(), { type: "add", op: "-" }, { type: "add", op: "-" }, { type: "all" });
  assert.equal(s.found.length, 14);
  assert.equal(s.goals.many, true);
  assert.deepEqual(answers(s).at(0), meant(s.f));
  assert.ok(answers(s).length > 2);
});

test("grammars: with levels each split has one legal operator, and others are refused", () => {
  let s = run(init(), { type: "grammar", id: "left" }, { type: "split", op: 0 });
  assert.match(s.refusal!, /right side must be a product/);
  assert.deepEqual(s.splits, []);
  s = run(s, { type: "split", op: 1 }, { type: "split", op: 0 });
  assert.equal(complete(s), true);
  assert.equal(valueOf(s.found[0], s), 70);
  assert.equal(s.goals.forced, true);
  assert.equal(s.goals.wrong, false);
  s = run(s, { type: "grammar", id: "right" }, { type: "split", op: 1 });
  assert.match(s.refusal!, /left side must be a product/);
  s = run(s, { type: "split", op: 0 }, { type: "split", op: 1 });
  assert.equal(valueOf(s.found[0], s), 90);
  assert.equal(s.goals.wrong, true);
  s = run(s, { type: "preset", index: 1 }, { type: "split", op: 1 });
  assert.match(s.refusal!, /leave a - inside a product/);
});

test("grammars: following legal splits always reaches exactly the trees of the grammar", () => {
  for (const g of GRAMMAR_IDS) for (let seed = 1; seed < 5; seed++) {
    const f = random(4, seed * 104729);
    const got = new Set<string>();
    const walk = (s: State) => {
      const p = pending(build(f, s.splits))[0];
      if (!p) { got.add(s.found.at(-1)!); return; }
      for (const op of legal(g, f, p)) walk(step({ ...s, found: [] }, { type: "split", op }));
    };
    walk({ ...init(), grammar: g, f });
    assert.deepEqual([...got].sort(), trees(g, f).map((t) => show(t, f)).sort());
  }
});

test("grammars: the derivation line and the length limit", () => {
  assert.equal(line("one", PRESETS[0].f, []), "expr");
  assert.equal(line("one", PRESETS[0].f, [1]), "expr - 10");
  assert.equal(line("left", PRESETS[1].f, [0]), "100 - product");
  let s = init();
  for (let i = 0; i < 9; i++) s = step(s, { type: "add", op: "*" });
  assert.equal(s.f.ops.length, MAX_OPS);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
