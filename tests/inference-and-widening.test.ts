import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGES, SNIPPETS, candidates, infer, init, isRevealed, key, kwApplies, modsFor, outcome, show, source, step, tally, unionOf, widenFor,
  type Action, type Kw, type Mod, type SnippetId, type State,
} from "../src/playgrounds/inference-and-widening/model.ts";

const go = (s: State, ...actions: Action[]) => actions.reduce(step, s);

// Every setting the playground can show, with the type tsc 5.9.3 printed for it (hover text of
// the variable, the function's return type, or the inline literal) and what happened to the call.
// Produced by compiling the model's own `source()` lines with the TypeScript compiler API.
const TSC: [string, string, string][] = [
  ["method|let|none", "string", "rejected"],
  ["method|const|none", "\"GET\"", "ok"],
  ["method|let|annotate", "Method", "ok"],
  ["method|const|annotate", "Method", "ok"],
  ["method|let|asConst", "\"GET\"", "ok"],
  ["method|const|asConst", "\"GET\"", "ok"],
  ["method|let|satisfies", "string", "rejected"],
  ["method|const|satisfies", "\"GET\"", "ok"],
  ["method|let|assert", "Method", "ok"],
  ["method|const|assert", "Method", "ok"],
  ["method|-|inline", "\"GET\"", "ok"],
  ["options|let|none", "{ method: string; retries: number; }", "rejected"],
  ["options|const|none", "{ method: string; retries: number; }", "rejected"],
  ["options|let|annotate", "RequestOptions", "ok"],
  ["options|const|annotate", "RequestOptions", "ok"],
  ["options|let|asConst", "{ readonly method: \"GET\"; readonly retries: 3; }", "ok"],
  ["options|const|asConst", "{ readonly method: \"GET\"; readonly retries: 3; }", "ok"],
  ["options|let|satisfies", "{ method: \"GET\"; retries: number; }", "ok"],
  ["options|const|satisfies", "{ method: \"GET\"; retries: number; }", "ok"],
  ["options|let|assert", "RequestOptions", "ok"],
  ["options|const|assert", "RequestOptions", "ok"],
  ["options|-|inline", "{ method: \"GET\"; retries: number; }", "ok"],
  ["steps|let|none", "(string | number)[]", "rejected"],
  ["steps|const|none", "(string | number)[]", "rejected"],
  ["steps|let|annotate", "RolloutStep[]", "ok"],
  ["steps|const|annotate", "RolloutStep[]", "ok"],
  ["steps|let|asConst", "readonly [5, 25, \"all\"]", "rejected"],
  ["steps|const|asConst", "readonly [5, 25, \"all\"]", "rejected"],
  ["steps|let|satisfies", "(number | \"all\")[]", "ok"],
  ["steps|const|satisfies", "(number | \"all\")[]", "ok"],
  ["steps|let|assert", "RolloutStep[]", "ok"],
  ["steps|const|assert", "RolloutStep[]", "ok"],
  ["steps|-|inline", "(number | \"all\")[]", "ok"],
  ["missing|let|none", "{ method: string; }", "caughtCall"],
  ["missing|const|none", "{ method: string; }", "caughtCall"],
  ["missing|let|annotate", "RequestOptions", "caughtDecl"],
  ["missing|const|annotate", "RequestOptions", "caughtDecl"],
  ["missing|let|asConst", "{ readonly method: \"POST\"; }", "caughtCall"],
  ["missing|const|asConst", "{ readonly method: \"POST\"; }", "caughtCall"],
  ["missing|let|satisfies", "{ method: \"POST\"; }", "caughtDecl"],
  ["missing|const|satisfies", "{ method: \"POST\"; }", "caughtDecl"],
  ["missing|let|assert", "RequestOptions", "shipped"],
  ["missing|const|assert", "RequestOptions", "shipped"],
  ["missing|-|inline", "{ method: \"POST\"; }", "caughtCall"],
  ["factory|-|none", "{ method: string; retries: number; }", "rejected"],
  ["factory|-|annotate", "RequestOptions", "ok"],
  ["factory|-|asConst", "{ readonly method: \"GET\"; readonly retries: 3; }", "ok"],
  ["factory|-|satisfies", "{ method: \"GET\"; retries: number; }", "ok"],
  ["factory|-|assert", "RequestOptions", "ok"],
];

test("inference-and-widening: the model agrees with tsc on every setting it can show", () => {
  const all = new Set<string>();
  for (const s of SNIPPETS) for (const mod of modsFor(s.id)) for (const kw of ["let", "const"] as Kw[]) all.add(key(s.id, kw, mod));
  assert.equal(all.size, TSC.length, "the pinned table covers every setting");
  for (const [k, type, status] of TSC) {
    const [id, kw, mod] = k.split("|");
    const o = outcome(id as SnippetId, (kw === "-" ? "let" : kw) as Kw, mod as Mod);
    assert.equal(o.type, type, `${k} type`);
    assert.equal(o.status, status, `${k} status`);
  }
});

test("inference-and-widening: a const primitive keeps its literal, a let widens", () => {
  assert.equal(outcome("method", "const", "none").type, '"GET"');
  assert.equal(outcome("method", "let", "none").type, "string");
  assert.equal(outcome("method", "let", "none").callError, "Type 'string' is not assignable to type 'Method'.");
});

test("inference-and-widening: object properties widen even under const, and the call fails far from the cause", () => {
  const o = outcome("options", "const", "none");
  assert.equal(o.type, "{ method: string; retries: number; }");
  assert.equal(o.declError, null);
  assert.match(o.callError ?? "", /^Argument of type '\{ method: string; retries: number; \}' is not assignable to parameter of type 'RequestOptions'\.$/);
  assert.equal(o.detail, "Types of property 'method' are incompatible.");
});

test("inference-and-widening: arrays get the best common type, a union of the widened elements", () => {
  const o = outcome("steps", "const", "none");
  assert.equal(o.type, "(string | number)[]");
  assert.equal(o.detail, "Type 'string | number' is not assignable to type 'RolloutStep'.");
});

test("inference-and-widening: contextual typing keeps literals the target asks for and widens the rest", () => {
  assert.equal(outcome("options", "let", "inline").type, '{ method: "GET"; retries: number; }');
  assert.equal(outcome("steps", "let", "satisfies").type, '(number | "all")[]');
  const lit = infer({ k: "str", v: "GET" }, false, null);
  assert.equal(show(widenFor(lit, null)), "string");
  assert.equal(show(widenFor(lit, { k: "named", name: "Method" })), '"GET"');
  assert.equal(show(widenFor({ k: "lit", v: 5 }, { k: "named", name: "RolloutStep" })), "number", "number is not a literal context");
  assert.equal(show(unionOf([{ k: "lit", v: "all" }, { k: "prim", p: "string" }, { k: "prim", p: "number" }])), "string | number");
});

test("inference-and-widening: satisfies checks but does not stop a let from widening", () => {
  assert.equal(outcome("method", "const", "satisfies").status, "ok");
  const o = outcome("method", "let", "satisfies");
  assert.equal(o.type, "string");
  assert.equal(o.status, "rejected");
});

test("inference-and-widening: as const fixes the options and breaks the rollout steps", () => {
  assert.equal(outcome("options", "let", "asConst").status, "ok");
  const o = outcome("steps", "const", "asConst");
  assert.equal(o.type, 'readonly [5, 25, "all"]');
  assert.match(o.detail ?? "", /is 'readonly' and cannot be assigned to the mutable type 'RolloutStep\[\]'/);
});

test("inference-and-widening: only the as assertion lets the request without retries compile", () => {
  const where = Object.fromEntries(modsFor("missing").map((m) => [m, outcome("missing", "const", m).status]));
  assert.deepEqual(where, { none: "caughtCall", annotate: "caughtDecl", asConst: "caughtCall", satisfies: "caughtDecl", assert: "shipped", inline: "caughtCall" });
  assert.match(outcome("missing", "const", "satisfies").declError ?? "", /does not satisfy the expected type 'RequestOptions'/);
  assert.match(outcome("missing", "const", "annotate").declError ?? "", /Property 'retries' is missing in type '\{ method: "POST"; \}'/);
});

test("inference-and-widening: return types widen like a let, and the source matches the setting", () => {
  assert.equal(outcome("factory", "const", "none").type, "{ method: string; retries: number; }");
  assert.deepEqual(source("factory", "const", "annotate"), ["function defaultOptions(): RequestOptions {", '  return { method: "GET", retries: 3 };', "}", "send(url, defaultOptions());"]);
  assert.deepEqual(source("method", "let", "satisfies"), ['let method = "GET" satisfies Method;', "send(url, { method, retries: 3 });"]);
  assert.deepEqual(source("steps", "let", "inline"), ['startRollout("new-checkout", [5, 25, "all"]);']);
  assert.equal(kwApplies("factory", "none"), false);
  assert.equal(modsFor("factory").includes("inline"), false);
});

test("inference-and-widening: answer options are every type the snippet can get", () => {
  assert.deepEqual(candidates("method"), ["string", '"GET"', "Method"]);
  assert.equal(candidates("options").length, 4);
  assert.ok(candidates("steps").includes("(string | number)[]"));
});

test("inference-and-widening: guided scenario 1, predictions lock and are scored against tsc", () => {
  let s = go(init(), { type: "predict", guess: '"GET"' });
  assert.deepEqual(s.predictions["method|let|none"], { guess: '"GET"', answer: "string" });
  assert.ok(isRevealed(s));
  s = go(s, { type: "predict", guess: "string" });
  assert.equal(s.predictions["method|let|none"].guess, '"GET"', "first guess is locked");
  s = go(s, { type: "kw", kw: "const" }, { type: "predict", guess: '"GET"' });
  const t = tally(s);
  assert.equal(t.predicted, 2);
  assert.equal(t.right, 1);
  assert.equal(t.rejected, 1, "the let call was rejected");
});

test("inference-and-widening: guided scenarios 2 to 4 complete every challenge", () => {
  let s = go(init(), { type: "mod", mod: "asConst" }, { type: "reveal" });
  assert.ok(CHALLENGES[0].done(s), "let + as const compiles");
  s = go(s, { type: "snippet", id: "options" }, { type: "mod", mod: "satisfies" }, { type: "reveal" });
  assert.ok(CHALLENGES[1].done(s));
  s = go(s, { type: "snippet", id: "steps" }, { type: "mod", mod: "asConst" }, { type: "reveal" });
  assert.ok(CHALLENGES[2].done(s));
  s = go(s, { type: "snippet", id: "missing" }, { type: "mod", mod: "assert" }, { type: "reveal" });
  assert.ok(CHALLENGES[3].done(s));
  assert.equal(tally(s).shipped, 1);
  assert.equal(tally(s).predicted, 0, "revealing without a guess does not score");
  // a mod that does not apply is refused, and switching to a function drops inline
  s = go(s, { type: "mod", mod: "inline" }, { type: "snippet", id: "factory" });
  assert.equal(s.mod, "none");
  assert.deepEqual(go(s, { type: "reset" }), init());
});
