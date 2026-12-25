import { test } from "node:test";
import assert from "node:assert/strict";
import { ACCOUNTS, ANSWER, START, TRANSFERS, init, isRun, revealed, simulate, step, type Action, type State } from "../src/playgrounds/concurrency-transactional-memory/model.ts";

const T = "concurrency-transactional-memory: ";
const play = (s: State, ...a: Action[]) => a.reduce(step, s);

test(T + "no money is lost either way", () => {
  for (const way of ["steps", "tx"] as const) for (const accounts of ACCOUNTS) assert.equal(simulate({ way, accounts, mail: "after" }).total, accounts * START);
});
test(T + "two locked steps show wrong totals, a transaction never does", () => {
  const r = simulate({ way: "steps", accounts: 4, mail: "inside" });
  assert.deepEqual([r.wrong, r.audits], [1759, 3348]);
  for (const accounts of ACCOUNTS) assert.equal(simulate({ way: "tx", accounts, mail: "after" }).wrong, 0);
});
test(T + "a mail inside is sent again with every new run", () => {
  const r = simulate({ way: "tx", accounts: 4, mail: "inside" });
  assert.equal(r.reruns, 562);
  assert.equal(r.mails, TRANSFERS + r.reruns);
  assert.equal(simulate({ way: "tx", accounts: 4, mail: "after" }).mails, TRANSFERS);
  assert.equal(ANSWER, "many");
});
test(T + "more accounts, fewer conflicts", () => {
  const reruns = ACCOUNTS.map((accounts) => simulate({ way: "tx", accounts, mail: "after" }).reruns);
  assert.ok(reruns[0] > reruns[1] && reruns[1] > reruns[2]);
  assert.equal(reruns[2], 8);
});
test(T + "the guided run", () => {
  let s = play(init(), { type: "guess", guess: "same" }, { type: "run" });
  assert.ok(isRun(s) && !revealed(s));
  s = play(s, { type: "way", way: "tx" }, { type: "run" });
  assert.ok(revealed(s));
  assert.equal(step(s, { type: "guess", guess: "many" }).guess, "same");
  assert.deepEqual(step(s, { type: "reset" }), init());
});
