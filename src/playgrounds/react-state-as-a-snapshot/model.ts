// Purpose: after this, the reader can answer: "Why does calling setQty(qty + 1) three times add
// one, and what do I write instead?"
//
// One insight: in one render qty is a constant. A set call puts a request in a queue. A plain
// value replaces what is there; a function continues from it.
//
// The View executes the reader's handler in a real component. This model works out the same queue
// step by step, so that the reader can see why.

export type Op = "plain" | "fn" | "five";
export const OP: Record<Op, string> = { plain: "setQty(qty + 1)", fn: "setQty(q => q + 1)", five: "setQty(5)" };
export const MAX_LINES = 6;

export type Request = { op: Op; kind: "replace"; value: number } | { op: Op; kind: "apply" };
/** What each line puts into the queue. Every plain line reads the same photograph. */
export const enqueue = (photo: number, ops: Op[]): Request[] =>
  ops.map((op) => (op === "fn" ? { op, kind: "apply" } : { op, kind: "replace", value: op === "five" ? 5 : photo + 1 }));

export interface QueueStep { request: Request; before: number; after: number }
/** What React does with the queue in the next render. */
export function work(photo: number, ops: Op[]): QueueStep[] {
  let value = photo;
  return enqueue(photo, ops).map((request) => {
    const before = value;
    value = request.kind === "replace" ? request.value : value + 1;
    return { request, before, after: value };
  });
}
export const result = (photo: number, ops: Op[]): number => work(photo, ops).at(-1)?.after ?? photo;

export type Predict = "two" | "four" | "three";
export const PREDICT_ANSWER: Predict = "two";
export type Reads = "photo" | "latest";
export interface Press { photo: number; ops: Op[]; guess: number; got: number; renders: number }
export interface Message { ordered: number; shown: number; reads: Reads; later: number }
export type Goal = "one" | "all" | "mix" | "late";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "one", text: "Write three lines or more that add only one." },
  { id: "all", text: "Add three with one press." },
  { id: "mix", text: "Get exactly 7 from a handler that contains setQty(5)." },
  { id: "late", text: "Make the order message show a number that is older than the one on the screen." },
];

export interface State { ops: Op[]; guess: number; last: Press | null; presses: number; hits: number; reads: Reads; message: Message | null; done: Goal[]; predict: Predict | null }
export type Action =
  | { type: "add"; op: Op }
  | { type: "remove"; index: number }
  | { type: "fill"; ops: Op[] }
  | { type: "guess"; value: number }
  | { type: "pressed"; press: Press }
  | { type: "reads"; value: Reads }
  | { type: "message"; message: Message }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({ ops: ["plain", "plain", "plain"], guess: 1, last: null, presses: 0, hits: 0, reads: "photo", message: null, done: [], predict: null });
const plainOnly = (p: Press) => p.ops.length >= 3 && p.ops.every((o) => o === "plain");
export const revealed = (s: State) => s.done.includes("one");

export function reached(p: Press): Goal[] {
  const out: Goal[] = [];
  if (p.ops.length >= 3 && p.got - p.photo === 1) out.push("one");
  if (p.got - p.photo === 3) out.push("all");
  if (p.ops.includes("five") && p.got === 7) out.push("mix");
  return out;
}

export function explain(p: Press): string {
  if (p.ops.length === 0) return "The handler is empty, so nothing was asked for.";
  if (plainOnly(p)) return `All ${p.ops.length} lines read ${p.photo} and asked for ${p.photo + 1}. The answer is ${p.photo + 1}, however many lines you add.`;
  const lastValue = p.ops.findLastIndex((o) => o !== "fn");
  if (lastValue < 0) return `Each function got the result of the one before, so ${p.ops.length} ${p.ops.length === 1 ? "line adds" : "lines add"} ${p.ops.length}.`;
  const after = p.ops.length - 1 - lastValue;
  return `Line ${lastValue + 1} replaces everything above it with ${p.ops[lastValue] === "five" ? 5 : p.photo + 1}. ${after === 0 ? "Nothing follows, so that is the answer." : `The ${after === 1 ? "function" : `${after} functions`} below ${after === 1 ? "adds" : "add"} ${after}.`}`;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "add": return s.ops.length < MAX_LINES ? { ...s, ops: [...s.ops, a.op] } : s;
    case "remove": return { ...s, ops: s.ops.filter((_, i) => i !== a.index) };
    case "fill": return { ...s, ops: a.ops.slice(0, MAX_LINES) };
    case "guess": return { ...s, guess: Math.max(0, Math.min(99, a.value)) };
    case "reads": return { ...s, reads: a.value, message: null };
    case "pressed": return {
      ...s, last: a.press, presses: s.presses + 1, hits: s.hits + (a.press.guess === a.press.got ? 1 : 0), done: [...new Set([...s.done, ...reached(a.press)])],
    };
    case "message": return {
      ...s, message: a.message, done: a.message.shown < a.message.later && !s.done.includes("late") ? [...s.done, "late"] : s.done,
    };
  }
}
