import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BUDGET, N_MAX, PRESETS, attackText, backtrack, compile, estimate, growth, init, parse, runBoth, shownStates, simulate, spread, step,
  type Action, type State,
} from "../src/playgrounds/regex-to-automata/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const nfaOf = (pattern: string) => {
  const p = parse(pattern);
  assert.ok(p.ok, `pattern ${pattern} should parse`);
  return compile(p.ast);
};
const preset = (id: string) => PRESETS.find((p) => p.id === id)!;

/** Our subset maps directly onto JavaScript's own syntax, so JS RegExp is the reference answer. */
const reference = (pattern: string, text: string) => {
  const body = pattern.replace(/^\^/, "").replace(/(?<!\\)\$$/, "");
  return new RegExp(`^(?:${body})$`).test(text);
};

test("regex: both engines agree with a reference engine on hand-picked cases", () => {
  const cases: [string, string[]][] = [
    ["abc", ["abc", "ab", "abcd", ""]],
    ["a|b|", ["a", "b", "", "ab"]],
    ["(ab)*", ["", "ab", "abab", "aba"]],
    ["(a|bc)+d?", ["a", "bcad", "d", "abcbc"]],
    ["a.c", ["abc", "a\nc", "ac"]],
    ["\\w+@\\w+\\.\\w+", ["ops@example.com", "ops@example", "@x.y"]],
    ["\\d\\d?:\\d\\d", ["9:05", "12:30", "123:45"]],
    ["(a*)*b", ["aaab", "aaa", "b"]],
    ["(a?)*", ["", "aaa", "b"]],
    ["()", ["", "a"]],
    ["^(\\w+\\s?)+$", ["Ada Lovelace", "Ada  Lovelace", "Ada!"]],
    ["\\(\\)\\*", ["()*", "()"]],
  ];
  for (const [pattern, texts] of cases) {
    const nfa = nfaOf(pattern);
    for (const t of texts) {
      const want = reference(pattern, t);
      assert.equal(simulate(nfa, t).matched, want, `NFA ${pattern} on ${JSON.stringify(t)}`);
      assert.equal(backtrack(nfa, t).matched, want, `backtracker ${pattern} on ${JSON.stringify(t)}`);
    }
  }
});

test("regex: random patterns and inputs match the reference engine", () => {
  let seed = 42;
  const rnd = (k: number) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed % k; };
  const atoms = ["a", "b", ".", "\\d", "\\w", "1"];
  const gen = (depth: number): string => {
    const r = rnd(depth > 2 ? 2 : 6);
    if (r <= 1) return atoms[rnd(atoms.length)];
    if (r === 2) return gen(depth + 1) + gen(depth + 1);
    if (r === 3) return `(${gen(depth + 1)}|${gen(depth + 1)})`;
    if (r === 4) return `(${gen(depth + 1)})${["*", "+", "?"][rnd(3)]}`;
    return gen(depth + 1) + atoms[rnd(atoms.length)];
  };
  for (let i = 0; i < 400; i++) {
    const pattern = gen(0);
    const nfa = nfaOf(pattern);
    for (let j = 0; j < 6; j++) {
      const text = Array.from({ length: rnd(7) }, () => "ab1_!"[rnd(5)]).join("");
      const want = reference(pattern, text);
      assert.equal(simulate(nfa, text).matched, want, `NFA ${pattern} on ${text}`);
      const b = backtrack(nfa, text);
      assert.ok(!b.capped);
      assert.equal(b.matched, want, `backtracker ${pattern} on ${text}`);
    }
  }
});

test("regex: parse errors point at the problem; anchors are accepted", () => {
  const bad: [string, string, number][] = [
    ["(ab", "missing )", 0],
    ["ab)", "unmatched )", 2],
    ["*a", "needs something", 0],
    ["[a-z]+", "not in this playground", 0],
    ["a\\", "escapes nothing", 1],
    ["\\b", "not in this playground", 0],
  ];
  for (const [p, msg, at] of bad) {
    const r = parse(p);
    assert.equal(r.ok, false, p);
    if (!r.ok) { assert.ok(r.error.includes(msg), `${p}: ${r.error}`); assert.equal(r.at, at, p); }
  }
  const a = parse("^a+$");
  assert.ok(a.ok && a.anchors);
  assert.equal(runBoth("[x", "x"), null);
});

test("regex: Thompson's construction makes a few states per operator", () => {
  const nfa = nfaOf("^(\\w+\\s?)+$");
  // \w, \s, split for \w+, split for \s?, split for the outer +, and match
  assert.equal(nfa.states.length, 6);
  const shown = shownStates(nfa);
  assert.deepEqual(shown.map((i) => { const s = nfa.states[i]; return s.kind === "char" ? s.label : s.kind; }), ["\\w", "\\s", "match"]);
});

test("regex: on the crafted display name the backtracker doubles per character, the NFA adds a constant", () => {
  const p = preset("name");
  const nfa = nfaOf(p.pattern);
  const pts = growth(nfa, p.attack, 16);
  for (let k = 5; k < 15; k++) {
    const r = pts[k].bt / pts[k - 1].bt;
    assert.ok(r > 1.95 && r < 2.05, `backtracking ratio at n=${k + 1} was ${r}`);
    assert.equal(pts[k].nfa - pts[k - 1].nfa, 7, "the NFA pays the same per character");
  }
  const at10 = backtrack(nfa, attackText(p.attack, 10));
  assert.equal(at10.matched, false);
  assert.ok(at10.steps > 7000 && at10.steps < 7500);
  const big = backtrack(nfa, attackText(p.attack, 20));
  assert.ok(big.capped, "20 characters already exceed the step budget");
  assert.equal(simulate(nfa, attackText(p.attack, 40)).steps < 300, true, "40 characters are cheap for the NFA");
  // the extrapolated cost at 20 is about 1000 times the cost at 10
  const est = estimate(pts, 20)!;
  assert.ok(est / at10.steps > 900 && est / at10.steps < 1100, `estimate ratio ${est / at10.steps}`);
});

test("regex: the NFA never visits a (state, position) cell twice; the backtracker revisits cells many times", () => {
  const p = preset("name");
  const nfa = nfaOf(p.pattern);
  const text = attackText(p.attack, 12);
  const sim = simulate(nfa, text);
  assert.ok(sim.visits.every((row) => row.every((v) => v <= 1)));
  const bt = backtrack(nfa, text);
  const max = Math.max(...bt.visits.flat());
  assert.ok(max > 1000, `hottest cell visited ${max} times`);
  // the active set never holds more states than the NFA has
  assert.ok(sim.active.every((set) => set.length <= nfa.states.length));
});

test("regex: the rewritten pattern accepts the same names and costs linear time in both engines", () => {
  const slow = nfaOf(preset("name").pattern);
  const fixed = nfaOf(preset("fixed").pattern);
  for (const name of ["Ada", "Ada Lovelace", "Ada Lovelace ", "Ada  Lovelace", " Ada", "Ada!", "", "a b c d", "_x9 y"]) {
    assert.equal(simulate(fixed, name).matched, simulate(slow, name).matched, name);
  }
  const pts = growth(fixed, preset("fixed").attack, N_MAX);
  assert.ok(pts.every((x) => !x.capped));
  for (let k = 1; k < pts.length; k++) assert.equal(pts[k].bt - pts[k - 1].bt, 7);
});

test("regex: the email check blows up too, the log filter grows polynomially, not exponentially", () => {
  const e = preset("email");
  const pts = growth(nfaOf(e.pattern), e.attack, 20);
  assert.ok(pts.some((x) => x.capped));
  const kv = preset("kv");
  const k = growth(nfaOf(kv.pattern), kv.attack, N_MAX);
  assert.ok(k.every((x) => !x.capped));
  const last = k[k.length - 1], half = k[19];
  const r = last.bt / half.bt; // n doubled from 20 to 40
  assert.ok(r > 2.5 && r < 4.5, `doubling n multiplied steps by ${r}, about n squared`);
  assert.ok(last.nfa / half.nfa < 2.1, "the NFA stays linear");
});

test("regex: the model records runs, clamps the length and keeps the reader's numbers", () => {
  let s = init();
  assert.equal(s.runs.length, 0);
  s = run(s, { type: "length", n: 99 });
  assert.equal(s.n, N_MAX);
  assert.equal(s.runs.length, 0, "changing the length before the first run records nothing");
  s = run(s, { type: "length", n: 10 }, { type: "run" });
  assert.equal(s.runs.length, 1);
  assert.equal(s.runs[0].capped, false);
  s = run(s, { type: "length", n: 20 });
  assert.equal(s.runs.length, 2, "after the first run, every new length runs again");
  assert.equal(s.runs[1].capped, true);
  assert.equal(s.runs[1].bt, BUDGET);
  const sp = spread(s.runs, s.pattern)!;
  assert.equal(sp.from.n, 10);
  assert.equal(sp.to.n, 20);
  s = run(s, { type: "cursor", to: 999 });
  assert.equal(s.cursor, attackText(s.attack, s.n).length);
  s = run(s, { type: "preset", id: "fixed" });
  assert.equal(s.pattern, preset("fixed").pattern);
  assert.equal(s.runs.length, 3);
  s = run(s, { type: "pattern", pattern: "(a+)+" });
  assert.equal(s.preset, "custom");
  s = run(s, { type: "attack", part: "end", value: "b" });
  assert.equal(s.attack.end, "b");
  assert.deepEqual(run(s, { type: "reset" }), init());
});
