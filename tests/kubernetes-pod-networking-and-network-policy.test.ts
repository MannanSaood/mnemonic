import { test } from "node:test";
import assert from "node:assert/strict";
import { CONNS, POLICIES, init, judge, score, step, verdicts, type Action, type PolicyId, type State } from "../src/playgrounds/kubernetes-pod-networking-and-network-policy/model.ts";

const act = (s: State, ...as: Action[]) => as.reduce(step, s);
const t = (...ids: PolicyId[]): Action[] => ids.map((id) => ({ type: "toggle", id }));
const open = (s: State, from: string, to: string) => judge(s, CONNS.find((c) => c.from === from && c.to === to)!).open;

test("scenario: a narrow policy next to a wide one closes nothing", () => {
  const s = act(init(), ...t("vaultApi"));
  assert.ok(open(s, "resizer", "vault") && s.found.union);
  assert.deepEqual([s.last!.opened, s.last!.closed], [0, 0]);
  const both = act(s, ...t("same"));
  assert.ok(!open(both, "resizer", "vault") && open(both, "api", "vault"));
});

test("scenario: without any policy everything is open, and removing the last one opens more", () => {
  const s = act(init(), ...t("same"));
  assert.deepEqual(score(s), { works: 3, needed: 3, exposed: 4, attacks: 4 });
  assert.ok(s.last!.opened > 0);
});

test("scenario: denying the way out also blocks DNS, so an allowed path fails at the name", () => {
  const s = act(init(), ...t("denyOut", "apiOut"));
  assert.ok(!open(s, "api", "vault") && s.found.dns);
  assert.match(judge(s, CONNS[0]).why, /DNS/);
  assert.ok(open(act(s, ...t("dnsOut")), "api", "vault"));
});

test("scenario: all needed connections work and no other one does", () => {
  const s = act(init(), ...t("same", "vaultApi", "apiReports", "denyOut", "apiOut", "dnsOut"));
  assert.deepEqual(score(s), { works: 3, needed: 3, exposed: 0, attacks: 4 });
  assert.ok(s.found.solved);
  const off = act(s, { type: "plugin" });
  assert.equal(score(off).exposed, 4);
  assert.ok(off.found.ignored);
});

test("the order of clicks never matters, and one more allow never closes anything on selected pods", () => {
  const a = act(init(), ...t("denyIn", "vaultApi", "denyOut")), b = act(init(), ...t("denyOut", "vaultApi", "denyIn"));
  assert.deepEqual(verdicts(a).map((v) => v.open), verdicts(b).map((v) => v.open));
  const denied = act(init(), ...t("denyIn", "denyOut"));
  for (const p of POLICIES.filter((x) => !denied.on.includes(x.id))) assert.equal(act(denied, ...t(p.id)).last!.closed, 0, p.id);
});

test("both sides must allow a connection", () => {
  const s = act(init(), ...t("same", "denyIn", "denyOut", "vaultApi", "dnsOut"));
  assert.match(judge(s, CONNS[0]).why, /way out/);
  const other = act(init(), ...t("same", "denyIn", "denyOut", "apiOut", "dnsOut"));
  assert.match(judge(other, CONNS[0]).why, /way in/);
});

test("purity and reset", () => {
  const s = init(), copy = structuredClone(s);
  act(s, ...t("same", "denyIn"), { type: "plugin" });
  assert.deepEqual(s, copy);
  assert.deepEqual(act(s, ...t("same"), { type: "reset" }), init());
});
