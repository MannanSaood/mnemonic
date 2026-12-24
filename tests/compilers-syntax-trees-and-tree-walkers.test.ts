import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, parse, printTop } from "../src/playgrounds/pratt-parsing/model.ts";
import { HOSTS, PRESETS, checkNodes, evalNodes, evalTrace, failure, init, label, nextNode, order, printAll, readBack, printed, step, type Action, type State, type When } from "../src/playgrounds/compilers-syntax-trees-and-tree-walkers/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const tree = (src: string) => parse(src).tree!;
const words = (src: string, when: When) => order(tree(src), when).map(label).join(" ");
const GROUPED = PRESETS[0].src;

test("walks: three visit moments give three orders", () => {
  assert.equal(words("a > 1 and b", "before"), "and > a 1 b");
  assert.equal(words("a > 1 and b", "between"), "a > 1 and b");
  assert.equal(words("a > 1 and b", "after"), "a 1 > b and");
});

test("walks: evaluation agrees with the evaluator on every preset and host", () => {
  for (const { src } of PRESETS) for (const h of Object.values(HOSTS)) {
    const t = tree(src), want = evaluate(t, h.values), got = evalNodes(t, evalTrace(t, h.values), h.values);
    assert.equal(got.result, want.value, src);
    assert.equal(got.error === null, want.error === null, src);
  }
});

test("walks: evaluating by hand refuses early nodes and accepts any order that respects children", () => {
  let s = init();
  const t = tree(s.src);
  s = step(s, { type: "visit", id: t.id });
  assert.equal(s.refusals, 1);
  assert.equal(s.message, "and needs the value of or and == first.");
  s = run(s, { type: "restart" }, ...order(t, "after").map((e) => ({ type: "visit" as const, id: e.id })));
  assert.equal(s.goals.hand, true);
  assert.equal(s.lastEval!.visited, 11);
  assert.equal(evalTrace(t, HOSTS.staging.values).length, 8); // or is decided by cpu > 0.9
});

test("walks: visiting before or between the children cannot evaluate or check", () => {
  for (const walk of ["evaluate", "check"] as const) for (const when of ["before", "between"] as const) {
    const s = run(init(), { type: "walk", walk }, { type: "when", when }, { type: "run" });
    assert.match(failure(s, tree(s.src))!.message, /first\.$/);
    assert.equal(nextNode(s, tree(s.src)), null);
    assert.equal(s.goals.early, walk === "evaluate" && when === "before");
  }
});

test("walks: printing with needed parentheses reads back as the same tree", () => {
  for (const src of [...PRESETS.map((p) => p.src), "a - (b - c)", "a - b - c", "not (a and b) or c", "-(a + b) * c", "(a or b) or c", "a or (b or c)", "(a > b) == true", "not not a", "a / (b * c)"]) {
    const t = tree(src);
    assert.equal(printTop(tree(printAll(t, "between", true))), printTop(t), src);
  }
  assert.equal(printAll(tree("((cpu)>0.9) and ((mem>0.9))"), "between", true), "cpu > 0.9 and mem > 0.9");
  assert.equal(printAll(tree(GROUPED), "between", true), GROUPED);
});

test("walks: dropping the parentheses makes the staging host page (the prediction)", () => {
  const h = HOSTS.staging.values;
  assert.equal(evaluate(tree(GROUPED), h).value, false);
  const back = readBack(printAll(tree(GROUPED), "between", false), h)!;
  assert.equal(back.value, true);
  assert.notEqual(back.shape, printTop(tree(GROUPED)));
  let s = run(init(), { type: "walk", walk: "print" }, { type: "run" });
  assert.equal(s.goals.meaning, false);
  s = run(s, { type: "parens" }, { type: "run" });
  assert.equal(s.goals.meaning, true);
});

test("walks: printing grows word by word", () => {
  const t = tree(GROUPED);
  assert.equal(printed(t, "between", true, 0), "");
  assert.equal(printed(t, "between", true, 3), "(cpu > 0.9");
  assert.equal(printed(t, "between", true, 8), "(cpu > 0.9 or mem > 0.9) and");
});

test("walks: the check finds a mistake that evaluation skips", () => {
  let s = run(init(), { type: "preset", index: 1 }, { type: "run" });
  assert.deepEqual(s.lastEval, { visited: 4, total: 7 });
  assert.equal(failure(s, tree(s.src)), null);
  s = run(s, { type: "walk", walk: "check" }, { type: "run" });
  assert.deepEqual(s.lastCheck, { visited: 7, problems: 1 });
  assert.equal(s.goals.hidden, true);
  assert.equal(checkNodes(tree(s.src), s.visited).problems[0].message, "> needs number, but env is text");
  // on a quiet host the same rule does reach it
  s = run(s, { type: "walk", walk: "evaluate" }, { type: "host", host: "quiet" }, { type: "run" });
  assert.ok(failure(s, tree(s.src)));
});

test("walks: one mistake gives one message, two mistakes give two", () => {
  const problems = (src: string) => checkNodes(tree(src), order(tree(src), "after").map((e) => e.id)).problems.map((p) => p.message);
  assert.deepEqual(problems("memm > 0.9 and cpu > 0.5"), ["unknown metric memm"]);
  assert.equal(problems('memm > 0.9 and env > 0.5').length, 2);
  assert.deepEqual(problems("cpu + 1 and true"), ["and needs true/false, but + is number"]);
  assert.deepEqual(problems('env == 1'), ["== compares text with number"]);
  assert.deepEqual(problems(PRESETS[2].src), []);
});

test("walks: the guard skips the division on a quiet host", () => {
  const s = run(init(), { type: "preset", index: 2 }, { type: "host", host: "quiet" }, { type: "run" });
  assert.deepEqual(s.lastEval, { visited: 4, total: 9 });
});

test("walks: broken text has no tree, and reset restores the start", () => {
  const s = run(init(), { type: "edit", src: "cpu >" }, { type: "run" }, { type: "step" }, { type: "visit", id: 1 });
  assert.deepEqual(s.visited, []);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
