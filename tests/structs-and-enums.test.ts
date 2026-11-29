import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANSWER, AMOUNT_MINOR, BASE_FIELDS, COUNT_ANSWER, FLAGGED, LAYOUT, NEW_FLAGS, SCENARIOS, SITE, buildErrors, census, enumApply, explore,
  flagsApply, fromKey, init, keyOf, meaning, revealed, silentMisses, step, summary, variantsFor, violations, type Action, type Ev, type State,
} from "../src/playgrounds/structs-and-enums/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const fire = (...evs: Ev[]) => evs.map((ev) => ({ type: "fire", ev }) as Action);

test("structs-and-enums: a late failure leaves the flags record failed with a capture id; the enum rejects it", () => {
  const s = run(init(), { type: "guess", guess: "flags-bad" }, { type: "replay", seq: SCENARIOS[0].seq });
  assert.equal(ANSWER, "flags-bad");
  assert.deepEqual(violations(s.flags), ["failed, yet it has a capture id"]);
  assert.equal(s.variant, "Captured", "the enum keeps the captured state");
  assert.equal(s.rejected, 1);
  assert.match(s.log[0].enumText, /late failure/);
  assert.ok(revealed(s));
  assert.equal(s.invalidSteps, 1);
  // the guess locks once revealed
  assert.equal(run(s, { type: "guess", guess: "both-ok" }).guess, "flags-bad");
});

test("structs-and-enums: refund before capture is refunded-but-never-captured in flags, a void in the enum", () => {
  const s = run(init(), { type: "replay", seq: SCENARIOS[1].seq });
  assert.deepEqual(violations(s.flags), ["refunded but never captured"]);
  assert.equal(s.variant, "Authorized");
  assert.match(s.log[0].enumText, /void the authorisation/);
});

test("structs-and-enums: the happy path is valid in both and means the same state at every step", () => {
  let s = init();
  for (const ev of ["authorise", "capture", "refund"] as const) {
    s = step(s, { type: "fire", ev });
    assert.deepEqual(violations(s.flags), []);
    assert.equal(meaning(s.flags), s.variant);
  }
  assert.equal(s.variant, "Refunded");
  assert.equal(s.rejected, 0);
  // fail then retry also round-trips
  s = run(init(), ...fire("fail", "retry", "authorise"));
  assert.equal(s.variant, "Authorized");
  assert.equal(meaning(s.flags), "Authorized");
});

test("structs-and-enums: the enum never reaches an invalid state, whatever the events", () => {
  // every sequence of up to 6 events from every variant ends in a variant; nothing else exists
  const evs = ["authorise", "capture", "fail", "refund", "retry", "dispute"] as const;
  for (const disputed of [false, true]) {
    const vs = variantsFor(disputed);
    for (const v of vs) for (const ev of evs) {
      const r = enumApply(v, ev, disputed);
      if (r.ok) assert.ok(vs.includes(r.next));
    }
  }
});

test("structs-and-enums: 32 shapes, 6 valid, 16 reachable, 10 of them invalid; the map finds shortest paths", () => {
  const c = census(false);
  assert.deepEqual(c, { total: 32, valid: 6, invalid: 26, reachable: 16, reachableInvalid: 10, unreachableInvalid: 16 });
  const paths = explore(false);
  const refundedOnly = keyOf({ ...NEW_FLAGS, refunded: true }, BASE_FIELDS);
  assert.deepEqual(paths.get(refundedOnly), ["refund"]);
  const lateFail = keyOf({ ...NEW_FLAGS, authorized: true, isPaid: true, captureId: true, failure: true }, BASE_FIELDS);
  assert.deepEqual(paths.get(lateFail), ["authorise", "capture", "fail"]);
  // capture always sets is_paid and capture_id together, so they never disagree
  for (const k of paths.keys()) { const f = fromKey(k, BASE_FIELDS); assert.equal(f.isPaid, f.captureId); }
  assert.equal(COUNT_ANSWER, "sixteen");
});

test("structs-and-enums: adding disputed doubles the shapes; the compiler flags 3 of 4 enum functions and 0 flags functions", () => {
  const c = census(true);
  assert.deepEqual(c, { total: 64, valid: 7, invalid: 57, reachable: 32, reachableInvalid: 25, unreachableInvalid: 32 });
  let s = run(init(), { type: "addDispute" });
  assert.deepEqual(buildErrors(s), ["canRefund", "statusLabel", "ledgerEntry"]);
  assert.equal(FLAGGED.length, 3);
  assert.equal(SITE.shouldRetry.enumFlagged, false);
  assert.equal(silentMisses().length, 3);
  // the enum side cannot deploy until every flagged match has its arm
  s = run(s, ...fire("authorise"));
  assert.equal(s.variant, "Pending");
  assert.match(s.log[0].enumText, /cargo build fails in 3/);
  s = run(s, { type: "handle", site: "canRefund" }, { type: "handle", site: "statusLabel" }, { type: "handle", site: "ledgerEntry" }, { type: "handle", site: "shouldRetry" });
  assert.deepEqual(buildErrors(s), []);
  assert.equal(s.handled.length, 3, "should_retry has nothing to handle");
});

test("structs-and-enums: dispute then refund pays the customer back twice in flags; the enum rejects the refund", () => {
  let s = run(init(), { type: "addDispute" }, ...(["canRefund", "statusLabel", "ledgerEntry"] as const).map((site) => ({ type: "handle", site }) as Action));
  s = run(s, { type: "newPayment" }, ...fire("authorise", "capture", "dispute", "refund"));
  assert.ok(violations(s.flags).includes("refunded and disputed: paid back twice"));
  assert.equal(s.lostMinor, AMOUNT_MINOR);
  assert.equal(s.variant, "Disputed");
  assert.match(s.log[0].enumText, /pulling this money back/);
  // a second refund does not double count
  s = run(s, ...fire("refund"));
  assert.equal(s.lostMinor, AMOUNT_MINOR);
  const sum = summary(run(s, { type: "map" }));
  assert.equal(sum.flagged, 3);
  assert.equal(sum.misses, 3);
  assert.equal(sum.census?.total, 64);
});

test("structs-and-enums: dispute is ignored before the change request", () => {
  const s = run(init(), ...fire("dispute"));
  assert.equal(s.fired, 0);
  assert.deepEqual(flagsApply(NEW_FLAGS, "dispute").disputed, true);
});

test("structs-and-enums: layouts match size_of on x86-64 (rustc 1.90): niche, extra tag word, inline growth, boxing", () => {
  assert.equal(LAYOUT.none.size, 48);
  assert.equal(LAYOUT.none.tag, "niche");
  assert.equal(LAYOUT.caseId.size, 56);
  assert.equal(LAYOUT.caseId.tag, "word");
  assert.equal(LAYOUT.inline.size, 112);
  assert.equal(LAYOUT.boxed.size, 48);
  for (const l of Object.values(LAYOUT)) {
    assert.equal(l.payment, l.size + 16, "Payment adds id and amount, 8 bytes each");
    assert.ok(l.size >= Math.max(...l.variants.map((v) => v.bytes)), "an enum is at least as big as its largest variant");
  }
  // choosing a layout after adding disputed
  const s = run(init(), { type: "addDispute" });
  assert.equal(s.layout, "caseId");
  assert.equal(run(s, { type: "layout", layout: "boxed" }).layout, "boxed");
});

test("structs-and-enums: reset clears everything", () => {
  const s = run(init(), { type: "replay", seq: SCENARIOS[0].seq }, { type: "map" }, { type: "addDispute" }, { type: "reset" });
  assert.deepEqual(s, init());
});
