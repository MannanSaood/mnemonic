import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FILES, HOME, REQUESTS, current, decode, goals, init, resolve, serve, step, wrongs,
  type Action, type Place, type State,
} from "../src/playgrounds/security-input-validation-and-canonicalisation/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const last = (s: State) => s.log[s.log.length - 1];
const raw = (value: string): Action => ({ type: "raw", value });
const place = (value: Place): Action => ({ type: "place", value });
const encoded = "%2e%2e/globex/payroll.csv", double = "%252e%252e/globex/payroll.csv";

test("canonicalisation: the plain name is refused and the encoded one gets out (the predict answer)", () => {
  let s = run(init(), { type: "send" });
  assert.equal(last(s).outcome, "refused");
  s = run(s, raw(encoded), { type: "send" });
  assert.equal(last(s).outcome, "leak");
  // What was checked differs from what was opened.
  assert.equal(last(s).stages.find((x) => x.checked)!.value, encoded);
  assert.equal(last(s).stages.at(-1)!.value, "/exports/globex/payroll.csv");
  assert.equal(goals(s).leak, true);
});

test("canonicalisation: a check on the decoded name still misses the link and refuses a good file", () => {
  const s = run(init(), place("decoded"), { type: "all" });
  const wrong = current(s)!.runs.filter((r) => r.wrong);
  assert.deepEqual(wrong.map((r) => [r.raw, r.outcome]), [["2026/q1..q2.csv", "refused"], ["shared/payroll.csv", "leak"]]);
  assert.equal(goals(s).link, true);
});

test("canonicalisation: three wrong, two wrong, none wrong as the check moves later", () => {
  const count = (p: Place, twice = false) => wrongs(REQUESTS.map((r) => serve(r.raw, p, twice)));
  assert.deepEqual([count("raw"), count("decoded"), count("real")], [3, 2, 0]);
  assert.equal(goals(run(init(), place("real"), { type: "all" })).clean, true);
});

test("canonicalisation: a second decode after the check brings the leak back and loses a good file", () => {
  const s = run(init(), place("real"), { type: "twice", value: true }, { type: "all" });
  assert.deepEqual(current(s)!.runs.filter((r) => r.wrong).map((r) => [r.raw, r.outcome]), [["100%25%20done.csv", "missing"], [double, "leak"]]);
  assert.equal(goals(s).twice, true);
  assert.equal(goals(s).clean, false);
  assert.equal(serve(double, "real", false).outcome, "missing");
});

test("canonicalisation: with one decode, no spelling gets past the check on the real path", () => {
  const dots = ["..", "%2e%2e", ".%2e", "%2E.", "%252e%252e"], slash = ["/", "%2f", "//", "/./", "%252f"];
  for (const d of dots) for (const sl of slash) for (const tail of ["globex/payroll.csv", "acme/../globex/payroll.csv"])
    assert.notEqual(serve(d + sl + tail, "real", false).outcome, "leak", d + sl + tail);
  assert.equal(serve("/exports/globex/payroll.csv", "real", false).outcome, "refused");
});

test("canonicalisation: resolve and decode", () => {
  assert.equal(resolve(HOME + "a/./b/../c"), "/exports/acme/a/c");
  assert.equal(resolve("/../../x"), "/x");
  assert.equal(resolve(HOME + "shared/payroll.csv"), "/exports/globex/payroll.csv");
  assert.equal(decode("%zz"), null);
  assert.equal(serve("%zz", "raw", false).outcome, "refused");
  for (const r of REQUESTS) assert.equal(serve(r.raw, "real", false).outcome === "sent", r.mine, r.raw);
  assert.equal(FILES.length, 4);
});

test("canonicalisation: running a design again replaces its results, long input is cut, reset resets", () => {
  let s = run(init(), { type: "all" }, { type: "all" }, place("real"), { type: "all" }, raw("x".repeat(200)));
  assert.deepEqual([s.sweeps.length, s.raw.length], [2, 80]);
  s = step(s, { type: "reset" });
  assert.deepEqual(s, init());
});
