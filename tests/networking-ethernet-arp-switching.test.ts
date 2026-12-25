import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL, init, IP, MAC, outward, stale, step, type Action, type State } from "../src/playgrounds/networking-ethernet-arp-switching/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const LEDGER: Action = { type: "send", to: "ledger" }, DB: Action = { type: "send", to: "db" }, MOVE: Action = { type: "move" };
const kinds = (s: State) => s.trip!.frames.map((f) => `${f.link} ${f.kind}`);

test("ethernet: the MAC changes at the gateway and the IP addresses stay", () => {
  const s = run(init(), { type: "predict", value: "gateway" }, LEDGER);
  assert.equal(s.trip!.ok, true);
  assert.equal(s.revealed, true);
  const out = outward(s.trip!);
  assert.deepEqual(out.map((f) => f.dst), [MAC.gwa, MAC.ledger]);
  assert.deepEqual(new Set(out.map((f) => f.text)), new Set([`${IP.app} → ${IP.ledger}`]));
  assert.deepEqual(kinds(s), ["lan ask", "lan answer", "lan packet", "far ask", "far answer", "far packet", "far packet", "lan packet"]);
  assert.equal(run(s, LEDGER).trip!.frames.length, 4, "the second time nobody asks");
});

test("ethernet: the app never asks for the ledger's MAC", () => {
  const s = run(init(), LEDGER);
  assert.deepEqual(Object.keys(s.caches.app), [IP.gateway]);
});

test("ethernet: an unknown MAC is flooded once, then learned", () => {
  const s = run(init(), DB, { type: "forgetSwitch" }, DB);
  const [there, back] = s.trip!.frames;
  assert.equal(s.trip!.frames.length, 2, "no ARP needed");
  assert.equal(there.flooded, true);
  assert.deepEqual(there.copies, ["db", "gwa", "gwb"]);
  assert.equal(back.flooded, false);
  assert.deepEqual(back.copies, ["app"]);
  assert.equal(s.floods, 1);
  assert.equal(run(s, DB).floods, 1);
});

test("ethernet: a silent move loses gateway traffic and spares the database", () => {
  const s = run(init(), LEDGER, DB, MOVE);
  assert.equal(s.trip!.frames.length, 0);
  assert.equal(stale(s), true);
  const lost = run(s, LEDGER);
  assert.equal(lost.trip!.ok, false);
  assert.equal(lost.trip!.frames.at(-1)!.dst, MAC.gwa);
  assert.equal(run(lost, LEDGER).lost, 2, "it does not heal by itself here");
  assert.equal(run(lost, DB).trip!.ok, true);
  assert.equal(run(lost, { type: "forgetApp" }, LEDGER).trip!.ok, true);
});

test("ethernet: an announced move corrects the cache and the switch", () => {
  const s = run(init(), LEDGER, { type: "announce", on: true }, MOVE);
  assert.equal(s.trip!.frames.length, 2);
  assert.ok(s.trip!.frames.every((f) => f.dst === ALL));
  assert.equal(stale(s), false);
  assert.equal(s.table[MAC.gwb], "gwb");
  const sent = run(s, LEDGER);
  assert.equal(sent.trip!.ok, true);
  assert.equal(outward(sent.trip!)[0].dst, MAC.gwb);
  assert.equal(sent.floods, 0);
});

test("ethernet: an announcement creates no entry, and moving back works", () => {
  const s = run(init(), { type: "announce", on: true }, MOVE);
  assert.deepEqual(s.caches.app, {});
  assert.equal(run(s, LEDGER, MOVE, LEDGER).trip!.ok, true);
});

test("ethernet: a prediction is fixed once revealed, and reset clears all", () => {
  const s = run(init(), LEDGER, { type: "predict", value: "switch" });
  assert.equal(s.prediction, null);
  assert.deepEqual(step(s, { type: "reset" }), init());
});
