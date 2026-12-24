import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DOCS, PLACES, goals, hasCopies, holds, init, step,
  type Action, type State,
} from "../src/playgrounds/security-secrets-and-key-management/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const last = (s: State) => s.leaks[s.leaks.length - 1];
const short: Action = { type: "set", patch: { cred: "short" } };
const envelope: Action = { type: "set", patch: { keys: "envelope" } };

test("secrets: at the start every place holds everything, and any leak opens all documents", () => {
  for (const p of PLACES) {
    const l = last(step(init(), { type: "leak", place: p.id }));
    assert.deepEqual(l.items, ["docKey", "staticCred"]);
    assert.equal(l.opened, DOCS);
    assert.equal(l.update, 5);
  }
});

test("secrets: either change alone still loses everything from the laptop (the predict answer)", () => {
  assert.equal(last(run(init(), short, { type: "leak", place: "laptop" })).opened, DOCS);
  const env = last(run(init(), envelope, { type: "leak", place: "laptop" }));
  assert.deepEqual(env.items, ["staticCred"]);
  assert.equal(env.opened, DOCS); // 72 hours at 1,000 per hour is more than there is
});

test("secrets: with both, the laptop holds nothing and a server leak is an hour's worth", () => {
  const s = run(init(), short, envelope);
  assert.equal(hasCopies(s.settings), false);
  assert.deepEqual(holds(s, "laptop"), []);
  assert.equal(last(run(s, { type: "leak", place: "laptop" })).opened, 0);
  const server = last(run(s, { type: "leak", place: "server" }));
  assert.equal(server.opened, 1003);
  assert.equal(server.update, 0);
  assert.equal(last(run(s, { type: "leak", place: "ci" })).opened, 1000);
});

test("secrets: noticing early helps a permanent credential, and does nothing for a copied key", () => {
  const fast: Action = { type: "set", patch: { notice: 4 } };
  assert.equal(last(run(init(), envelope, fast, { type: "leak", place: "laptop" })).opened, 4000);
  assert.equal(last(run(init(), fast, { type: "leak", place: "laptop" })).opened, DOCS);
});

test("secrets: a credential is worth the shorter of its life and the time to notice", () => {
  const s = run(init(), short, envelope, { type: "set", patch: { life: 12 } });
  assert.equal(last(run(s, { type: "leak", place: "ci" })).opened, 12_000);
  assert.equal(last(run(s, { type: "set", patch: { notice: 2 } }, { type: "leak", place: "ci" })).opened, 2000);
  assert.equal(last(run(s, { type: "set", patch: { life: 0.25 } }, { type: "leak", place: "ci" })).opened, 250);
});

test("secrets: a removed copy cannot leak, and the server keeps its own", () => {
  const s = run(init(), { type: "copy", place: "laptop" }, { type: "copy", place: "server" });
  assert.equal(s.copies.length, 4);
  assert.ok(s.copies.includes("server"));
  const l = last(step(s, { type: "leak", place: "laptop" }));
  assert.deepEqual([l.items.length, l.opened, l.update], [0, 0, 0]);
  assert.deepEqual(step(step(init(), { type: "copy", place: "ci" }), { type: "copy", place: "ci" }).copies, init().copies);
});

test("secrets: with one key, a place that holds only a short credential opens nothing", () => {
  const s = run(init(), short, { type: "copy", place: "ci" }, { type: "leak", place: "ci" });
  assert.deepEqual(last(s).items, ["shortCred"]);
  assert.equal(last(s).opened, 0);
});

test("secrets: a routine change rewrites 200 GB with one key and 8 MB with an envelope", () => {
  const s = run(init(), { type: "rotate" }, envelope, { type: "rotate" });
  assert.deepEqual(s.rotations.map((r) => [r.megabytes, r.places]), [[200_000, 5], [8, 0]]);
});

test("secrets: the guided scenarios complete every goal", () => {
  const s = run(init(), { type: "leak", place: "laptop" }, { type: "rotate" }, short, { type: "leak", place: "laptop" }, envelope,
    { type: "leak", place: "laptop" }, { type: "leak", place: "server" }, { type: "rotate" });
  assert.deepEqual(goals(s), { all: true, half: true, none: true, small: true, rotate: true });
  assert.deepEqual(step(s, { type: "reset" }), init());
});
