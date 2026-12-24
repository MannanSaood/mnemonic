import { test } from "node:test";
import assert from "node:assert/strict";
import { RULE_IDS, allowedBy, extras, init, needs, reaches, step, works, type Action, type State } from "../src/playgrounds/kubernetes-rbac-and-api-security/model.ts";

const off = (...ids: string[]): Action[] => ids.map((id) => ({ type: "toggle", id }));
const play = (...actions: Action[]): State => actions.reduce(step, init());
const ids = (s: State) => extras(s.settings).map((r) => r.id);

test("at the start the job works and has all six extra powers", () => {
  const s = init();
  assert.ok(works(s.settings));
  assert.equal(ids(s).length, 6);
  assert.equal(RULE_IDS.length, 8);
});

test("removing the Secrets rule changes nothing: two bindings and two pod roads remain", () => {
  const s = play(...off("secrets"));
  const by = Object.fromEntries(reaches(s.settings).map((r) => [r.id, r.via]));
  assert.deepEqual(by.secrets, ["binding team-defaults", "binding old-ci"]);
  assert.equal(by.pod.length, 2);
  assert.equal(ids(s).length, 6);
});

test("with every direct road closed, a pod still reaches the Secrets", () => {
  const s = play(...off("secrets", "team", "all-secrets"));
  assert.ok(!ids(s).includes("secrets") && ids(s).includes("pod"));
  assert.ok(s.found.direct);
});

test("RBAC alone gets down to one extra power, and the admission policy closes it", () => {
  const trim: Action[] = [...off("secrets", "pods", "exec", "team", "all-read", "all-secrets"), { type: "set", patch: { named: true } }];
  const s = play(...trim);
  assert.ok(works(s.settings));
  assert.deepEqual(ids(s), ["pod"]);
  assert.ok(s.found.limit && !s.found.clean);
  const t = step(s, { type: "set", patch: { guard: true } });
  assert.deepEqual(ids(t), []);
  assert.ok(t.found.clean && works(t.settings));
});

test("resource names limit the other Deployments and still allow the job's own", () => {
  const s = play({ type: "set", patch: { named: true } }, ...off("all-read")).settings;
  assert.equal(allowedBy({ verb: "patch", resource: "deployments", ns: "payments", name: "ledger" }, s).length, 0);
  assert.equal(allowedBy({ verb: "list", resource: "deployments", ns: "payments" }, s).length, 0);
  assert.ok(needs(s).every((n) => n.by.length === 1));
});

test("removing patch breaks the deploy; reading has a second source", () => {
  const s = play(...off("patch"));
  assert.deepEqual(needs(s.settings).filter((n) => !n.by.length).map((n) => n.id), ["patch"]);
  assert.ok(s.found.broke);
  assert.ok(works(play(...off("read")).settings));
});

test("a RoleBinding does not reach another namespace, a ClusterRoleBinding does", () => {
  const s = init().settings;
  assert.deepEqual(allowedBy({ verb: "list", resource: "secrets", ns: "refunds" }, s).map((h) => h.binding), ["old-ci"]);
  assert.equal(allowedBy({ verb: "create", resource: "pods", ns: "refunds" }, s).length, 0);
});
