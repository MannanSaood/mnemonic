// Purpose: after this, the reader can answer "what did each side want, and does my result do both?"
// Insight: without the base a conflict is a guess. With it, both wishes can be read.

export interface Option { code: string; keepsOurs: boolean; keepsTheirs: boolean; ask?: boolean }
export interface Conflict { id: string; file: string; ours: string; base: string; theirs: string; oursWish: string; theirsWish: string; options: Option[] }

export const CONFLICTS: Conflict[] = [
  {
    id: "retry", file: "payments.py", ours: "retry(5, delay=1)", base: "retry(3, delay=1)", theirs: "retry(3, delay=4)",
    oursWish: "try 5 times instead of 3", theirsWish: "wait 4 seconds instead of 1",
    options: [
      { code: "retry(5, delay=1)", keepsOurs: true, keepsTheirs: false },
      { code: "retry(3, delay=4)", keepsOurs: false, keepsTheirs: true },
      { code: "retry(5, delay=4)", keepsOurs: true, keepsTheirs: true },
    ],
  },
  {
    id: "mail", file: "orders.py", ours: "queue_mail(order)", base: "send_mail(order)", theirs: "send_mail(order, lang)",
    oursWish: "put the mail into a queue", theirsWish: "write it in the customer's language",
    options: [
      { code: "queue_mail(order)", keepsOurs: true, keepsTheirs: false },
      { code: "queue_mail(order); send_mail(order, lang)", keepsOurs: false, keepsTheirs: false },
      { code: "queue_mail(order, lang)", keepsOurs: true, keepsTheirs: true },
    ],
  },
  {
    id: "limit", file: "limits.py", ours: "MAX_EXPORT = 50", base: "MAX_EXPORT = 100", theirs: "MAX_EXPORT = 200",
    oursWish: "allow less, after an outage", theirsWish: "allow more, for a customer",
    options: [
      { code: "MAX_EXPORT = 200", keepsOurs: false, keepsTheirs: true },
      { code: "MAX_EXPORT = 125", keepsOurs: false, keepsTheirs: false },
      { code: "stop and ask both people", keepsOurs: true, keepsTheirs: true, ask: true },
    ],
  },
];

export type Prediction = "ours" | "theirs" | "cannot";
export interface Answer { option: number; hadBase: boolean }
export interface State {
  showBase: boolean; seenBase: boolean; rerere: boolean;
  answers: Record<string, Answer>;
  memory: Record<string, Answer>;
  typed: number; round: number; filled: number;
  prediction: Prediction | null;
}
export type Action = { type: "base" } | { type: "rerere" } | { type: "answer"; id: string; option: number } | { type: "again" } | { type: "predict"; value: Prediction } | { type: "reset" };
export const init = (): State => ({ showBase: false, seenBase: false, rerere: false, answers: {}, memory: {}, typed: 0, round: 1, filled: 0, prediction: null });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "base": return { ...s, showBase: !s.showBase, seenBase: true };
    case "rerere": return { ...s, rerere: !s.rerere };
    case "answer": {
      const c = CONFLICTS.find((x) => x.id === a.id);
      if (!c?.options[a.option]) return s;
      const answer = { option: a.option, hadBase: s.showBase };
      return { ...s, answers: { ...s.answers, [a.id]: answer }, memory: s.rerere ? { ...s.memory, [a.id]: answer } : s.memory, typed: s.typed + 1 };
    }
    case "again": {
      if (!allAnswered(s)) return s;
      // rerere records an answer when you commit it, so everything solved while it was on counts
      const memory = s.rerere ? { ...s.answers, ...s.memory } : {};
      return { ...s, round: s.round + 1, answers: memory, memory, filled: Object.keys(memory).length };
    }
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}
export const allAnswered = (s: State) => CONFLICTS.every((c) => s.answers[c.id]);
export const revealed = (s: State) => s.seenBase;
export function lost(s: State): { who: "our" | "their"; wish: string; file: string }[] {
  return CONFLICTS.flatMap((c) => {
    const a = s.answers[c.id];
    if (!a) return [];
    const o = c.options[a.option];
    return [...(o.keepsOurs ? [] : [{ who: "our" as const, wish: c.oursWish, file: c.file }]), ...(o.keepsTheirs ? [] : [{ who: "their" as const, wish: c.theirsWish, file: c.file }])];
  });
}
