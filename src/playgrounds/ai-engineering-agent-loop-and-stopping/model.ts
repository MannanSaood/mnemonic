// After this, the reader can answer: what does a step limit protect against and what not, what
// makes a repeated action harmless, and which actions should a person approve?
// The "model" is a script: after an unhelpful error it tries the same refund again, after a
// helpful one it checks the status first. The loop around it is really run, step by step.

export interface Guards { limit: boolean; key: boolean; help: boolean }
export const LIMIT = 15, NIGHT = 96, REFUND = 40; // one try every 5 minutes for 8 hours
export interface Line { step: number; asks: string; result: string; paid: boolean }
export interface Night { lines: Line[]; steps: number; refunds: number; end: "done" | "limit" | "morning" }
/** The payment service pays each time it does not know the key, and its answer is always lost. */
export function night(g: Guards): Night {
  const lines: Line[] = [], known = new Set<string>();
  let refunds = 0, next: "refund" | "status" | "answer" = "refund";
  for (let i = 1; i <= (g.limit ? LIMIT : NIGHT); i++) {
    if (next === "answer") return { lines: [...lines, { step: i, asks: "tells the customer that the money is on its way", result: "done", paid: false }], steps: i, refunds, end: "done" };
    if (next === "status") { lines.push({ step: i, asks: "refund_status(ORD-5120)", result: `paid, EUR ${REFUND}`, paid: false }); next = "answer"; continue; }
    const key = g.key ? "run-7/refund/ORD-5120" : `try-${i}`, paid = !known.has(key);
    known.add(key);
    if (paid) refunds++;
    lines.push({ step: i, asks: "refund(ORD-5120)", result: g.help ? "No answer. It may have happened. Check refund_status first." : "Error 504", paid });
    if (g.help) next = "status";
  }
  return { lines, steps: g.limit ? LIMIT : NIGHT, refunds, end: g.limit ? "limit" : "morning" };
}

export type Kind = "read" | "draft" | "small" | "send" | "large" | "delete";
export const KINDS: { id: Kind; label: string; count: number; wrong: string | null }[] = [
  { id: "read", label: "Look something up", count: 38, wrong: null },
  { id: "draft", label: "Write a draft", count: 12, wrong: null },
  { id: "small", label: "Refund up to EUR 50", count: 3, wrong: null },
  { id: "send", label: "Send an email", count: 5, wrong: "an answer to the wrong customer" },
  { id: "large", label: "Refund above EUR 50", count: 1, wrong: "EUR 900 to the wrong account" },
  { id: "delete", label: "Delete an account", count: 1, wrong: "the account of somebody with the same name" },
];
export interface Asked { questions: number; read: number; caught: number; missed: number }
/** Somebody who reads only `careful` questions a day properly finds that share of the wrong actions. */
export function asked(kinds: Kind[], careful: number): Asked {
  const on = KINDS.filter((k) => kinds.includes(k.id)), questions = on.reduce((n, k) => n + k.count, 0);
  const wrong = KINDS.filter((k) => k.wrong).length, seen = on.filter((k) => k.wrong).length;
  const read = questions === 0 ? 0 : Math.min(1, careful / questions);
  const caught = Math.round(seen * read * 10) / 10;
  return { questions, read, caught, missed: Math.round((wrong - caught) * 10) / 10 };
}

export interface State extends Guards { ran: boolean; prediction: string | null; kinds: Kind[]; careful: number }
export type Action = { type: "predict"; value: string } | { type: "run" } | { type: "guard"; name: keyof Guards; on: boolean } | { type: "kind"; id: Kind } | { type: "kinds"; ids: Kind[] } | { type: "careful"; value: number } | { type: "reset" };
export const init = (): State => ({ limit: false, key: false, help: false, ran: false, prediction: null, kinds: [], careful: 10 });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.ran ? s : { ...s, prediction: a.value };
    case "run": return { ...s, ran: true, limit: true };
    case "guard": return { ...s, [a.name]: a.on };
    case "kind": return { ...s, kinds: s.kinds.includes(a.id) ? s.kinds.filter((k) => k !== a.id) : [...s.kinds, a.id] };
    case "kinds": return { ...s, kinds: a.ids };
    case "careful": return { ...s, careful: Number.isFinite(a.value) ? Math.min(200, Math.max(1, Math.round(a.value))) : 1 };
    case "reset": return init();
  }
}
