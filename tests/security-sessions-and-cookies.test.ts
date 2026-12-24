import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ROUTES, clock, goals, init, lookupsPerRequest, remaining, span, step,
  type Action, type Design, type Flag, type Route, type State,
} from "../src/playgrounds/security-sessions-and-cookies/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const last = (s: State) => s.log[s.log.length - 1];
const with_ = (design: Design, ...flags: Flag[]) => run(init(), { type: "design", value: design }, ...flags.map((flag): Action => ({ type: "flag", flag })));

test("sessions: whoever holds a copy is the user, under every design", () => {
  for (const d of ["session", "token", "denylist"] as Design[])
    assert.equal(last(run(with_(d), { type: "take", route: "disk" }, { type: "use" })).ok, true);
});

test("sessions: a signed token outlives logout until it expires (the predict answer)", () => {
  let s = run(init(), { type: "take", route: "script" }, { type: "wait", minutes: 10 }, { type: "logout" }, { type: "wait", minutes: 10 }, { type: "use" });
  assert.equal(last(s).ok, true);
  assert.equal(last(s).afterLogout, 10);
  assert.equal(remaining(s), 40);
  s = run(s, { type: "wait", minutes: 40 }, { type: "use" });
  assert.equal(last(s).ok, false);
});

test("sessions: logout deletes a server session, and a deny list refuses the token at the price of a lookup", () => {
  for (const d of ["session", "denylist"] as Design[]) {
    const s = run(with_(d), { type: "take", route: "disk" }, { type: "logout" }, { type: "use" });
    assert.equal(last(s).ok, false);
    assert.equal(last(s).afterLogout, 0);
    assert.equal(remaining(s), 0);
  }
  assert.deepEqual((["session", "token", "denylist"] as Design[]).map(lookupsPerRequest), [1, 0, 1]);
});

test("sessions: each setting stops exactly the route it is for", () => {
  const flags: Flag[] = ["secure", "httpOnly", "sameSite", "rotate"];
  for (const r of ROUTES) for (const f of flags) {
    const s = run(with_("session", f), { type: "take", route: r.id });
    assert.equal(last(s).ok, r.stoppedBy !== f, `${r.id} with ${f}`);
  }
});

test("sessions: all flags on still leaves the disk copy and the riding script", () => {
  const s = with_("session", "secure", "httpOnly", "sameSite", "rotate");
  const open = ROUTES.filter((r) => last(run(s, { type: "take", route: r.id })).ok).map((r) => r.id);
  assert.deepEqual(open, ["disk", "ride"] as Route[]);
});

test("sessions: a planted id works only when the server keeps it at login", () => {
  const kept = run(with_("session"), { type: "take", route: "plant" }, { type: "use" });
  assert.equal(last(kept).ok, true);
  assert.equal(kept.copy!.id, kept.browser!.id);
  assert.equal(last(run(with_("session", "rotate"), { type: "take", route: "plant" })).ok, false);
  assert.equal(last(run(with_("token"), { type: "take", route: "plant" })).ok, false);
});

test("sessions: after logout there is nothing in the browser to take or ride on", () => {
  const s = run(init(), { type: "logout" });
  for (const r of ["script", "disk", "ride", "xsite"] as Route[]) assert.equal(last(run(s, { type: "take", route: r })).ok, false);
});

test("sessions: a server session also ends at its time limit", () => {
  const s = run(with_("session"), { type: "take", route: "disk" }, { type: "wait", minutes: 480 }, { type: "use" });
  assert.equal(last(s).ok, false);
});

test("sessions: using nothing, or logging out twice, changes nothing", () => {
  const s = init();
  assert.equal(step(s, { type: "use" }), s);
  const out = step(s, { type: "logout" });
  assert.equal(step(out, { type: "logout" }), out);
});

test("sessions: clock and spans read well", () => {
  assert.equal(clock(0), "10:00");
  assert.equal(clock(75), "11:15");
  assert.equal(clock(1440), "10:00 +1d");
  assert.equal(span(45), "45 min");
  assert.equal(span(100), "1 h 40 min");
});

test("sessions: the guided scenarios complete every goal", () => {
  const s = run(init(),
    { type: "take", route: "script" }, { type: "logout" }, { type: "use" },
    { type: "design", value: "session" }, { type: "take", route: "script" }, { type: "logout" }, { type: "use" },
    { type: "flag", flag: "httpOnly" }, { type: "take", route: "script" },
    { type: "flag", flag: "secure" }, { type: "take", route: "wifi" },
    { type: "flag", flag: "rotate" }, { type: "take", route: "plant" },
    { type: "flag", flag: "sameSite" }, { type: "take", route: "ride" });
  assert.deepEqual(goals(s), { ghost: true, killed: true, stopped: true, ride: true });
  assert.deepEqual(step(s, { type: "reset" }), init());
});
