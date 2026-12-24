import { test } from "node:test";
import assert from "node:assert/strict";
import {
  START, SVCS, SERVICES, callsPerDay, challengeDone, init, outcome, score, step,
  type Action, type State, type Way, type Wiring,
} from "../src/playgrounds/software-architecture-data-ownership/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const good: Wiring = { billing: "ask", shipping: "copy1m", support: "ask", analytics: "copy1h" };

test("data ownership: with everyone on the table, a column split needs five releases at once", () => {
  assert.equal(score(START).releasesAtOnce, 5);
  const s = run(init(), { type: "predict", value: "5" }, { type: "event", event: "split" });
  assert.equal(s.revealed, true);
  for (const svc of SVCS) assert.equal(outcome(START, "split", svc).ok, false);
});

test("data ownership: direct SQL is fine when a customer moves and when Accounts is down", () => {
  for (const svc of SVCS) {
    assert.ok(outcome(START, "move", svc).ok);
    assert.ok(outcome(START, "outage", svc).ok);
  }
});

test("data ownership: a second writer loses an edit, a single writer keeps both", () => {
  assert.equal(outcome(START, "race", "billing").ok, false);
  assert.equal(outcome({ ...START, billing: "ask" }, "race", "billing").ok, true);
});

test("data ownership: asking stops the packing line in an outage, a copy does not", () => {
  const s = run(init(), { type: "wire", svc: "shipping", way: "ask" }, { type: "event", event: "outage" });
  assert.ok(challengeDone(s, "stop"));
  assert.equal(outcome({ ...START, shipping: "copy1m" }, "outage", "shipping").ok, true);
});

test("data ownership: a copy one hour late ships to the old address, one minute late does not", () => {
  const s = run(init(), { type: "event", event: "move" }, { type: "wire", svc: "shipping", way: "copy1h" });
  assert.ok(challengeDone(s, "parcel"));
  assert.equal(outcome({ ...START, shipping: "copy1m" }, "move", "shipping").ok, true);
  assert.equal(outcome({ ...START, support: "copy1m" }, "move", "support").ok, false);
});

test("data ownership: Analytics asking makes two million calls", () => {
  const w: Wiring = { ...good, analytics: "ask" };
  assert.equal(callsPerDay(w, "analytics"), 2_000_000);
  assert.deepEqual(score(w).overloaded, ["analytics"]);
});

test("data ownership: only one kind of wiring survives everything, and it mixes asking with copies", () => {
  const ok: Wiring[] = [];
  const ways: Way[] = ["sql", "ask", "copy1m", "copy1h"];
  for (const b of SERVICES.billing.ways) for (const sh of ways) for (const su of ways) for (const an of ways) {
    const w: Wiring = { billing: b, shipping: sh, support: su, analytics: an };
    if (score(w).problems === 0) ok.push(w);
  }
  assert.deepEqual(ok, [{ ...good, analytics: "copy1m" }, good]);
  const s = run(init(), ...SVCS.map((svc): Action => ({ type: "wire", svc, way: good[svc] })));
  assert.ok(challengeDone(s, "solve"));
  assert.equal(score(s.wiring).releasesAtOnce, 1);
  assert.deepEqual(run(s, { type: "reset" }), init());
});

test("data ownership: Billing cannot keep a copy, because it writes", () => {
  const s = run(init(), { type: "wire", svc: "billing", way: "copy1m" });
  assert.equal(s.wiring.billing, "sql");
});
