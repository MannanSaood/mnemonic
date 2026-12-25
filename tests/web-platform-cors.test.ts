import { test } from "node:test";
import assert from "node:assert/strict";
import { init, send, simple, step, wire, type Action, type Policy, type Request, type State } from "../src/playgrounds/web-platform-cors/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const req = (c: Partial<Request> = {}): Request => ({ ...init().req, ...c });
const pol = (c: Partial<Policy> = {}): Policy => ({ ...init().pol, ...c });

test("cors: a form POST runs although the page cannot read the reply", () => {
  const r = send(req(), pol());
  assert.deepEqual([r.preflight, r.ran, r.read], ["none", true, false]);
});

test("cors: JSON and PUT are asked about first and never arrive", () => {
  for (const c of [{ body: "json" }, { method: "PUT" }] as Partial<Request>[]) {
    assert.equal(simple(req(c)), false);
    const r = send(req(c), pol());
    assert.deepEqual([r.preflight, r.ran], ["refused", false]);
  }
  assert.equal(simple(req({ method: "GET", body: "json" })), true, "a GET has no body");
});

test("cors: the wildcard works without cookies only", () => {
  assert.equal(send(req({ cookies: false }), pol({ allow: "star" })).read, true);
  assert.equal(send(req(), pol({ allow: "star", credentials: true })).read, false);
});

test("cors: copying the origin lets any site read, the list does not", () => {
  const open = pol({ allow: "echo", credentials: true }), list = pol({ allow: "list", credentials: true });
  assert.equal(send(req({ from: "other", method: "GET" }), open).read, true);
  assert.equal(send(req({ from: "other", method: "GET" }), list).read, false);
  assert.equal(send(req({ method: "PUT", body: "json" }), list).read, true);
});

test("cors: a login check before CORS breaks the preflight", () => {
  const r = send(req({ method: "PUT" }), pol({ allow: "list", credentials: true, loginFirst: true }));
  assert.deepEqual([r.preflight, r.ran], ["refused", false]);
  assert.ok(wire(req({ method: "PUT" }), pol({ loginFirst: true }), r).includes("< 401"));
});

test("cors: a script reads everything, and the counts belong to the reader", () => {
  let s = run(init(), { type: "send" }, { type: "req", change: { body: "json" } }, { type: "send" });
  assert.deepEqual([s.sent, s.hidden, s.stopped], [2, 1, 1]);
  s = run(s, { type: "req", change: { from: "script" } }, { type: "send" });
  assert.deepEqual([s.last!.result.read, s.script, s.leaked], [true, true, false]);
  assert.deepEqual(run(s, { type: "reset" }), init());
});
