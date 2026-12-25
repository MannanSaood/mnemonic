// After this, the reader can answer: at which moment can a retry pay twice although the server
// checks the key, and what closes every such moment?
export type Design = "separate" | "together";
export type Keys = "same" | "fresh";
/** Times in ms after a request arrives at the server. */
export const LOOK = 20;
export const PAID = 300;
export const SAVED = 360;
export const MAX = 800;

export interface State { design: Design; keys: Keys; retry: number; crash: number | null; moved: boolean; found: number; prediction: string | null }
export type Action =
  | { type: "predict"; value: string }
  | { type: "design"; value: Design }
  | { type: "keys"; value: Keys }
  | { type: "retry"; at: number }
  | { type: "crash"; at: number | null }
  | { type: "reset" };
export const init = (): State => ({ design: "separate", keys: "same", retry: 600, crash: null, moved: false, found: 0, prediction: null });

export interface Mark { at: number; text: string; kind: "look" | "pay" | "save" | "crash" | "wait" | "reply" }
export interface Run { start: number; end: number; marks: Mark[]; paid: boolean }
export interface Result { first: Run; second: Run; payments: number; why: string }

export function simulate(design: Design, keys: Keys, retry: number, crash: number | null): Result {
  const down = crash !== null && crash < SAVED ? crash : null; // later than that it only loses the reply
  // first request
  const paid1 = design === "separate" ? down === null || down >= PAID : down === null;
  const saved1 = down === null;
  const first: Run = { start: 0, end: down ?? SAVED, paid: paid1, marks: [{ at: LOOK, text: design === "separate" ? "looks for the key: not there" : "claims the key", kind: "look" }] };
  if (design === "separate") {
    if (paid1) first.marks.push({ at: PAID, text: "pays", kind: "pay" });
    if (saved1) first.marks.push({ at: SAVED, text: "saves the key", kind: "save" });
  } else if (saved1) first.marks.push({ at: SAVED, text: "pays and saves the key together", kind: "pay" });
  if (down !== null) first.marks.push({ at: down, text: design === "together" ? "crash, all of it is undone" : "crash", kind: "crash" });

  // the retry, on another server that is up
  const t = retry + LOOK;
  const marks: Mark[] = [];
  const fresh = (from: number, text: string): Run => ({ start: retry, end: from + (SAVED - LOOK), paid: true, marks: [...marks, { at: from, text, kind: "look" }, { at: from + (design === "separate" ? PAID : SAVED) - LOOK, text: "pays", kind: "pay" }] });
  let second: Run, why: string;
  if (keys === "fresh") {
    second = fresh(t, "a new key: not there");
    why = paid1 ? "The retry has another key, so for the server it is another payment." : "The first try was undone, so one payment is left. That was luck.";
  } else if (design === "separate") {
    if (saved1 && t >= SAVED) { second = { start: retry, end: t + 20, paid: false, marks: [{ at: t, text: "finds the key, returns the first answer", kind: "reply" }] }; why = "The key was already saved, so the retry got the first answer."; }
    else {
      second = fresh(t, "looks for the key: not there");
      why = !paid1 ? "The crash came before the payment, so only the retry paid."
        : down !== null ? "The first request paid and crashed before it saved the key. Nothing tells the retry about the payment."
          : `The retry looked at ${t} ms. The first request saved its key at ${SAVED} ms.`;
    }
  } else if (down === null) {
    if (t >= SAVED) { second = { start: retry, end: t + 20, paid: false, marks: [{ at: t, text: "key taken, returns the first answer", kind: "reply" }] }; why = "The key and the payment were saved together, so the retry got the first answer."; }
    else { second = { start: retry, end: SAVED + 20, paid: false, marks: [{ at: t, text: "key taken, waits", kind: "wait" }, { at: SAVED, text: "returns the first answer", kind: "reply" }] }; why = "The key was claimed before anything was paid. The retry had to wait, and then got the first answer."; }
  } else {
    const from = Math.max(t, down);
    if (t < down) marks.push({ at: t, text: "key taken, waits", kind: "wait" });
    second = fresh(from, "the key is free, claims it");
    why = "The crash undid the key together with the payment, so the retry did the work.";
  }
  return { first, second, payments: Number(first.paid) + Number(second.paid), why };
}
export const result = (s: State) => simulate(s.design, s.keys, s.retry, s.crash);
/** For each 10 ms of the retry slider: does it pay twice? */
export const danger = (s: State): boolean[] => Array.from({ length: MAX / 10 + 1 }, (_, i) => simulate(s.design, s.keys, i * 10, s.crash).payments > 1);

export function step(s: State, a: Action): State {
  const next = ((): State => {
    switch (a.type) {
      case "predict": return { ...s, prediction: a.value };
      case "design": return { ...s, design: a.value };
      case "keys": return { ...s, keys: a.value };
      case "retry": return { ...s, retry: Math.min(MAX, Math.max(0, a.at)), moved: true };
      case "crash": return { ...s, crash: a.at === null ? null : Math.min(MAX, Math.max(0, a.at)) };
      case "reset": return init();
    }
  })();
  return a.type !== "predict" && a.type !== "reset" && result(next).payments > 1 ? { ...next, found: next.found + 1 } : next;
}
