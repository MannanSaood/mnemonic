import { test } from "node:test";
import assert from "node:assert/strict";
import { TOTAL, encode, init, readers, step, type Lane, type Settings, type State } from "../src/playgrounds/kubernetes-config-and-secrets/model.ts";

const play = (patch: Partial<Settings> = {}): State => step(step(init(), { type: "set", patch }), { type: "rotate" });
const lane = (s: State, l: Lane) => s.lanes.find((r) => r.lane === l)!;

test("defaults: only the mounted directory survives the revocation", () => {
  const s = play();
  assert.equal(lane(s, "dir").failed, 0);
  assert.equal(lane(s, "dir").doneAt, 120);
  assert.equal(lane(s, "env").failed, 6000);
  assert.equal(lane(s, "subPath").failed, 6000);
  assert.equal(TOTAL, 9000);
  assert.ok(s.found.quiet);
});

test("a rollout that ends before the revocation saves every group", () => {
  const s = play({ rollout: 60 });
  for (const l of ["env", "subPath", "dir"] as const) assert.equal(lane(s, l).failed, 0);
  assert.ok(s.found.rolled && !s.found.quiet);
});

test("a rollout that starts at the revocation loses the payments of the waiting pods", () => {
  assert.equal(lane(play({ rollout: 300 }), "env").failed, 550);
});

test("an app that reads the file once gains nothing from the refresh", () => {
  const s = play({ reread: false });
  assert.equal(lane(s, "dir").failed, lane(s, "env").failed);
  assert.ok(s.found.stale);
});

test("with no overlap even the mounted directory fails during the kubelet delay", () => {
  assert.equal(lane(play({ overlap: 0 }), "dir").failed, 660);
});

test("base64 is an encoding, also for text outside ASCII", () => {
  assert.equal(encode("pay-key-2"), Buffer.from("pay-key-2").toString("base64"));
  assert.equal(encode("clé"), Buffer.from("clé").toString("base64"));
});

test("each path to the Secret needs its own lock", () => {
  let s = init();
  assert.equal(readers(s.access).filter((r) => r.reads).length, 4);
  s = step(s, { type: "access", patch: { encrypted: true, canGet: false } });
  assert.deepEqual(readers(s.access).filter((r) => r.reads).map((r) => r.how), ["mounts the Secret", "starts a pod that prints it"]);
  assert.ok(!s.found.locked);
  assert.ok(step(s, { type: "access", patch: { canCreatePods: false } }).found.locked);
});
