import { test } from "node:test";
import assert from "node:assert/strict";
import { connected, init, ip, looks, step, type Action, type State } from "../src/playgrounds/kubernetes-pods-and-sandbox/model.ts";

const play = (...actions: Action[]): State => actions.reduce(step, init());
const record: Action = { type: "record" };
const crashApi: Action = { type: "crash", who: "api" };
const volume: Action = { type: "where", to: "volume" };
const fate = (s: State) => Object.fromEntries(s.rows.map((r) => [r.name, r.fate]));

test("an API crash keeps the IP, localhost and shared memory, and loses the API's own files", () => {
  const s = play(record, crashApi);
  assert.equal(ip(s.apiNet), ip(1));
  assert.ok(connected(s));
  assert.deepEqual([s.lost, s.own], [5, 0]);
  assert.deepEqual(fate(s), {
    "Pod IP": "kept", "localhost between the two": "kept", "Shared memory segment": "kept",
    "Files in /audit": "empty", "Files in the API's /var/log": "lost",
  });
});

test("events in the shared volume survive the crash and get shipped", () => {
  const s = play(volume, record, crashApi, { type: "ship" });
  assert.deepEqual([s.shipped, s.lost, s.volume], [5, 0, 0]);
});

test("the shipper cannot see the API's own files", () => {
  const s = play(record, { type: "ship" });
  assert.deepEqual([s.shipped, s.own], [0, 5]);
  assert.equal(s.log[0].ok, false);
});

test("without a sandbox, an API crash moves the pod's IP and cuts the shipper off until it restarts too", () => {
  const s = play({ type: "owner", to: "api" }, volume, record, crashApi);
  assert.equal(s.ipMoves, 1);
  assert.notEqual(ip(s.apiNet), ip(1));
  assert.equal(connected(s), false);
  assert.equal(fate(s)["Files in /audit"], "kept");
  assert.ok(connected(step(s, { type: "crash", who: "shipper" })));
});

test("losing the sandbox restarts both containers with a new IP but keeps the pod and its volume", () => {
  const s = play(volume, record, { type: "sandbox" });
  assert.deepEqual([s.apiRestarts, s.shipperRestarts, s.pod, s.volume], [1, 1, 1, 5]);
  assert.equal(fate(s)["Pod IP"], "new");
  assert.equal(step(play({ type: "owner", to: "api" }), { type: "sandbox" }).nets, 1);
});

test("deleting the pod loses the volume as well", () => {
  const s = play(volume, record, { type: "delete" });
  assert.deepEqual([s.pod, s.volume, s.lost, s.apiRestarts], [2, 0, 5, 0]);
});

test("processes are separate until PID sharing is on, and every event is accounted for", () => {
  assert.equal(looks(init()).find((l) => l.cmd === "ps")!.shared, false);
  assert.equal(looks(play({ type: "pid", on: true })).find((l) => l.cmd === "ps")!.shared, true);
  const s = play(record, volume, record, crashApi, record, { type: "ship" }, record, { type: "delete" });
  assert.equal(s.recorded, s.shipped + s.lost + s.own + s.volume);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
