// Purpose: after this, the reader can answer: "Which of my state variables can I remove, and what
// does it save me?"
//
// One insight: a stored copy is right only while every handler remembers it. A value that is
// worked out cannot be forgotten, and one status cannot contradict itself.
//
// Four stories play events against the state layout the reader chose. The handlers were written
// at different times, and each forgets some of the copies, as it happens in real code.

export type Slot = "lines" | "total" | "count" | "selected" | "load";
export type Choice = "store" | "derive" | "id";
export type Layout = Record<Slot, Choice>;
export const SLOTS: { id: Slot; name: string; note: string; options: { value: Choice; label: string }[] }[] = [
  { id: "lines", name: "The lines", note: "what the customer ordered", options: [{ value: "store", label: "Store" }, { value: "derive", label: "Work out" }] },
  { id: "total", name: "The total", note: "price of all lines", options: [{ value: "store", label: "Store" }, { value: "derive", label: "Work out" }] },
  { id: "count", name: "The number of items", note: "shown in the header", options: [{ value: "store", label: "Store" }, { value: "derive", label: "Work out" }] },
  { id: "selected", name: "The selected line", note: "shown in the detail panel", options: [{ value: "store", label: "Store a copy" }, { value: "id", label: "Store its id" }, { value: "derive", label: "Work out" }] },
  { id: "load", name: "Loading, failed, loaded", note: "how far the request is", options: [{ value: "store", label: "Three flags" }, { value: "id", label: "One status" }] },
];

export interface Line { id: string; name: string; cents: number; qty: number }
export const ORDER: Line[] = [
  { id: "lamp", name: "Desk lamp", cents: 4200, qty: 1 },
  { id: "cable", name: "USB cable", cents: 900, qty: 2 },
  { id: "bulb", name: "Light bulb", cents: 350, qty: 4 },
];
export const totalOf = (ls: Line[]) => ls.reduce((n, l) => n + l.cents * l.qty, 0);
export const countOf = (ls: Line[]) => ls.reduce((n, l) => n + l.qty, 0);

/** Everything the page could store. A layout reads only part of it. */
interface Store { lines: Line[]; total: number; count: number; copy: Line | null; id: string | null; isLoading: boolean; isError: boolean; hasData: boolean; status: "loading" | "failed" | "ready" }
type Ev = { type: "start" } | { type: "loaded" } | { type: "failed" } | { type: "select"; id: string } | { type: "qty"; id: string; qty: number } | { type: "remove"; id: string };

const EMPTY: Store = { lines: [], total: 0, count: 0, copy: null, id: null, isLoading: false, isError: false, hasData: false, status: "loading" };

/** The handlers of the page. The comments name what each author forgot. */
function handle(s: Store, e: Ev): Store {
  switch (e.type) {
    case "start": return { ...s, isLoading: true, status: "loading" }; // forgot isError
    case "loaded": return { ...s, lines: ORDER, total: totalOf(ORDER), count: countOf(ORDER), isLoading: false, hasData: true, status: "ready" };
    case "failed": return { ...s, isLoading: false, isError: true, status: "failed" };
    case "select": return { ...s, copy: s.lines.find((l) => l.id === e.id) ?? null, id: e.id };
    case "qty": return { ...s, lines: s.lines.map((l) => (l.id === e.id ? { ...l, qty: e.qty } : l)) }; // forgot total, count and copy
    case "remove": { const lines = s.lines.filter((l) => l.id !== e.id); return { ...s, lines, total: totalOf(lines) }; } // forgot count and copy
  }
}

export interface Screen { lines: Line[]; total: number; count: number; selected: Line | null; loading: boolean; error: boolean; data: boolean }

function show(s: Store, l: Layout): Screen {
  const lines = l.lines === "store" ? s.lines : [];
  const flags = l.load === "store";
  return {
    lines,
    total: l.total === "store" ? s.total : totalOf(lines),
    count: l.count === "store" ? s.count : countOf(lines),
    selected: l.selected === "store" ? s.copy : l.selected === "id" ? lines.find((x) => x.id === s.id) ?? null : null,
    loading: flags ? s.isLoading : s.status === "loading",
    error: flags ? s.isError : s.status === "failed",
    data: flags ? s.hasData : s.status === "ready",
  };
}

export type StoryId = "open" | "retry" | "qty" | "remove";
export const STORIES: { id: StoryId; text: string; events: Ev[] }[] = [
  { id: "open", text: "Open the order and select the lamp.", events: [{ type: "start" }, { type: "loaded" }, { type: "select", id: "lamp" }] },
  { id: "retry", text: "The first request fails. The customer tries again and it works.", events: [{ type: "start" }, { type: "failed" }, { type: "start" }, { type: "loaded" }] },
  { id: "qty", text: "Select the lamp and change its quantity from 1 to 3.", events: [{ type: "start" }, { type: "loaded" }, { type: "select", id: "lamp" }, { type: "qty", id: "lamp", qty: 3 }] },
  { id: "remove", text: "Select the bulbs and remove them.", events: [{ type: "start" }, { type: "loaded" }, { type: "select", id: "bulb" }, { type: "remove", id: "bulb" }] },
];

export const LEAN: Layout = { lines: "store", total: "derive", count: "derive", selected: "id", load: "id" };
export const FAT: Layout = { lines: "store", total: "store", count: "store", selected: "store", load: "store" };

export interface Outcome { screen: Screen; faults: string[] }
export function play(id: StoryId, l: Layout): Outcome {
  const end = STORIES.find((s) => s.id === id)!.events.reduce(handle, EMPTY);
  const screen = show(end, l), want = show(end, LEAN), faults: string[] = [];
  if (l.lines !== "store") faults.push("The page has no lines. Nothing else on it knows what was ordered.");
  else {
    if (screen.total !== want.total) faults.push(`The total says ${money(screen.total)} and the lines add up to ${money(want.total)}.`);
    if (screen.count !== want.count) faults.push(`The header says ${screen.count} items and the lines have ${want.count}.`);
    if (l.selected === "derive" && end.id) faults.push("The detail panel is empty. Only the customer's click says which line is selected.");
    else if (JSON.stringify(screen.selected) !== JSON.stringify(want.selected)) faults.push(want.selected ? `The panel shows ${screen.selected!.qty} × ${screen.selected!.name} and the list shows ${want.selected.qty}.` : `The panel still shows ${screen.selected!.name}, which was removed.`);
  }
  if (screen.error !== want.error) faults.push("An error message stands above a list that has loaded.");
  return { screen, faults };
}
export const money = (cents: number) => (cents / 100).toFixed(2);

/** How many state variables the layout needs. */
export const variables = (l: Layout): number =>
  (l.lines === "store" ? 1 : 0) + (l.total === "store" ? 1 : 0) + (l.count === "store" ? 1 : 0) + (l.selected === "derive" ? 0 : 1) + (l.load === "store" ? 3 : 1);

/** The combinations the flags can hold, or the values of one status. */
export function loadValues(l: Layout): { label: string; valid: boolean }[] {
  if (l.load !== "store") return ["loading", "failed", "ready"].map((label) => ({ label, valid: true }));
  return Array.from({ length: 8 }, (_, n) => {
    const on = ["loading", "failed", "loaded"].filter((_, i) => (n >> i) % 2 === 1);
    return { label: on.length ? on.join(" + ") : "none of them", valid: on.length === 1 };
  });
}
/** Load values, times right or wrong for each stored copy. Three of these make sense. */
export const possible = (l: Layout): number => loadValues(l).length * (["total", "count", "selected"] as const).reduce((n, k) => n * (l[k] === "store" ? 2 : 1), 1);

export type Predict = "total" | "all" | "none";
export const PREDICT_ANSWER: Predict = "all";

export interface State { layout: Layout; story: StoryId; ran: StoryId[]; tried: number; seen: boolean; predict: Predict | null }
export type Action =
  | { type: "choose"; slot: Slot; value: Choice }
  | { type: "story"; id: StoryId }
  | { type: "all" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };
export const init = (): State => ({ layout: FAT, story: "open", ran: [], tried: 0, seen: false, predict: null });
export const passed = (s: State) => STORIES.filter((x) => s.ran.includes(x.id) && play(x.id, s.layout).faults.length === 0).length;
export const solved = (s: State) => passed(s) === STORIES.length;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.seen ? s : { ...s, predict: a.value };
    // A new layout makes the old results meaningless.
    case "choose": return s.layout[a.slot] === a.value ? s : { ...s, layout: { ...s.layout, [a.slot]: a.value }, ran: [], tried: s.tried + 1 };
    case "story": return { ...s, story: a.id, ran: s.ran.includes(a.id) ? s.ran : [...s.ran, a.id], seen: s.seen || a.id === "qty" };
    case "all": {
      const first = STORIES.find((x) => play(x.id, s.layout).faults.length > 0)?.id ?? s.story;
      return { ...s, ran: STORIES.map((x) => x.id), story: s.seen ? first : "qty", seen: true };
    }
  }
}
