import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER, CHALLENGES, MAX_CALLS, firstError, init, load, runStatus, step, type Action, type Call, type State } from "../src/playgrounds/rust-state-and-typestate/model.ts";

const call = (s: string): Call => { const [on, m] = s.split("."); return { on, m } as Call; };
const prog = (...s: string[]) => s.map(call);
const play = (s: State, ...a: (Action | string)[]) => a.map((x) => (typeof x === "string" ? ({ type: "call", call: call(x) } as Action) : x)).reduce(step, s);

test("rust-state-and-typestate: a late line on the old draft leaks money in one design and is a moved value in the other", () => {
  const s = play(init(), "draft.approve", "draft.add", "approved.send");
  const o = runStatus(s.calls, false);
  assert.deepEqual([o.approved, o.paid, o.unapproved], [400, 800, 400]);
  assert.equal(firstError(s.calls)?.code, "E0382");
  assert.equal(firstError(s.calls)?.text, "borrow of moved value: `draft`");
  assert.equal(firstError(s.calls)?.line, 2);
  assert.equal(ANSWER, "refused");
  assert.ok(s.revealed && s.done.includes("leak") && s.done.includes("moved"));
});

test("rust-state-and-typestate: a state without the method gives E0599", () => {
  assert.match(firstError(prog("draft.send"))!.text, /no method named `send` found for struct `PayoutRun<Draft>`/);
  assert.equal(firstError(prog("draft.approve", "approved.add"))?.code, "E0599");
});

test("rust-state-and-typestate: names come from steps, and errors come in rustc's order", () => {
  assert.equal(firstError(prog("approved.send"))?.code, "E0425");
  assert.equal(firstError(prog("draft.approve", "draft.add", "approved.add"))?.code, "E0599", "missing methods before moves");
  assert.equal(firstError(prog("draft.approve", "approved.send", "approved.send"))?.text, "use of moved value: `approved`");
});

test("rust-state-and-typestate: with every check in place the status design still fails at run time", () => {
  const s = play(init(), { type: "checks", checks: true }, "draft.approve", "draft.add");
  const o = runStatus(s.calls, true);
  assert.equal(o.stoppedAt, 2);
  assert.equal(o.ran, 2);
  assert.equal(o.unapproved, 0);
  assert.ok(s.done.includes("half"));
});

test("rust-state-and-typestate: the right order works in both designs", () => {
  const s = play(init(), "draft.add", "draft.approve", "approved.send");
  assert.equal(firstError(s.calls), null);
  assert.equal(runStatus(s.calls, false).paid, 800);
  assert.ok(s.done.includes("both"));
});

test("rust-state-and-typestate: a line added after sending is never paid", () => {
  assert.equal(runStatus(prog("draft.add", "draft.approve", "approved.send", "sent.add"), false).unpaid, 400);
});

test("rust-state-and-typestate: a loaded run needs a match", () => {
  assert.equal(load("Approved", "direct").compiles, false);
  assert.equal(load("Draft", "match").sends, false);
  const s = play(init(), { type: "row", row: "Approved" }, { type: "how", how: "match" });
  assert.ok(s.done.includes("load"));
});

test("rust-state-and-typestate: every challenge can be met, limits and reset hold", () => {
  let s = play(init(), "draft.approve", "approved.send", { type: "undo" }, "approved.add", { type: "undo" }, "draft.add", "approved.send", { type: "checks", checks: true }, { type: "row", row: "Approved" }, { type: "how", how: "match" });
  assert.equal(s.done.length, CHALLENGES.length);
  for (let i = 0; i < 12; i++) s = play(s, "draft.add");
  assert.equal(s.calls.length, MAX_CALLS);
  assert.deepEqual(play(s, { type: "clear" }).calls, []);
  assert.deepEqual(play(s, { type: "reset" }), init());
});
