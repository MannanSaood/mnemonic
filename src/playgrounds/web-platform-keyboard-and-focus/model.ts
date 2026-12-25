// Purpose: after this, the reader can answer "where does focus go when a dialog opens, closes, or a row disappears?"
// Insight: focus is one place at a time. If your code removes that place or opens something without moving focus,
// the user of a keyboard has to search for it, and pays with key presses.
//
// The view uses real buttons and the real focus of the browser. This model decides where focus should go
// and keeps the count.

export type OnOpen = "stay" | "cancel" | "yes";
export type OnClose = "none" | "top" | "next";
export interface Settings { open: OnOpen; keep: boolean; close: OnClose }
export const ROWS = ["Harbour Street 4", "Mill Lane 19", "Station Road 2", "Old Market 7", "Garden Way 31"];
export const GOAL = 2;

export interface Run { settings: Settings; keys: number; lost: number; mouse: boolean }
export interface State {
  settings: Settings;
  rows: string[];
  /** the row that the dialog asks about */
  asking: string | null;
  /** where focus should go after the last action. null: the code says nothing */
  goal: string | null;
  /** counts the actions, so that the view knows when to move focus */
  turn: number;
  keys: number;
  lost: number;
  mouse: boolean;
  runs: Run[];
  prediction: "row" | "top" | "nowhere" | null;
}
export type Action =
  | { type: "set"; change: Partial<Settings> }
  | { type: "ask"; row: string }
  | { type: "answer"; yes: boolean }
  | { type: "key" }
  | { type: "mouse" }
  | { type: "again" }
  | { type: "predict"; value: "row" | "top" | "nowhere" }
  | { type: "reset" };

const fresh = { rows: ROWS, asking: null, goal: null, turn: 0, keys: 0, lost: 0, mouse: false };
export const init = (): State => ({ settings: { open: "stay", keep: false, close: "none" }, ...fresh, runs: [], prediction: null });
export const finished = (s: State) => ROWS.length - s.rows.length >= GOAL;
export const started = (s: State) => s.keys > 0 || s.turn > 0;

/** Where focus goes when the dialog closes. "heading" stands for the title of the list. */
export function placeAfter(rows: string[], row: string, yes: boolean, close: OnClose): string | null {
  if (close === "none") return null;
  if (!yes) return row;
  if (close === "top") return "heading";
  const i = rows.indexOf(row), left = rows.filter((r) => r !== row);
  return left[i] ?? left[left.length - 1] ?? "heading";
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "set": return { ...s, ...fresh, settings: { ...s.settings, ...a.change } };
    case "ask": {
      if (s.asking || finished(s)) return s;
      const { open, keep } = s.settings;
      // the list becomes inert while focus is still in it
      const lost = open === "stay" && keep ? 1 : 0;
      return { ...s, asking: a.row, goal: open === "stay" ? null : open, turn: s.turn + 1, lost: s.lost + lost };
    }
    case "answer": {
      if (!s.asking) return s;
      const goal = placeAfter(s.rows, s.asking, a.yes, s.settings.close);
      const next: State = { ...s, rows: a.yes ? s.rows.filter((r) => r !== s.asking) : s.rows, asking: null, goal, turn: s.turn + 1, lost: s.lost + (goal ? 0 : 1) };
      return finished(next) ? { ...next, runs: [...s.runs, { settings: s.settings, keys: next.keys, lost: next.lost, mouse: next.mouse }] } : next;
    }
    case "key": return finished(s) ? s : { ...s, keys: s.keys + 1 };
    case "mouse": return finished(s) ? s : { ...s, mouse: true };
    case "again": return { ...s, ...fresh };
    case "predict": return s.runs.length || s.turn ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
