import { test } from "node:test";
import assert from "node:assert/strict";
import { PROBLEMS, REQUESTS, chains, count, init, links, step, summary, type Problem, type State } from "../src/playgrounds/algorithms-modeling-and-design-method/model.ts";

function chainsByHand(n: number): number { return n === 0 ? 1 : n < 0 ? 0 : chainsByHand(n - 1) + chainsByHand(n - 2) + chainsByHand(n - 3); }
test("the counts are right", () => {
  assert.equal(chains(12, 3), chainsByHand(12));
  assert.equal(chains(30, 3), 53_798_080);
  assert.equal(chains(30, 1), 1);
  assert.equal(links(30, 3), 87);
  assert.equal(count(Math.log10(chains(30, 3))), "53,798,080");
});
test("every problem is the answer to some request, and the known method is always smaller", () => {
  assert.deepEqual(new Set(REQUESTS.map((r) => r.answer)), new Set(Object.keys(PROBLEMS)));
  for (const r of REQUESTS) assert.ok(r.tries > Math.log10(r.steps), r.id);
});
test("scenario: a wrong name is explained, the right one is counted", () => {
  let s: State = step(init(), { type: "pick", problem: "order" });
  assert.equal(s.wrong, "order");
  s = step(s, { type: "pick", problem: "path" });
  assert.equal(s.solved.update, 2);
  assert.match(summary(s), /1 of 7 requests, 0 at the first try.*53,798,080 combinations to try or 87 steps/);
});
test("scenario: all seven, and the new rule keeps the algorithm", () => {
  let s = init();
  REQUESTS.forEach((r, at) => { s = step(step(s, { type: "open", at }), { type: "pick", problem: r.answer as Problem }); });
  assert.equal(REQUESTS[6].answer, REQUESTS[0].answer);
  assert.match(summary(s), /7 of 7 requests, 7 at the first try.*fill the shifts.*10\^82.*algorithm stayed/);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
