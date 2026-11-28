import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ALL_CELLS, APPLIES, CELLS, ELEMENTS, GOALS, THREATS, attacker, challenges, featureListAttack, init, score, status, step, summary,
  type Action, type State,
} from "../src/playgrounds/security-mindset-and-threat-models/model.ts";

const run = (s: State, ...actions: Action[]) => actions.reduce(step, s);
const goal = (s: State, id: string) => attacker(s).find((g) => g.goal.id === id)!;

/** The right control for every threat: mitigate where possible, accept where nothing else fits. */
const BEST: Record<string, string> = {
  guessable: "csprng", host: "baseurl", plaintext: "sha256", linger: "expire", referer: "policy",
  enum: "same", flood: "limit", sessions: "revoke", audit: "log", inbox: "accept", outage: "accept",
};
const askAll = (): Action[] => ALL_CELLS.map((cell) => ({ type: "ask", cell }));
const chooseBest = (): Action[] => THREATS.map((t) => ({ type: "choose", threat: t.id, control: BEST[t.id] }));

test("threat model: every cell STRIDE per element asks about has content, and the count is 22", () => {
  assert.equal(ALL_CELLS.length, 22);
  for (const c of ALL_CELLS) assert.ok(CELLS[c], `cell ${c} has no content`);
  for (const k of Object.keys(CELLS)) assert.ok(ALL_CELLS.includes(k), `cell ${k} does not apply to its element kind`);
  for (const t of THREATS) for (const c of t.cells) assert.equal(CELLS[c].kind === "threat" && CELLS[c].threat, t.id);
});

test("threat model: STRIDE per element: externals get S and R, stores and flows T, I and D, processes all six", () => {
  assert.deepEqual(APPLIES.external, ["S", "R"]);
  assert.deepEqual(APPLIES.flow, ["T", "I", "D"]);
  assert.deepEqual(APPLIES.store, ["T", "I", "D"]);
  assert.equal(APPLIES.process.length, 6);
  // a question that does not apply to the element changes nothing
  const s = run(init(), { type: "ask", cell: "visitor:T" }, { type: "ask", cell: "tokens:E" });
  assert.deepEqual(s.asked, []);
});

test("threat model: every threat has exactly one control that answers it, and every goal has a route", () => {
  for (const t of THREATS) {
    const good = t.controls.filter((c) => c.effect === "mitigate" || c.effect === "accept");
    assert.equal(good.length, 1, t.id);
    assert.equal(good[0].id, BEST[t.id], t.id);
  }
  for (const g of GOALS) assert.ok(THREATS.some((t) => t.goal === g.id), g.id);
});

test("threat model: the feature list (HTTPS, a token, bcrypt) leaves all 6 goals and 6 takeover routes (the predict answer)", () => {
  const f = featureListAttack();
  assert.equal(f.goalsReached, 6);
  assert.equal(f.takeoverRoutes, 6);
  assert.equal(score(init()).found, 0);
});

test("threat model: asking Spoofing of the Reset API finds the guessable token; a CSPRNG closes that route", () => {
  let s = run(init(), { type: "ask", cell: "api:S" });
  assert.deepEqual(s.found, ["guessable"]);
  assert.equal(status(s, "guessable"), "open");
  s = step(s, { type: "choose", threat: "guessable", control: "csprng" });
  assert.equal(status(s, "guessable"), "mitigated");
  assert.equal(score(s).takeoverRoutes, 5);
  assert.equal(challenges(s).firstThreat, true);
});

test("threat model: bolting on authentication answers nothing", () => {
  const s = run(init(),
    { type: "ask", cell: "api:S" }, { type: "ask", cell: "api:D" },
    { type: "choose", threat: "guessable", control: "login" }, { type: "choose", threat: "flood", control: "login" });
  assert.equal(status(s, "guessable"), "wrong");
  assert.equal(status(s, "flood"), "wrong");
  assert.equal(score(s).takeoverRoutes, 6);
  assert.equal(goal(s, "flood").reached, true);
});

test("threat model: HTTPS does not fix a poisoned link or a Referer leak", () => {
  const s = run(init(),
    { type: "ask", cell: "api:T" }, { type: "ask", cell: "req:I" },
    { type: "choose", threat: "host", control: "https" }, { type: "choose", threat: "referer", control: "https" });
  assert.equal(status(s, "host"), "wrong");
  assert.equal(status(s, "referer"), "wrong");
  assert.equal(goal(s, "takeover").routes.filter((r) => r.works).length, 6);
});

test("threat model: cannot pick a control for a threat you have not found", () => {
  const s = run(init(), { type: "choose", threat: "host", control: "baseurl" });
  assert.equal(status(s, "host"), "unfound");
});

test("threat model: one threat can be found from two cells (repudiation on the visitor or on the API)", () => {
  const a = run(init(), { type: "ask", cell: "visitor:R" });
  const b = run(init(), { type: "ask", cell: "api:R" });
  assert.deepEqual(a.found, ["audit"]);
  assert.deepEqual(b.found, ["audit"]);
  assert.deepEqual(run(a, { type: "ask", cell: "api:R" }).found, ["audit"]);
});

test("threat model: account lockout as a flood control is wrong (it lets anyone lock anyone out)", () => {
  const s = run(init(), { type: "ask", cell: "req:D" }, { type: "choose", threat: "flood", control: "lockout" });
  assert.equal(status(s, "flood"), "wrong");
});

test("threat model: showing the link on screen when mail fails opens a new takeover route", () => {
  const before = run(init(), { type: "ask", cell: "mail:D" });
  const after = step(before, { type: "choose", threat: "outage", control: "screen" });
  const routes = goal(after, "takeover").routes;
  assert.ok(routes.some((r) => r.id === "screen" && r.works));
  assert.equal(routes.filter((r) => r.works).length, 7);
});

test("threat model: closing four takeover routes still leaves the account open (one route is enough)", () => {
  const s = run(init(), ...askAll(),
    ...(["guessable", "host", "plaintext", "linger"] as const).map((t): Action => ({ type: "choose", threat: t, control: BEST[t] })),
    { type: "choose", threat: "inbox", control: "accept" });
  const g = goal(s, "takeover");
  assert.equal(g.reached, true);
  assert.deepEqual(g.routes.filter((r) => r.works).map((r) => r.id).sort(), ["inbox", "referer"]);
  assert.equal(g.onlyAccepted, false);
});

test("threat model: a full walk with the right controls leaves only accepted risk", () => {
  const s = run(init(), { type: "ship" }, ...askAll(), ...chooseBest());
  const sc = score(s);
  assert.equal(sc.asked, 22);
  assert.equal(sc.found, 11);
  assert.equal(sc.mitigated, 9);
  assert.equal(sc.accepted, 2);
  assert.equal(sc.wrong, 0);
  // the takeover route via an owned mailbox is accepted, still works, and is now known
  assert.deepEqual(sc.takeoverLive, ["Attacker already controls the mailbox"]);
  assert.equal(sc.goalsReached, 2);
  assert.equal(sc.goalsOnlyAccepted, 2);
  const c = challenges(s);
  assert.equal(c.allFound, true);
  assert.equal(c.closeTakeover, true);
  assert.equal(c.residualOnly, true);
  const text = summary(s);
  assert.match(text, /left the attacker 6 of 6 goals, with 6 ways/);
  assert.match(text, /asked 22 of 22 STRIDE questions, found 11 of 11 threats, closed 9 and accepted 2\./);
  assert.match(text, /risk you accepted on purpose/);
  assert.match(text, /assets, find where trust changes/);
});

test("threat model: finishing reveals what was missed and lets the reader still close it", () => {
  let s = run(init(), { type: "ask", cell: "api:S" }, { type: "finish" });
  assert.equal(s.finished, true);
  assert.equal(score(s).missed.length, 10);
  s = step(s, { type: "choose", threat: "host", control: "baseurl" });
  assert.equal(status(s, "host"), "mitigated");
  assert.match(summary(s), /found 1 of 11 threats/);
});

test("threat model: baseline cells are the three feature-list ticks, and they hold no threat", () => {
  const baseline = Object.entries(CELLS).filter(([, c]) => c.kind === "baseline").map(([k]) => k).sort();
  assert.deepEqual(baseline, ["req:T", "users:I", "visitor:S"]);
  assert.equal(ELEMENTS.length, 7);
  const s = run(init(), ...baseline.map((cell): Action => ({ type: "ask", cell })));
  assert.equal(s.found.length, 0);
});
