// Purpose: after this, the reader can answer: "I show a change before the server has it, and the
// server says no. What exactly do I take back?"
//
// One insight: putting back an old copy of the list also removes everything that happened since.
// Keep the confirmed list and the pending changes apart, and drop only the change that failed.
//
// The reader plays the server: each save waits until the reader answers it with yes or no.

export const ITEMS = [
  { id: "lamp", name: "Desk lamp" },
  { id: "bulbs", name: "Light bulbs" },
  { id: "cable", name: "USB cable" },
] as const;
export type ItemId = (typeof ITEMS)[number]["id"];
export type List = Record<ItemId, boolean>;
export type Mode = "wait" | "restore" | "drop";
export const MODE: Record<Mode, string> = { wait: "Wait for the answer", restore: "Put the old list back", drop: "Drop the failed change" };

export interface Change { n: number; id: ItemId; packed: boolean; before: List }
export const apply = (list: List, c: { id: ItemId; packed: boolean }): List => ({ ...list, [c.id]: c.packed });

export type Goal = "lost" | "kept" | "order" | "twice";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "lost", text: "Make a tick disappear that the server has saved." },
  { id: "kept", text: "Refuse one of three ticks and keep the other two." },
  { id: "order", text: "Answer the newest save first and still end with a correct list." },
  { id: "twice", text: "Tick and untick one item before any answer, then refuse only the second." },
];
export type Predict = "two" | "one" | "none";
export const PREDICT_ANSWER: Predict = "one";

export interface State {
  mode: Mode; server: List;
  /** wait and drop: the confirmed list. restore: the one list that is also shown. */
  list: List;
  pending: Change[]; next: number; clicks: number; refused: number; answered: number; outOfOrder: boolean;
  log: { id: number; text: string; bad: boolean }[]; done: Goal[]; predict: Predict | null;
}
export type Action =
  | { type: "mode"; value: Mode }
  | { type: "tick"; id: ItemId }
  | { type: "answer"; n: number; ok: boolean }
  | { type: "reload" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

const none: List = { lamp: false, bulbs: false, cable: false };
const fresh = { server: none, list: none, pending: [], next: 1, clicks: 0, refused: 0, answered: 0, outOfOrder: false, log: [] };
export const init = (): State => ({ mode: "restore", ...fresh, done: [], predict: null });

/** What the screen shows. In drop mode the pending changes are laid over the confirmed list. */
export const shown = (s: State): List => (s.mode === "drop" ? s.pending.reduce(apply, s.list) : s.list);
export const count = (l: List) => ITEMS.filter((i) => l[i.id]).length;
export const settled = (s: State) => s.answered > 0 && s.pending.length === 0;
export const wrong = (s: State) => ITEMS.filter((i) => shown(s)[i.id] !== s.server[i.id]).map((i) => i.id);
export const revealed = (s: State) => s.done.includes("lost");
const name = (id: ItemId) => ITEMS.find((i) => i.id === id)!.name;

const say = (s: State, text: string, bad = false): State => ({ ...s, log: [{ id: (s.log[0]?.id ?? 0) + 1, text, bad }, ...s.log].slice(0, 6) });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "mode": return { ...s, mode: a.value, ...fresh };
    case "reload": return s.pending.length ? s : say({ ...s, list: s.server }, "The list was loaded again.");
    case "tick": {
      if (s.mode === "wait" && s.pending.some((c) => c.id === a.id)) return s; // the box is waiting
      const packed = !shown(s)[a.id];
      const change: Change = { n: s.next, id: a.id, packed, before: s.list };
      return say({
        ...s, next: s.next + 1, clicks: s.clicks + 1, pending: [...s.pending, change],
        list: s.mode === "restore" ? apply(s.list, change) : s.list,
      }, `Sent: ${name(a.id)} ${packed ? "packed" : "not packed"}.${s.mode === "wait" ? "" : " The screen shows it already."}`);
    }
    case "answer": {
      const c = s.pending.find((x) => x.n === a.n);
      if (!c) return s;
      const pending = s.pending.filter((x) => x !== c);
      const outOfOrder = s.outOfOrder || s.pending[0] !== c;
      const before = shown(s);
      let next: State = { ...s, pending, outOfOrder, answered: s.answered + 1, refused: s.refused + (a.ok ? 0 : 1), server: a.ok ? apply(s.server, c) : s.server };
      if (a.ok) next.list = s.mode === "restore" ? s.list : apply(s.list, c);
      else if (s.mode === "restore") next.list = c.before;
      const gone = ITEMS.filter((i) => i.id !== c.id && before[i.id] !== shown(next)[i.id]).map((i) => i.name);
      next = say(next, a.ok ? `Saved: ${name(c.id)}.` : `Refused: ${name(c.id)}.${gone.length ? ` ${gone.join(" and ")} changed on the screen as well.` : ""}`, !a.ok);
      const now: Goal[] = [];
      if (ITEMS.some((i) => next.server[i.id] && !shown(next)[i.id] && !pending.some((x) => x.id === i.id))) now.push("lost");
      if (s.mode !== "wait" && settled(next) && wrong(next).length === 0) {
        if (next.refused === 1 && count(next.server) === 2) now.push("kept");
        if (next.outOfOrder && next.answered > 1) now.push("order");
        if (next.clicks === 2 && next.refused === 1 && !a.ok && !c.packed && next.server[c.id]) now.push("twice");
      }
      return { ...next, done: [...new Set([...s.done, ...now])] };
    }
  }
}
