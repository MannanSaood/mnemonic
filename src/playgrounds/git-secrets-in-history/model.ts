// Purpose: after this, the reader can answer "a key was pushed: what do I do first, and how long was
// it of use to a thief?"
// Insight: only replacing the key ends the danger. Everything before it adds to the exposure.
//
// The key is pushed at 14:00 and you notice at 14:05. All times in minutes after 14:00.
export type StepId = "replace" | "delete" | "rewrite" | "tell" | "logs";
export const STEPS: { id: StepId; label: string; minutes: number; effect: string }[] = [
  { id: "delete", label: "Delete the file in a new commit", minutes: 2, effect: "The newest version is clean. The commit from 14:00 still has the key." },
  { id: "rewrite", label: "Clean the history and push with force", minutes: 60, effect: "The server's branch is clean. Clones, forks and saved pages are not." },
  { id: "replace", label: "Replace the key and switch the old one off", minutes: 10, effect: "The key opens nothing any more, wherever a copy may be." },
  { id: "tell", label: "Tell everyone who has a clone", minutes: 10, effect: "Nobody works on with the old commits." },
  { id: "logs", label: "Read the provider's logs", minutes: 20, effect: "You know whether somebody used the key." },
];
export const NOTICED = 5;
export type Prediction = "nobody" | "history" | "admin";
export interface State { order: StepId[]; scan: number; swap: number; prediction: Prediction | null }
export type Action = { type: "add"; id: StepId } | { type: "undo" } | { type: "scan"; value: number } | { type: "swap"; value: number } | { type: "predict"; value: Prediction } | { type: "reset" };
export const init = (): State => ({ order: [], scan: 10, swap: 10, prediction: null });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "add": return s.order.includes(a.id) ? s : { ...s, order: [...s.order, a.id] };
    case "undo": return { ...s, order: s.order.slice(0, -1) };
    case "scan": return { ...s, scan: a.value };
    case "swap": return { ...s, swap: a.value };
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}
export interface Slot { id: StepId; from: number; to: number }
export function timeline(s: State): Slot[] {
  let at = NOTICED;
  return s.order.map((id) => {
    const from = at;
    at += id === "replace" ? s.swap : STEPS.find((x) => x.id === id)!.minutes;
    return { id, from, to: at };
  });
}
/** Minutes in which the key worked while a thief had it. Null: it still works. */
export function useful(s: State): number | null {
  const r = timeline(s).find((x) => x.id === "replace");
  return r ? Math.max(0, r.to - s.scan) : null;
}
/** Others still have the old commits, and a rewrite nobody heard of comes undone. */
export const comesBack = (s: State) => {
  const w = s.order.indexOf("rewrite"), t = s.order.indexOf("tell");
  return w >= 0 && (t < 0 || t > w);
};
export const clock = (m: number) => `${14 + Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
