// Chat playground: one working day of a company chat, and one short conversation on two phones.
//
// After this, the reader can answer: "What fills the connections of a chat service, and who should
// decide the order of messages?"
// Core insight: a message goes to the people in its conversation, a change of status goes to
// everybody who may see it. The first grows with the number of people and the second with its
// square, so send status only to those who have the name on screen. And two phones do not share a
// clock, so one place must number the messages of a conversation.
//
// Assumed, not measured: everybody is connected all day, sends 40 messages to conversations of 12,
// has 20 names on screen, and changes what is on screen 60 times. A status changes 8 times a day,
// 6 of them because a connection dropped and came back within 30 seconds. Pure and deterministic.

export const MESSAGES = 40, MEMBERS = 12, ON_SCREEN = 20, SCREENS = 60, CHANGES = 8, BLIPS = 6;
export const SIZES = [50, 500, 5_000, 20_000] as const;
export type Audience = "all" | "looking";
export interface Setup { people: number; audience: Audience; grace: boolean }
export interface Day { messages: number; status: number }

/** Deliveries over the connections in one day. */
export function day({ people, audience, grace }: Setup): Day {
  const changes = people * (grace ? CHANGES - BLIPS : CHANGES);
  return {
    messages: people * MESSAGES * (MEMBERS - 1),
    // Everybody has 20 names on screen, so each name is on 20 screens on average.
    status: audience === "all" ? changes * (people - 1) : changes * Math.min(ON_SCREEN, people - 1) + people * SCREENS,
  };
}

// ---------------------------------------------------------------- order

export const GAP = 10; // seconds between messages
export const SCRIPT = [
  { by: "Ana", text: "Can I restart the payments service?" },
  { by: "Ben", text: "No, an export is running." },
  { by: "Ana", text: "OK. And the email service?" },
  { by: "Ben", text: "Yes, go ahead." },
] as const;
export interface Message { by: string; text: string; seq: number; stamp: number }
/** The conversation after `sent` messages, as numbered by the server. Ana's clock is `skew` seconds off. */
export const conversation = (sent: number, skew: number): Message[] =>
  SCRIPT.slice(0, sent).map((m, i) => ({ ...m, seq: i + 1, stamp: i * GAP + (m.by === "Ana" ? skew : 0) }));
export const byClock = (list: Message[]) => [...list].sort((a, b) => a.stamp - b.stamp || a.seq - b.seq);
export const outOfPlace = (list: Message[]) => byClock(list).filter((m, i) => m.seq !== i + 1).length;
/** The question that a reader would take the final yes to answer: the last one above it. */
export function yesAnswers(list: Message[]): string | null {
  const at = list.findIndex((m) => m.seq === 4);
  return at < 0 ? null : list.slice(0, at).filter((m) => m.text.includes("?")).at(-1)?.text ?? null;
}
/** Seconds after ten o'clock, as a phone would show it. */
export function clock(stamp: number): string {
  const t = 36_000 + stamp, p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(t / 3600))}:${p(Math.floor(t / 60) % 60)}:${p(t % 60)}`;
}

// ---------------------------------------------------------------- state

export interface State extends Setup { ran: Day | null; sent: number; skew: number; prediction: string | null }
export type Action =
  | { type: "run" }
  | { type: "people"; people: number }
  | { type: "audience"; audience: Audience }
  | { type: "grace"; on: boolean }
  | { type: "send" }
  | { type: "clear" }
  | { type: "skew"; skew: number }
  | { type: "predict"; value: string }
  | { type: "reset" };
export const init = (): State => ({
  people: 5_000, audience: "all", grace: false, ran: null, sent: 0, skew: 15, prediction: null,
});

/** After the first run, every change of a setting runs the day again. */
const again = (s: State): State => (s.ran ? { ...s, ran: day(s) } : s);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.ran ? s : { ...s, prediction: a.value };
    case "run": return { ...s, ran: day(s) };
    case "people": return again({ ...s, people: a.people });
    case "audience": return again({ ...s, audience: a.audience });
    case "grace": return again({ ...s, grace: a.on });
    case "send": return { ...s, sent: Math.min(SCRIPT.length, s.sent + 1) };
    case "clear": return { ...s, sent: 0 };
    case "skew": return { ...s, skew: a.skew };
  }
}

export const short = (n: number) => (n >= 999_500 ? `${(n / 1e6).toFixed(n < 9.95e6 ? 1 : 0)} million` : n.toLocaleString("en-US"));
/** How the two loads compare, in words. */
export function compare({ messages, status }: Day): string {
  const r = status / messages;
  return r >= 1.5 ? `${r < 10 ? r.toFixed(1) : Math.round(r).toLocaleString("en-US")} times as many as messages` : r > 0.67 ? "about as many as messages" : "fewer than messages";
}
