// Purpose: after this, the reader can answer: "I sorted my list and the typed text went to the
// wrong rows. Why, and which key do I use?"
//
// One insight: state belongs to an identity. By default that is the place in the list. A key
// taken from the item makes it the item.
//
// The View renders a real list with real state and reports whose note stands where. This model
// holds the customers, the pairing by key, and the judgement.

export interface Customer { id: string; name: string; waitMin: number }
export const START: Customer[] = [
  { id: "c1", name: "Amara", waitMin: 12 }, { id: "c2", name: "Ben", waitMin: 48 },
  { id: "c3", name: "Chloe", waitMin: 5 }, { id: "c4", name: "Dev", waitMin: 31 },
];
export const NOTES: Record<string, string> = { c1: "refund promised", c2: "speaks German", c3: "call after 5 pm", c4: "waits for a part" };
const NEWCOMERS = ["Elif", "Farah", "Goran", "Hana"];

export type KeyKind = "index" | "id" | "random";
export type Move = "wait" | "name" | "first" | "add";
export const MOVE: Record<Move, string> = { wait: "Sort by waiting time", name: "Sort by name", first: "Remove the first", add: "Add one at the top" };

export function change(list: Customer[], m: Move, added: number): Customer[] {
  switch (m) {
    case "wait": return list.toSorted((a, b) => b.waitMin - a.waitMin);
    case "name": return list.toSorted((a, b) => a.name.localeCompare(b.name));
    case "first": return list.slice(1);
    case "add": return [{ id: `n${added + 1}`, name: NEWCOMERS[added % 4], waitMin: 1 }, ...list];
  }
}

/** The key of a row. round changes with every change of the list, as Math.random() would. */
export const keyOf = (kind: KeyKind, c: Customer, i: number, round: number): string => (kind === "index" ? String(i) : kind === "id" ? c.id : `${round}-${i}`);

/** A row as React remembers it: the key, and the state that was typed for one customer. */
export interface Row { key: string; now: string; owner: string | null; note: string }
/** React pairs old and new rows by key. A row without a partner starts empty. */
export function reconcile(old: Row[], customers: Customer[], kind: KeyKind, round: number): Row[] {
  const byKey = new Map(old.map((r) => [r.key, r]));
  return customers.map((c, i) => {
    const key = keyOf(kind, c, i, round), before = byKey.get(key);
    return { key, now: c.name, owner: before?.owner ?? null, note: before?.note ?? "" };
  });
}
export const firstRows = (kind: KeyKind): Row[] => START.map((c, i) => ({ key: keyOf(kind, c, i, 0), now: c.name, owner: c.name, note: NOTES[c.id] }));

/** What the View reads from the real rows after a change. */
export interface Seen { move: Move; kind: KeyKind; rows: { now: string; owner: string | null; note: string }[]; notesBefore: number; removedNote: boolean }
export interface Verdict { wrong: number; lost: number; text: string }
export function judge(s: Seen): Verdict {
  const wrong = s.rows.filter((r) => r.note && r.owner && r.owner !== r.now);
  const lost = Math.max(0, s.notesBefore - (s.removedNote ? 1 : 0) - s.rows.filter((r) => r.note).length);
  const text = wrong.length
    ? `${wrong[0].now} now has the note that was written for ${wrong[0].owner}. The rows kept their places and got other names.`
    : lost > 0 ? `${lost} ${lost === 1 ? "note is" : "notes are"} gone. No old key matched, so React built new rows.`
      : "Every note is with its customer.";
  return { wrong: wrong.length, lost, text };
}

export type Predict = "follow" | "stay" | "gone";
export const PREDICT_ANSWER: Predict = "stay";
export type Goal = "wrong" | "right" | "gone" | "draft";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "wrong", text: "Give a note to the wrong customer." },
  { id: "right", text: "Sort, add and remove with every note at its place." },
  { id: "gone", text: "Lose all notes with one change." },
  { id: "draft", text: "Send a draft to the wrong customer, then make that impossible." },
];

export interface State {
  kind: KeyKind; list: Customer[]; round: number; added: number; move: Move | null; seen: Seen | null;
  wrongTotal: number; good: Move[]; done: Goal[]; predict: Predict | null;
  formKey: boolean; misSent: boolean;
}
export type Action =
  | { type: "kind"; value: KeyKind }
  | { type: "move"; move: Move }
  | { type: "seen"; seen: Seen }
  | { type: "formKey" }
  | { type: "sent"; to: string; draftFor: string }
  | { type: "switched" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({ kind: "index", list: START, round: 0, added: 0, move: null, seen: null, wrongTotal: 0, good: [], done: [], predict: null, formKey: false, misSent: false });
export const revealed = (s: State) => s.done.includes("wrong");
const add = <T>(l: T[], x: T): T[] => (l.includes(x) ? l : [...l, x]);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    // Another kind of key starts with the first list again, so that runs can be compared.
    case "kind": return { ...s, kind: a.value, list: START, round: 0, added: 0, move: null, seen: null, good: [] };
    case "move": {
      if (a.move === "first" && s.list.length <= 1) return s;
      if (a.move === "add" && s.list.length >= 7) return s;
      return { ...s, list: change(s.list, a.move, s.added), round: s.round + 1, added: s.added + (a.move === "add" ? 1 : 0), move: a.move };
    }
    case "seen": {
      const v = judge(a.seen);
      let done = s.done;
      const good = v.wrong || v.lost ? s.good : add(s.good, a.seen.move === "name" ? "wait" : a.seen.move);
      if (v.wrong) done = add(done, "wrong");
      if (v.lost >= 3) done = add(done, "gone");
      if (a.seen.kind === "id" && good.length === 3) done = add(done, "right");
      return { ...s, seen: a.seen, wrongTotal: s.wrongTotal + v.wrong, good, done };
    }
    case "formKey": return { ...s, formKey: !s.formKey };
    case "sent": return a.to !== a.draftFor ? { ...s, misSent: true } : s;
    case "switched": return s.misSent && s.formKey ? { ...s, done: add(s.done, "draft") } : s;
  }
}
