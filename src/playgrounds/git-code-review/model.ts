// Purpose: after this, the reader can answer "how large should my change be, and which comments
// should stop it?"
// Insight: the reading time stays the same. Smaller parts land earlier and more faults are found.
//
// Rules of the simulation: 300 lines an hour, one fault per 50 lines. In the first 200 lines of a
// change 8 of 10 faults are found, after that 3 of 10.
export const TOTAL = 1200, PER_HOUR = 300, SIZES = [1200, 600, 400, 200, 100];

export type Label = "must" | "idea" | "tool";
export const LABELS: { id: Label; label: string }[] = [{ id: "must", label: "Must fix" }, { id: "idea", label: "Idea" }, { id: "tool", label: "Work for a tool" }];
export interface Comment { id: string; text: string; label: Label; why: string }
export const COMMENTS: Comment[] = [
  { id: "c1", text: "The order is deleted before the payment is confirmed.", label: "must", why: "A failed payment would lose the order." },
  { id: "c2", text: "This line is longer than 100 characters.", label: "tool", why: "A formatter fixes it in no time." },
  { id: "c3", text: "I would call this open_orders.", label: "idea", why: "Both names are right. The author decides." },
  { id: "c4", text: "Any customer can read any invoice by changing the number in the address.", label: "must", why: "This is a hole in the access control." },
  { id: "c5", text: "This import is not used.", label: "tool", why: "A linter sees it before you do." },
  { id: "c6", text: "It crashes when the cart is empty.", label: "must", why: "Empty carts exist." },
  { id: "c7", text: "This loop would fit into one line.", label: "idea", why: "Shorter, and perhaps not clearer." },
  { id: "c8", text: "There is a space missing after the comma.", label: "tool", why: "Nobody should have to type this." },
  { id: "c9", text: "Later we could cache this result.", label: "idea", why: "True, and not a part of this change." },
  { id: "c10", text: "The timeout is in seconds, and the caller passes minutes.", label: "must", why: "It would wait 60 times too short or too long." },
];
export type Prediction = "nothing" | "earlier" | "longer";
export interface Plan { size: number; hours: number; parts: number; first: number; last: number; reading: number; found: number; missed: number }
export interface State { size: number; hours: number; runs: Plan[]; sorted: Record<string, Label>; prediction: Prediction | null }
export type Action = { type: "size"; value: number } | { type: "hours"; value: number } | { type: "run" } | { type: "sort"; id: string; label: Label } | { type: "predict"; value: Prediction } | { type: "reset" };
export const init = (): State => ({ size: 1200, hours: 1, runs: [], sorted: {}, prediction: null });

export function plan(size: number, hours: number): Plan {
  const parts = TOTAL / size, each = size / PER_HOUR;
  const foundEach = (Math.min(size, 200) * 0.8 + Math.max(0, size - 200) * 0.3) / 50;
  const found = Math.round(parts * foundEach);
  return { size, hours, parts, reading: TOTAL / PER_HOUR, first: Math.ceil(each / hours), last: Math.ceil((parts * each) / hours), found, missed: TOTAL / 50 - found };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "size": return { ...s, size: a.value };
    case "hours": return { ...s, hours: a.value };
    case "run": return { ...s, runs: [plan(s.size, s.hours), ...s.runs.filter((r) => r.size !== s.size || r.hours !== s.hours)].slice(0, 3) };
    case "sort": return { ...s, sorted: { ...s.sorted, [a.id]: a.label } };
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}
export function score(s: State) {
  const done = COMMENTS.filter((c) => s.sorted[c.id]);
  return {
    done: done.length, right: done.filter((c) => s.sorted[c.id] === c.label).length,
    let: done.filter((c) => c.label === "must" && s.sorted[c.id] !== "must").length,
    stopped: done.filter((c) => c.label !== "must" && s.sorted[c.id] === "must").length,
  };
}
