// After this, the reader can answer: what does a model know on turn 20 of a chat, and why does
// sending everything make the total cost grow with the square of the number of turns?
// A small simulation: no model is called. The assistant "knows" a fact only if a message that
// contains it is in the request that the reader's policy builds.

export const RULES_TOKENS = 200; // the fixed instructions, sent every time
export const LAST = 4; // turns kept by the window policy
export const TURN_CHOICES = [10, 20, 40] as const;

export const FACTS = [
  { id: "order", turn: 1, said: "It is about order 4417.", label: "order 4417" },
  { id: "card", turn: 2, said: "Please refund to my card, not as store credit.", label: "refund to the card" },
  { id: "mail", turn: 5, said: "Use my new address, dana@example.com.", label: "the new e-mail address" },
] as const;
export const QUESTION = "Can you refund the order now and send me the receipt?";

export type Policy = "new" | "all" | "last";
export const POLICY_NAME: Record<Policy, string> = { new: "Only the new message", all: "Everything", last: `Last ${LAST} turns` };

export interface State { policy: Policy; turns: number; size: number; pinned: number[]; sent: boolean; prediction: string | null; seen: string[] }
export type Action =
  | { type: "predict"; value: string }
  | { type: "policy"; policy: Policy }
  | { type: "turns"; turns: number }
  | { type: "size"; size: number }
  | { type: "pin"; turn: number }
  | { type: "send" }
  | { type: "reset" };

/** Turn numbers whose text is in the request that asks the question of turn `now`. */
export function included(policy: Policy, now: number, pinned: number[]): number[] {
  const from = policy === "all" ? 1 : policy === "last" ? Math.max(1, now - LAST + 1) : now;
  const out: number[] = [];
  for (let t = 1; t <= now; t++) if (t >= from || pinned.includes(t)) out.push(t);
  return out;
}

/** Input tokens of the request at turn `now`. A finished turn is a question and a reply; the current one only a question. */
export function requestTokens(policy: Policy, now: number, size: number, pinned: number[]): number {
  return RULES_TOKENS + included(policy, now, pinned).reduce((n, t) => n + (t === now ? size : t >= firstKept(policy, now) ? 2 * size : size), 0);
}
// A pinned old turn sends only the customer's message, not the reply to it.
const firstKept = (policy: Policy, now: number) => (policy === "all" ? 1 : policy === "last" ? Math.max(1, now - LAST + 1) : now);

export function totalTokens(policy: Policy, turns: number, size: number, pinned: number[]): number {
  let sum = 0;
  for (let t = 1; t <= turns; t++) sum += requestTokens(policy, t, size, pinned.filter((p) => p <= t));
  return sum;
}

export const knows = (s: Pick<State, "policy" | "turns" | "pinned">) => {
  const inside = included(s.policy, s.turns, s.pinned);
  return FACTS.filter((f) => inside.includes(f.turn));
};

export function reply(s: State): string {
  const k = knows(s).map((f) => f.id as string);
  if (k.length === FACTS.length) return "Order 4417 is refunded to your card. The receipt is on its way to dana@example.com.";
  if (!k.includes("order")) return "Happy to help! Which order is this about?";
  if (!k.includes("card")) return "Order 4417 is refunded as store credit.";
  return "Order 4417 is refunded to your card. Which address should the receipt go to?";
}

export const init = (): State => ({ policy: "new", turns: 10, size: 80, pinned: [], sent: false, prediction: null, seen: [] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.sent ? s : { ...s, prediction: a.value };
    case "policy": return note({ ...s, policy: a.policy });
    case "turns": return note({ ...s, turns: a.turns });
    case "size": return { ...s, size: Math.max(20, Math.min(400, a.size)) };
    case "pin": return note({ ...s, pinned: s.pinned.includes(a.turn) ? s.pinned.filter((t) => t !== a.turn) : [...s.pinned, a.turn].sort((x, y) => x - y) });
    case "send": return note({ ...s, sent: true });
    case "reset": return init();
  }
}
const note = (s: State): State => {
  if (!s.sent) return s;
  const seen = new Set(s.seen);
  const all = knows(s).length === FACTS.length;
  if (s.policy === "all" && s.turns === 40) seen.add("grow");
  if (s.policy === "last" && !all) seen.add("lose");
  if (s.policy !== "all" && all) seen.add("pin");
  return { ...s, seen: [...seen] };
};

export const CHALLENGES = [
  { id: "grow", text: "Send everything in a 40-turn chat and look at the total." },
  { id: "lose", text: "Make the assistant forget something the customer clearly said." },
  { id: "pin", text: "Get a complete answer without sending everything." },
] as const;
