import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SCRIPT, byClock, clock, compare, conversation, day, init, outOfPlace, step, yesAnswers,
  type Action, type State,
} from "../src/playgrounds/system-design-chat-and-presence/model.ts";

const run = (s: State, ...a: Action[]) => a.reduce(step, s);
const send: Action = { type: "send" };

test("chat: with 5,000 people status is nearly everything (the predict answer)", () => {
  const s = run(init(), { type: "run" });
  assert.deepEqual(s.ran, { messages: 2_200_000, status: 199_960_000 });
  assert.equal(compare(s.ran!), "91 times as many as messages");
});

test("chat: sending status only to those looking makes it smaller than the messages", () => {
  const s = run(init(), { type: "run" }, { type: "audience", audience: "looking" });
  assert.deepEqual(s.ran, { messages: 2_200_000, status: 1_100_000 });
  assert.equal(compare(s.ran!), "fewer than messages");
});

test("chat: in a team of 50, status to everybody is about as much as the messages", () => {
  const s = run(init(), { type: "run" }, { type: "people", people: 50 });
  assert.deepEqual(s.ran, { messages: 22_000, status: 19_600 });
  assert.equal(compare(s.ran!), "about as many as messages");
});

test("chat: ten times the people is ten times the messages and a hundred times the status", () => {
  const a = day({ people: 500, audience: "all", grace: false }), b = day({ people: 5_000, audience: "all", grace: false });
  assert.equal(b.messages / a.messages, 10);
  assert.equal(Math.round(b.status / a.status), 100);
});

test("chat: waiting 30 s before saying away removes three quarters, and is not enough alone", () => {
  const s = run(init(), { type: "run" }, { type: "grace", on: true });
  assert.equal(s.ran!.status, 199_960_000 / 4);
  assert.equal(compare(s.ran!), "23 times as many as messages");
});

test("chat: a clock 15 s fast puts the yes under the wrong question", () => {
  const list = conversation(4, 15);
  assert.deepEqual(byClock(list).map((m) => m.seq), [2, 1, 4, 3]);
  assert.equal(yesAnswers(byClock(list)), SCRIPT[0].text);
  assert.equal(yesAnswers(list), SCRIPT[2].text);
  assert.equal(outOfPlace(list), 4);
});

test("chat: a slow clock puts both questions first, right clocks agree with the server", () => {
  assert.deepEqual(byClock(conversation(4, -15)).map((m) => m.seq), [1, 3, 2, 4]);
  assert.equal(outOfPlace(conversation(4, -15)), 2);
  assert.equal(outOfPlace(conversation(4, 0)), 0);
  assert.equal(clock(15), "10:00:15");
  assert.equal(clock(-15), "09:59:45");
});

test("chat: settings do nothing before the first run, predictions lock after it, reset restores the start", () => {
  const s = run(init(), { type: "audience", audience: "looking" });
  assert.equal(s.ran, null);
  const t = run(s, { type: "predict", value: "messages" }, { type: "run" }, { type: "predict", value: "status" }, send, send, send, send, send);
  assert.equal(t.prediction, "messages");
  assert.equal(t.sent, 4);
  assert.deepEqual(run(t, { type: "reset" }), init());
});
