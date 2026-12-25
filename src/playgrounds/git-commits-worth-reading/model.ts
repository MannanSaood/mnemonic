// Purpose: after this, the reader can answer "if someone must undo or understand one thing, does my
// commit let them?"
// Insight: Git reverts commits, not ideas. And the diff never says why.

export type Idea = "timeout" | "rename" | "report" | "format";
export interface Part { id: string; text: string; idea: Idea }
export const PARTS: Part[] = [
  { id: "p1", text: "Raise the export timeout from 30 to 45 minutes", idea: "timeout" },
  { id: "p2", text: "Rename module util to dates", idea: "rename" },
  { id: "p3", text: "Change 12 imports from util to dates", idea: "rename" },
  { id: "p4", text: "Add a weekly report", idea: "report" },
  { id: "p5", text: "Test for the weekly report", idea: "report" },
  { id: "p6", text: "Test that a 40-minute export is not cut off", idea: "timeout" },
  { id: "p7", text: "Reformat orders.py", idea: "format" },
];
export const BOXES = [1, 2, 3, 4];

export type Message = "stuff" | "what" | "why";
export const MESSAGES: Record<Message, { subject: string; body: string; answer: string; good: boolean }> = {
  stuff: { subject: "update stuff", body: "", answer: "The message says nothing. She asks around, and the author has left the team.", good: false },
  what: { subject: "Set timeout to 45", body: "", answer: "She knows that it was changed. The diff told her that already. Nobody dares to touch the number.", good: false },
  why: { subject: "Raise export timeout to 45 minutes", body: "The nightly export takes up to 40 minutes. At 30 it was cut off without an error.", answer: "She measures the export: 12 minutes today. So the limit can go down, and she knows what to test.", good: true },
};
export type Prediction = "0" | "all" | "asks";
export interface State { box: Record<string, number>; message: Message; reverted: boolean; asked: boolean; prediction: Prediction | null }
export type Action = { type: "move"; id: string } | { type: "message"; value: Message } | { type: "revert" } | { type: "ask" } | { type: "predict"; value: Prediction } | { type: "reset" };
export const init = (): State => ({ box: Object.fromEntries(PARTS.map((p) => [p.id, 1])), message: "stuff", reverted: false, asked: false, prediction: null });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "move": return a.id in s.box ? { ...s, box: { ...s.box, [a.id]: (s.box[a.id] % BOXES.length) + 1 }, reverted: false } : s;
    case "message": return { ...s, message: a.value, asked: false };
    case "revert": return { ...s, reverted: true };
    case "ask": return { ...s, asked: true };
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}
/** To take the timeout back, every commit that holds a part of it has to be reverted. */
export function revertCost(s: State) {
  const commits = [...new Set(PARTS.filter((p) => p.idea === "timeout").map((p) => s.box[p.id]))];
  const extra = PARTS.filter((p) => p.idea !== "timeout" && commits.includes(s.box[p.id]));
  return { commits: commits.length, extra };
}
export interface Commit { box: number; parts: Part[]; ideas: Idea[]; broken: boolean }
/** A commit is broken when it renames the module without its callers, or the other way round. */
export function commitsOf(s: State): Commit[] {
  return BOXES.map((box) => {
    const parts = PARTS.filter((p) => s.box[p.id] === box);
    return { box, parts, ideas: [...new Set(parts.map((p) => p.idea))], broken: s.box.p2 !== s.box.p3 && (box === Math.min(s.box.p2, s.box.p3)) };
  }).filter((c) => c.parts.length > 0);
}
export const tidy = (s: State) => commitsOf(s).every((c) => c.ideas.length === 1 && !c.broken) && commitsOf(s).length === 4;
