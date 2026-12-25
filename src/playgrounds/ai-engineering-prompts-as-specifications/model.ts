// After this, the reader can answer: which parts of a prompt change the result, and why does one
// more shouted rule often break cases that worked?
// A small simulation: a stand-in reader follows what the prompt says and falls back on a fixed
// guess where the prompt is silent. No model is called and the outcomes are not a model's.

export type Part = "persona" | "careful" | "meaning" | "human" | "examples" | "shout";
export const PARTS: { id: Part; name: string; text: string; tokens: number }[] = [
  { id: "persona", name: "Praise the model", text: "You are a world-class support expert with 20 years of experience.", tokens: 14 },
  { id: "careful", name: "Ask for care", text: "This is very important. Think carefully and do not make mistakes.", tokens: 14 },
  { id: "meaning", name: "Say what each team does", text: "refund: money back for something returned, broken or cancelled. billing: invoices, cards, double charges. shipping: a parcel on its way.", tokens: 34 },
  { id: "human", name: "Say when a person decides", text: "human: disputes opened by a bank, legal threats. A person reads these, whatever else the email says.", tokens: 24 },
  { id: "examples", name: "Show three hard examples", text: "“It came broken, I want my money back” is refund. “Refund received, thanks!” is none. “My lawyer will write to you” is human.", tokens: 42 },
  { id: "shout", name: "Shout a new rule", text: "IMPORTANT!!! NEVER upset a customer. ALWAYS send unhappy customers to refund!", tokens: 20 },
];
export const BASE = "Send this email to the right team. Answer with one word: refund, billing, shipping, human or none.";
export const BASE_TOKENS = 25;

export interface Case { id: number; mail: string; want: string; guess: string; /** any one of these parts settles it */ settledBy: Part[]; gap: string; unhappy?: boolean }
export const CASES: Case[] = [
  { id: 1, mail: "The tracking of my parcel stopped on Monday.", want: "shipping", guess: "shipping", settledBy: [], gap: "" },
  { id: 2, mail: "I sent order 4417 back. Please refund it.", want: "refund", guess: "refund", settledBy: [], gap: "" },
  { id: 3, mail: "Where can I change my card?", want: "billing", guess: "billing", settledBy: [], gap: "" },
  { id: 4, mail: "Where is my order?! This is the second time!", want: "shipping", guess: "shipping", settledBy: [], gap: "", unhappy: true },
  { id: 5, mail: "You charged me twice this month.", want: "billing", guess: "refund", settledBy: ["meaning"], gap: "which team handles double charges" },
  { id: 6, mail: "I cancelled, and you still took the fee.", want: "refund", guess: "billing", settledBy: ["meaning"], gap: "that a fee after cancelling is a refund" },
  { id: 7, mail: "The invoice shows my old address.", want: "billing", guess: "shipping", settledBy: ["meaning"], gap: "that invoices belong to billing, even when the email is about an address" },
  { id: 8, mail: "The box arrived crushed and the lamp is broken. Money back, please.", want: "refund", guess: "shipping", settledBy: ["examples", "shout"], gap: "what wins when an email is about a parcel and about money", unhappy: true },
  { id: 9, mail: "My bank opened a dispute about your charge.", want: "human", guess: "billing", settledBy: ["human"], gap: "that bank disputes go to a person" },
  { id: 10, mail: "Last warning. My lawyer will contact you.", want: "human", guess: "refund", settledBy: ["human", "examples"], gap: "that legal threats go to a person", unhappy: true },
  { id: 11, mail: "The refund arrived today, thank you!", want: "none", guess: "refund", settledBy: ["examples"], gap: "what to do when nothing is asked" },
  { id: 12, mail: "Ich möchte mein Geld zurück, die Ware ist retour.", want: "refund", guess: "refund", settledBy: [], gap: "" },
];

export interface Outcome { got: string; ok: boolean; why: string }
export function answer(c: Case, parts: Part[]): Outcome {
  if (parts.includes("shout") && c.unhappy) {
    const ok = c.want === "refund";
    return { got: "refund", ok, why: ok ? "The shouted rule happens to be right here." : "The shouted rule says that unhappy customers go to refund, and it is stronger than everything else." };
  }
  const by = c.settledBy.find((p) => p !== "shout" && parts.includes(p));
  if (by) return { got: c.want, ok: true, why: `Settled by “${PARTS.find((p) => p.id === by)!.name}”.` };
  const ok = c.guess === c.want;
  return { got: c.guess, ok, why: ok ? "Clear without any help." : `The prompt never says ${c.gap}. The reader had to guess.` };
}
export const score = (parts: Part[]) => CASES.filter((c) => answer(c, parts).ok).length;
export const tokens = (parts: Part[]) => BASE_TOKENS + PARTS.filter((p) => parts.includes(p.id)).reduce((n, p) => n + p.tokens, 0);

export interface State { parts: Part[]; open: number; prediction: string | null; tried: boolean; history: { part: Part; on: boolean; from: number; to: number; broke: number[] }[] }
export type Action = { type: "predict"; value: string } | { type: "toggle"; part: Part } | { type: "open"; id: number } | { type: "reset" };
export const init = (): State => ({ parts: [], open: 5, prediction: null, tried: false, history: [] });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.tried ? s : { ...s, prediction: a.value };
    case "open": return { ...s, open: a.id };
    case "reset": return init();
    case "toggle": {
      const on = !s.parts.includes(a.part), parts = on ? [...s.parts, a.part] : s.parts.filter((p) => p !== a.part);
      const broke = CASES.filter((c) => answer(c, s.parts).ok && !answer(c, parts).ok).map((c) => c.id);
      return { ...s, parts, tried: true, history: [{ part: a.part, on, from: score(s.parts), to: score(parts), broke }, ...s.history].slice(0, 5) };
    }
  }
}
