// Purpose: after this, the reader can answer "what do I lose when I use a clickable div for a button?"
// Insight: a real element brings a tab stop, keys, a role and form behaviour. A div brings none, and
// tabindex adds only the first of these.
//
// The view is a real form with real focus. This model says which elements are used, records what
// the reader managed to do, and predicts what the browser will allow, so that it can be tested.

export type Part = "express" | "voucher" | "pay";
export type Kind = "div" | "tab" | "real";
export type Job = "email" | Part;
export const PARTS: Part[] = ["express", "voucher", "pay"];
export const JOBS: Job[] = ["email", "express", "voucher", "pay"];
export const JOB_NAME: Record<Job, string> = { email: "Type an email", express: "Choose express delivery", voucher: "Apply the voucher", pay: "Place the order" };
export const REAL: Record<Part, string> = { express: "checkbox", voucher: "button", pay: "submit button" };
export const TEXT: Record<Part, string> = { express: "Express delivery", voucher: "Apply voucher", pay: "Place order" };

export type Key = "Tab" | "Enter" | "Space";
export interface State {
  kinds: Record<Part, Kind>;
  label: boolean;
  done: Job[];
  /** most jobs finished with keys while every part was a div, and with real elements */
  presses: number;
  misses: number;
  best: { boxes: number | null; real: number | null };
  prediction: "1" | "2" | "4" | null;
}

export const init = (): State => ({
  kinds: { express: "div", voucher: "div", pay: "div" }, label: false, done: [], presses: 0, misses: 0,
  best: { boxes: null, real: null }, prediction: null,
});

/** What Tab stops at, in order. */
export const stops = (s: State): Job[] => JOBS.filter((j) => j === "email" || s.kinds[j] !== "div");
/** Does this key do anything on this part? */
export function acts(s: State, on: Job, key: Key): Job | null {
  if (on === "email") return key === "Enter" && s.kinds.pay === "real" ? "pay" : null;
  if (s.kinds[on] !== "real") return null;
  if (on === "express") return key === "Space" ? "express" : key === "Enter" && s.kinds.pay === "real" ? "pay" : null;
  return key === "Enter" || key === "Space" ? on : null;
}
/** The jobs that can be finished without a mouse. */
export const possible = (s: State): Job[] => JOBS.filter((j) => j === "email" || s.kinds[j] === "real");
/** What a screen reader has to say about a part: its name and its role. */
export function spoken(s: State, on: Job): string {
  if (on === "email") return s.label ? "Email, edit text" : "edit text, without a name";
  return s.kinds[on] === "real" ? `${TEXT[on]}, ${on === "express" ? "check box" : "button"}` : `${TEXT[on]}, just text`;
}

export type Action =
  | { type: "kind"; part: Part; kind: Kind }
  | { type: "allReal" }
  | { type: "label"; on: boolean }
  | { type: "did"; job: Job; /** done without the mouse */ keys: boolean }
  | { type: "key"; worked: boolean }
  | { type: "again" }
  | { type: "predict"; value: "1" | "2" | "4" }
  | { type: "reset" };

const all = (s: State, k: Kind) => PARTS.every((p) => s.kinds[p] === k);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "kind": return { ...s, kinds: { ...s.kinds, [a.part]: a.kind }, done: [] };
    case "allReal": return { ...s, kinds: { express: "real", voucher: "real", pay: "real" }, done: [] };
    case "label": return { ...s, label: a.on };
    case "did": {
      if (s.done.includes(a.job)) return s;
      const done = [...s.done, a.job];
      const best = { ...s.best };
      if (!a.keys) return { ...s, done };
      if (all(s, "div")) best.boxes = Math.max(best.boxes ?? 0, done.length);
      if (all(s, "real")) best.real = Math.max(best.real ?? 0, done.length);
      return { ...s, done, best };
    }
    case "key": {
      const best = all(s, "div") && s.best.boxes === null ? { ...s.best, boxes: s.done.length } : s.best;
      return { ...s, presses: s.presses + 1, misses: s.misses + (a.worked ? 0 : 1), best };
    }
    case "again": return { ...s, done: [] };
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}
