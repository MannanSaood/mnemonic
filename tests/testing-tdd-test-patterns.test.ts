import test from "node:test";
import assert from "node:assert/strict";
import { CUSTOMERS, IDEAS, LIMIT, LIST, PART, PREDICT_ANSWER, TESTS, challenges, customers, init, missing, read, step, takeaway, type Action, type Part, type State, type TestId } from "../src/playgrounds/testing-tdd-test-patterns/model.ts";

const go = (st: State, ...as: Action[]): State => as.reduce(step, st);
const w = (id: TestId): Action => ({ type: "write", id });
const code: Action = { type: "code" }, aside: Action = { type: "aside" }, ship: Action = { type: "ship" };
const idea = (what: "list" | "now" | "forget"): Action => ({ type: "idea", what });
const SMALL: TestId[] = ["zero", "days", "weeks", "mixed", "blank", "bare"];
/** Write tests in this order, answer every idea the same way, then work off the rest of the list. */
function play(order: TestId[], what: "list" | "now" | "forget"): State {
  let st = init();
  const one = (id: TestId) => { st = step(st, w(id)); if (st.asking) st = step(st, idea(what)); if (st.phase === "red") st = step(st, code); };
  for (const id of order) one(id);
  while (st.phase === "pick" && st.list.length) one(st.list[0]);
  return st;
}

test("NEEDS is enough for every test, and no part of it can be left out", () => {
  for (const [id, t] of Object.entries(TESTS)) {
    assert.equal(read(new Set(t.needs), t.input), t.want, id);
    for (const p of t.needs) assert.notEqual(read(new Set(t.needs.filter((x) => x !== p)), t.input), t.want, `${id} without ${p}`);
  }
});

test("with every part, all tests pass together", () => {
  const all = new Set(Object.keys(PART) as Part[]);
  for (const [id, t] of Object.entries(TESTS)) assert.equal(read(all, t.input), t.want, id);
});

test("a green test stays green when parts are added later", () => {
  const st = play(SMALL, "list");
  for (const id of st.done) assert.equal(read(new Set(st.parts), TESTS[id].input), TESTS[id].want, id);
  assert.equal(st.done.length, 9);
});

test("scenario 1: the real-life case first needs four parts and gets stuck", () => {
  let st = go(init(), { type: "predict", value: "mixed" }, w("mixed"));
  assert.equal(missing(st, ["mixed"]).length, 4);
  st = step(st, code); assert.equal(st.phase, "stuck"); assert.deepEqual(st.parts, []);
  st = step(st, aside); assert.equal(st.phase, "pick"); assert.equal(st.list[0], "mixed"); assert.equal(st.setAside, 1);
  assert.equal(PREDICT_ANSWER, "zero"); assert.ok(LIST.includes("zero"));
});

test("scenario 2: small steps with every idea on the list end well", () => {
  const st = step(play(SMALL, "list"), ship);
  assert.equal(st.largest, 1); assert.equal(st.mostRed, 1);
  assert.ok(customers(st).every((c) => c.ok)); assert.ok(challenges(st).every((c) => c.done));
  assert.match(takeaway(st), /"0d", a step of 1 part.*no step was bigger than 1 part/);
});

test("scenario 3: letting ideas go gives three customers the wrong result", () => {
  const st = step(play(SMALL, "forget"), ship);
  assert.equal(st.dropped, 3); assert.equal(st.list.length, 0);
  assert.deepEqual(customers(st).filter((c) => !c.ok).map((c) => [c.input, c.got]), [["1w 3d", 7], ["2W", 2], ["-5d", 0]]);
  assert.match(takeaway(st), /let 3 ideas go, and 3 of 5/);
});

test("scenario 4: starting an idea at once opens a second red test and gets you stuck", () => {
  let st = go(init(), w("zero"), code, w("days"));
  assert.ok(st.asking); assert.equal(IDEAS[st.ideas - 1].id, "spaced");
  assert.equal(step(st, code), st);
  st = step(st, idea("now")); assert.equal(st.open.length, 2); assert.equal(missing(st, st.open).length, 4);
  st = step(st, code); assert.equal(st.phase, "stuck");
  st = step(st, aside); assert.deepEqual(st.list.slice(0, 2), ["days", "spaced"]);
});

test("the first red brings no idea, a test that needs nothing is green at once", () => {
  const st = go(init(), w("days")); assert.equal(st.asking, false);
  const g = step(go(st, code), w("zero")); assert.equal(g.atOnce, 1); assert.equal(g.phase, "pick");
  assert.ok(missing(init(), ["days"]).length <= LIMIT);
});

test("shipping early is allowed, and the list shows what is missing", () => {
  assert.equal(step(init(), ship).phase, "pick");
  const st = go(init(), w("zero"), code, ship);
  assert.equal(st.phase, "shipped"); assert.equal(customers(st).filter((c) => c.ok).length, 0);
  assert.match(takeaway(st), /still on your list/); assert.equal(CUSTOMERS.length, 5);
  assert.deepEqual(step(st, { type: "reset" }), init());
});
