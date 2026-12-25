// Purpose: after this, the reader can answer: "One widget crashes. What can my users still do, and
// where must the boundary be so that they can do the most important thing?"
//
// One insight: an error while rendering removes everything up to the next boundary above it. The
// place of the boundary decides how much a small fault takes along. Errors in click handlers and
// timers never arrive there.
//
// The View uses real React error boundaries and throws real errors. This model keeps the record.

export type Place = "none" | "app" | "widgets";
export const PLACES: Record<Place, string> = { none: "No boundary", app: "One around the page", widgets: "One around each widget" };
export type Where = "click" | "timer";
export const WIDGETS = ["Balance", "Transfer", "Spending chart"] as const;
export const standing = (broken: State["broken"]) => (broken === "page" ? [] : broken === "chart" ? WIDGETS.slice(0, 2) : [...WIDGETS]);

export type Goal = "hide" | "work" | "outside" | "back";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "hide", text: "Type an amount, then let the chart take the transfer form with it." },
  { id: "work", text: "Send a transfer while the chart is broken." },
  { id: "outside", text: "Throw an error that no boundary catches." },
  { id: "back", text: "Repair the data and bring the chart back, without losing the amount." },
];
export type Predict = "chart" | "page" | "nothing";
export const PREDICT_ANSWER: Predict = "page";
export interface State {
  place: Place; data: boolean; broken: "chart" | "page" | null; typed: string; lost: string; sent: number;
  outside: Where[]; crashes: number; visit: number; done: Goal[]; predict: Predict | null;
}
export type Action =
  | { type: "place"; value: Place }
  | { type: "data"; value: boolean }
  | { type: "caught" }
  | { type: "retry" }
  | { type: "reload" }
  | { type: "typed"; value: string }
  | { type: "send" }
  | { type: "outside"; where: Where }
  | { type: "predict"; value: Predict }
  | { type: "reset" };
export const init = (): State => ({ place: "none", data: true, broken: null, typed: "", lost: "", sent: 0, outside: [], crashes: 0, visit: 0, done: [], predict: null });
export const revealed = (s: State) => s.crashes > 0;
const add = (s: State, ...now: (Goal | false)[]): State => ({ ...s, done: [...new Set([...s.done, ...now.filter((g) => g !== false)])] });
/** A new page: everything typed is gone, and nothing has crashed yet. */
const fresh = (s: State): State => ({ ...s, broken: null, typed: "", lost: "", sent: 0, visit: s.visit + 1 });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return { ...init(), visit: s.visit + 1 };
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "place": return fresh({ ...s, place: a.value, data: true, outside: [] });
    case "data": return { ...s, data: a.value };
    case "typed": return { ...s, typed: a.value };
    case "send": return s.typed && s.broken !== "page" ? add({ ...s, sent: s.sent + 1 }, s.broken === "chart" && "work") : s;
    case "outside": return add({ ...s, outside: [...s.outside, a.where] }, "outside");
    case "reload": return fresh(s);
    // React called the boundary: the nearest one above the chart.
    case "caught": {
      const crashes = s.crashes + 1;
      if (s.place === "widgets") return { ...s, crashes, broken: "chart" };
      return add({ ...s, crashes, broken: "page", lost: s.typed, typed: "" }, s.typed !== "" && "hide");
    }
    case "retry": return add({ ...s, broken: null }, s.broken === "chart" && s.data && s.typed !== "" && "back");
  }
}
