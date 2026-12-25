import { test } from "node:test";
import assert from "node:assert/strict";
import { GROUPS, forecast, init, nextRound, pickedIds, step, type Action, type State, type Tool } from "../src/playgrounds/distributed-systems-paxos-and-consensus-landscape/model.ts";

const run = (s: State, ...as: Action[]) => as.reduce(step, s);
const ask = (tool: Tool): Action => ({ type: "ask", tool });
const propose = (tool: Tool): Action => ({ type: "propose", tool });
/** Reach exactly these servers (numbered from 1). */
const reach = (s: State, ...ids: number[]) => s.picked.reduce((t, p, i) => (p === ids.includes(i + 1) ? t : step(t, { type: "pick", server: i })), s);

test("paxos: once three servers accepted, every group of three reports it and B must adopt it", () => {
  const s = run(init(), ask("A"), propose("A"));
  assert.deepEqual(s.decided, [{ round: 1, value: "db-1" }]);
  assert.equal(GROUPS.length, 10);
  assert.ok(forecast(s).every((p) => p?.value === "db-1"));
  for (const g of GROUPS) {
    const t = run(reach(s, ...g.map((i) => i + 1)), ask("B"), propose("B"));
    assert.equal(t.tools.B.value, "db-1");
    assert.ok(t.decided.every((d) => d.value === "db-1"));
    assert.ok(t.done.includes("adopt"));
  }
});

test("paxos: a value on one server can be missed, and then B decides its own", () => {
  let s = step(init(), ask("A"));
  s = step(reach(s, 1), propose("A"));
  assert.equal(s.decided.length, 0);
  assert.equal(forecast(s).filter((p) => p === null).length, 4);
  s = run(reach(s, 3, 4, 5), ask("B"), propose("B"));
  assert.deepEqual(s.decided.map((d) => d.value), ["db-2"]);
  assert.ok(s.done.includes("lost"));
});

test("paxos: without the rule two majorities decide two databases", () => {
  const s = run(init(), { type: "rule" }, ask("A"), propose("A"), ask("B"), propose("B"));
  assert.deepEqual(s.decided.map((d) => d.value), ["db-1", "db-2"]);
  assert.ok(s.done.includes("split"));
});

test("paxos: two tools can block each other", () => {
  const s = run(init(), ask("A"), ask("B"), propose("A"), ask("A"), propose("B"));
  assert.equal(s.decided.length, 0);
  assert.ok(s.done.includes("duel"));
  assert.equal(run(s, propose("A")).decided[0].value, "db-1");
});

test("paxos: a minority can neither ask nor propose its way to a decision", () => {
  const s = run(reach(init(), 4, 5), ask("A"), propose("A"));
  assert.equal(s.tools.A.value, null);
  assert.equal(s.decided.length, 0);
  assert.equal(run(reach(init()), ask("A")).asks, 0);
});

test("paxos: a proposal needs its own majority of promises, and accepts can arrive in parts", () => {
  let s = step(init(), ask("A"));
  s = step(reach(s, 1, 2), propose("A"));
  assert.equal(s.decided.length, 0);
  s = step(reach(s, 5), propose("A"));
  assert.deepEqual(s.decided, [{ round: 1, value: "db-1" }]);
});

test("paxos: with the rule on, no order of messages decides two values", () => {
  let seed = 5;
  const rnd = (k: number) => { seed = (seed * 48271) % 2147483647; return seed % k; };
  let decidedGames = 0;
  for (let game = 0; game < 1000; game++) {
    let s = init();
    for (let i = 0; i < 40; i++) {
      const r = nextRound(s, "A");
      assert.equal(r % 2, 1);
      s = step(s, [ask("A"), ask("B"), propose("A"), propose("B"), { type: "pick", server: rnd(5) }, { type: "pick", server: rnd(5) }][rnd(6)] as Action);
      assert.ok(new Set(s.decided.map((d) => d.value)).size <= 1);
      assert.ok(pickedIds(s).length <= 5);
    }
    if (s.decided.length) decidedGames++;
  }
  assert.ok(decidedGames > 500);
});
