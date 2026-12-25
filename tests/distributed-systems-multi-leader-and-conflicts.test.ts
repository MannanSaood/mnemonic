import { test } from "node:test";
import assert from "node:assert/strict";
import { count, init, replay, step, type Action, type Field, type Region, type Rule, type State } from "../src/playgrounds/distributed-systems-multi-leader-and-conflicts/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const w = (region: Region, field: Field): Action => ({ type: "write", region, field });
const link: Action = { type: "link" };
const rule = (field: Field, r: Rule): Action => ({ type: "rule", field, rule: r });
const good: Action[] = [rule("credit", "combine"), rule("flags", "combine"), rule("address", "both")];

test("multi-leader: the story loses a save although the two sides changed different fields", () => {
  const r = replay(run(init(), { type: "story" }));
  assert.deepEqual(r.writes.map((x) => x.naive), ["lost", "kept"]);
  assert.deepEqual(r.writes.map((x) => x.mine), ["kept", "kept"], "a rule per field is enough here");
  assert.equal(r.naive.EU.values.address, "1 Old Lane");
  assert.equal(r.meetings, 1);
});

test("multi-leader: two spends at once, newest loses one, adding up keeps both", () => {
  const s = run(init(), link, w("EU", "credit"), w("US", "credit"), link);
  assert.equal(replay(s).mine.EU.credit.value, 60);
  assert.equal(count(replay(s), "mine", "lost"), 1);
  const r = replay(run(s, rule("credit", "combine")));
  assert.equal(r.mine.EU.credit.value, 20);
  assert.equal(count(r, "mine", "lost"), 0);
  assert.equal(r.naive.EU.values.credit, 60, "the shop lost 40 and nobody was told");
});

test("multi-leader: good rules keep everything and ask one question", () => {
  const s = run(init(), ...good, link, w("EU", "credit"), w("EU", "flags"), w("EU", "address"), w("US", "credit"), w("US", "flags"), w("US", "address"), link);
  let r = replay(s);
  assert.equal(count(r, "naive", "lost"), 3);
  assert.equal(count(r, "mine", "lost"), 0);
  assert.equal(count(r, "mine", "asks"), 2);
  assert.equal(r.questions, 1);
  assert.deepEqual(r.mine.US.flags.value, ["e-invoice", "tax exempt"]);
  r = replay(run(s, { type: "pick", field: "address", region: "US" }));
  assert.equal(r.mine.EU.address.value, "40 Mill Rd");
  assert.equal(count(r, "mine", "kept"), 6);
});

test("multi-leader: a slow clock loses a newer save even while the link is up", () => {
  const s = run(init(), { type: "skew" }, w("EU", "address"), w("US", "address"));
  const r = replay(s);
  assert.equal(r.writes[1].naive, "lost");
  assert.equal(r.writes[1].mine, "lost", "newest per field has the same flaw");
  assert.equal(replay(run(s, rule("address", "both"))).writes[1].mine, "kept");
  assert.equal(replay(run(s, rule("address", "both"))).questions, 0, "one save saw the other, so there is no conflict");
});

test("multi-leader: adding up can break a limit that each side checked", () => {
  const s = run(init(), ...good, link, w("EU", "credit"), w("EU", "credit"), w("US", "credit"), link);
  assert.equal(replay(s).mine.EU.credit.value, -20);
  const blocked = run(init(), link, w("EU", "credit"), w("EU", "credit"));
  assert.equal(step(blocked, w("EU", "credit")), blocked, "each region does check its own copy");
});

test("multi-leader: with a healthy link and clock nothing is lost", () => {
  const r = replay(run(init(), w("EU", "address"), w("US", "address"), w("US", "credit"), w("EU", "flags")));
  assert.equal(count(r, "naive", "kept"), 4);
  assert.equal(count(r, "mine", "kept"), 4);
});

test("multi-leader: both regions agree after every reunion, whatever the rules", () => {
  for (const c of ["newest", "combine", "both"] as Rule[]) for (const a of ["newest", "both"] as Rule[]) {
    const r = replay(run(init(), rule("credit", c), rule("address", a), link, w("EU", "credit"), w("US", "credit"), w("US", "address"), link, link, w("EU", "address"), w("EU", "flags"), link));
    assert.deepEqual(r.mine.EU, r.mine.US);
    assert.deepEqual(r.naive.EU, r.naive.US);
  }
});

test("multi-leader: saves wait while the link is down, a pending field takes no saves, reset restores", () => {
  const cut = run(init(), ...good, link, w("EU", "address"), w("US", "address"));
  assert.deepEqual(replay(cut).writes.map((x) => x.mine), ["local", "local"]);
  const met = run(cut, link);
  assert.equal(step(met, w("EU", "address")), met);
  assert.equal(step(met, rule("address", "combine")), met, "two addresses cannot be added up");
  assert.deepEqual(step(met, { type: "reset" }), init());
});
