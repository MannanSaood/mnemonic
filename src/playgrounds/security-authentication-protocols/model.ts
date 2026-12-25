// Authentication-protocol playground: a card terminal proves to a hub that it holds a key, and you
// carry the messages. You never have the key.
//
// After this, the reader can answer: the key is never sent, so what can somebody on the wire still
// do? (Send a recorded proof again, unless the hub asks a new question each time. Get the answer
// to today's question from somebody who can make it, unless the answer says who it is for.)
//
// Everything is made up and happens on this page. The keyed function is a toy; the hub accepts
// exactly what it would compute itself. Plain state + a pure step function.

export type Question = "none" | "minute" | "random";
export const TERMINAL = "till-7", HUB = "hub-1", YOURS = "status page";
const KEY = "k:41f0c9";

/** A toy keyed function: 32 bits of hash over the key and the text. */
export function keyed(text: string): string {
  let h = 0x811c9dc5;
  for (const c of `${KEY}|${text}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0).toString(16).padStart(8, "0");
}

export interface Design {
  /** What the hub asks before it accepts a proof. */
  question: Question;
  /** Does each proof name the party it is meant for? */
  named: boolean;
}
export type Who = "till" | "you" | "hub";
export interface Message { from: Who; to: Who; text: string }
export type Attack = "replay" | "reflect" | "relay";
export interface Try { design: Design; attack: Attack; messages: Message[]; accepted: boolean; waited: number }

export interface State {
  design: Design;
  /** The clock, in minutes. */
  minute: number;
  /** How many random questions the hub has made, so that each one is new. */
  made: number;
  /** The proof you copied from a real login, and when. */
  copy: { proof: string; minute: number } | null;
  /** Messages of the last thing that happened. */
  shown: Message[];
  log: Try[];
}
export type Action =
  | { type: "question"; value: Question }
  | { type: "named"; value: boolean }
  | { type: "watch" }
  | { type: "attack"; value: Attack }
  | { type: "wait" }
  | { type: "reset" };

export const init = (): State => ({ design: { question: "none", named: false }, minute: 0, made: 0, copy: null, shown: [], log: [] });

export const clock = (minute: number) => {
  const m = 9 * 60 + 14 + minute;
  return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
/** The hub's question for one connection. Empty when it asks nothing. */
const ask = (s: State): string => (s.design.question === "random" ? keyed(`random ${s.made}`).slice(0, 6) : s.design.question === "minute" ? clock(s.minute) : "");
/** The proof that a holder of the key makes, for the party it believes it is talking to. */
const prove = (d: Design, question: string, audience: string) => keyed([question, d.named ? audience : ""].join("|"));

const asks = (s: State, question: string, to: Who): Message[] => (s.design.question === "random" ? [{ from: "hub", to, text: `Who is there? Question ${question}` }] : []);
const says = (s: State, proof: string, question: string, audience: string) =>
  `Proof ${proof}${question ? `, for ${question}` : ""}${s.design.named ? `, meant for ${audience}` : ""}`;

/** A real login, which you can only watch. */
function watch(s: State): State {
  const question = ask(s), proof = prove(s.design, question, HUB);
  return {
    ...s, made: s.made + 1, copy: { proof, minute: s.minute },
    shown: [...asks(s, question, "till"), { from: "till", to: "hub", text: says(s, proof, question, HUB) }, { from: "hub", to: "till", text: "Welcome, till-7" }],
  };
}

function attack(s: State, kind: Attack): State {
  const question = ask(s);
  const messages: Message[] = [{ from: "you", to: "hub", text: "Hello, I am till-7" }, ...asks(s, question, "you")];
  let proof: string;
  if (kind === "replay") {
    if (!s.copy) return s;
    proof = s.copy.proof;
  } else if (kind === "reflect") {
    // The hub also proves itself to terminals that ask, with the same key and the same function.
    proof = prove(s.design, question, TERMINAL);
    messages.push({ from: "you", to: "hub", text: `On a second line: prove that you are the hub${s.design.question === "random" ? `. Question ${question}` : ""}` });
    messages.push({ from: "hub", to: "you", text: says(s, proof, question, TERMINAL) });
  } else {
    // The terminal logs in to a service of yours, which hands it the hub's question.
    proof = prove(s.design, question, YOURS);
    if (s.design.question === "random") messages.push({ from: "you", to: "till", text: `Welcome to the status page. Question ${question}` });
    messages.push({ from: "till", to: "you", text: says(s, proof, question, YOURS) });
  }
  messages.push({ from: "you", to: "hub", text: `Proof ${proof}` });
  const accepted = proof === prove(s.design, question, HUB);
  messages.push({ from: "hub", to: "you", text: accepted ? "Welcome, till-7" : "Refused" });
  const waited = kind === "replay" ? s.minute - s.copy!.minute : 0;
  return { ...s, made: s.made + 1, shown: messages, log: [...s.log, { design: s.design, attack: kind, messages, accepted, waited }] };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    // A copy made under the old rules is no use under the new ones.
    case "question": return { ...s, design: { ...s.design, question: a.value }, copy: null, shown: [] };
    case "named": return { ...s, design: { ...s.design, named: a.value }, copy: null, shown: [] };
    case "watch": return watch(s);
    case "attack": return attack(s, a.value);
    case "wait": return { ...s, minute: s.minute + 1 };
    case "reset": return init();
  }
}

const same = (a: Design, b: Design) => a.question === b.question && a.named === b.named;
/** The last result of each attack against the design on screen. */
export const results = (s: State): Record<Attack, Try | undefined> => {
  const mine = s.log.filter((t) => same(t.design, s.design));
  const last = (k: Attack) => mine.filter((t) => t.attack === k).at(-1);
  return { replay: last("replay"), reflect: last("reflect"), relay: last("relay") };
};
export const goals = (s: State) => ({
  replay: s.log.some((t) => t.attack === "replay" && t.accepted && t.design.question === "none"),
  minute: s.log.some((t) => t.attack === "replay" && t.accepted && t.design.question === "minute") && s.log.some((t) => t.attack === "replay" && !t.accepted && t.design.question === "minute"),
  fresh: s.log.some((t) => t.attack !== "replay" && t.accepted && t.design.question === "random"),
  safe: (["replay", "reflect", "relay"] as Attack[]).every((k) => s.log.some((t) => t.attack === k && !t.accepted && t.design.question === "random" && t.design.named)),
});
