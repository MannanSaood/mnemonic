// Purpose: after this, the reader can answer: "Which three questions do I have to answer for data
// that came from a server, and what does each answer cost in requests and in wrong seconds?"
//
// One insight: data from a server is a copy, so a screen that holds it is a cache. Name the entry
// (key), say how old is too old (stale time), and say what makes it invalid (your own change).
//
// A small simulation of two minutes on one screen. Replies take no time here, so every wrong second
// comes from the rules and none from the network.

export const LENGTH = 120;
export type WidgetId = "badge" | "panel" | "invoice";
/** When each widget is on the screen, in seconds: from (included) to (excluded). */
export const WIDGETS: Record<WidgetId, { name: string; open: [number, number][] }> = {
  badge: { name: "Page header", open: [[0, LENGTH]] },
  panel: { name: "Order panel", open: [[10, 50], [70, LENGTH]] },
  invoice: { name: "Invoice box", open: [[40, LENGTH]] },
};
export const IDS = Object.keys(WIDGETS) as WidgetId[];
/** The agent packs the order in the panel. */
export const OWN_EDIT = 30;
/** The agent comes back from another window. */
export const FOCUS = [60, 100];
export const STATUS = ["new", "packed", "sent"] as const;

export type Store = "copies" | "shared";
export interface Rules { store: Store; stale: number; focus: boolean; invalidate: boolean; poll: boolean }
export const STALE = [0, 10, 30, 60, Infinity];
export const POLL = 15;

export interface Run {
  /** For each widget and second: the version it shows, or null while it is not on the screen. */
  shows: Record<WidgetId, (number | null)[]>;
  truth: number[]; requests: { at: number; why: string }[]; wrong: number; disagree: number;
}
export const isOpen = (id: WidgetId, t: number) => WIDGETS[id].open.some(([a, b]) => t >= a && t < b);

export function simulate(r: Rules, sentAt: number): Run {
  const shows = { badge: [], panel: [], invoice: [] } as Run["shows"];
  const truth: number[] = [], requests: Run["requests"] = [];
  const own: Partial<Record<WidgetId, number>> = {};
  let entry: { version: number; at: number } | null = null;
  let wrong = 0, disagree = 0, server = 0;
  const load = (t: number, why: string) => { requests.push({ at: t, why }); entry = { version: server, at: t }; };
  const old = (t: number) => entry === null || t - entry.at >= r.stale;

  for (let t = 0; t < LENGTH; t++) {
    if (t === OWN_EDIT) server = Math.max(server, 1);
    if (t === sentAt) server = 2;
    for (const id of IDS) {
      if (!WIDGETS[id].open.some(([from]) => from === t)) continue;
      if (r.store === "copies") { requests.push({ at: t, why: `${WIDGETS[id].name} opens` }); own[id] = server; }
      else if (old(t)) load(t, `${WIDGETS[id].name} opens`);
    }
    if (r.store === "copies") { if (t === OWN_EDIT) own.panel = server; }
    else {
      if (t === OWN_EDIT && r.invalidate) load(t, "own change");
      if (FOCUS.includes(t) && r.focus && old(t)) load(t, "back in the window");
      if (r.poll && t > 0 && t % POLL === 0 && entry!.at !== t) load(t, `every ${POLL} s`);
    }
    truth.push(server);
    const visible: number[] = [];
    for (const id of IDS) {
      const v = !isOpen(id, t) ? null : r.store === "copies" ? own[id]! : entry!.version;
      shows[id].push(v);
      if (v !== null) { visible.push(v); if (v !== server) wrong++; }
    }
    if (new Set(visible).size > 1) disagree++;
  }
  return { shows, truth, requests, wrong, disagree };
}

export type Goal = "disagree" | "cheap" | "own" | "good";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "disagree", text: "Have two widgets show a different status at the same moment." },
  { id: "cheap", text: "Run the two minutes with a single request, and see the price." },
  { id: "own", text: "Never show the agent an old status after their own change." },
  { id: "good", text: "At most 4 requests and at most 60 wrong seconds." },
];
/** Seconds after the own change in which a widget still shows the status from before it. */
export const forgotOwn = (run: Run) => IDS.reduce((n, id) => n + run.shows[id].filter((v, t) => v === 0 && run.truth[t] > 0).length, 0);

export type Predict = "new" | "old" | "none";
export const PREDICT_ANSWER: Predict = "old";
export interface State { rules: Rules; sentAt: number; at: number; played: boolean; done: Goal[]; predict: Predict | null; tried: number }
export type Action =
  | { type: "rules"; value: Partial<Rules> }
  | { type: "sent"; value: number }
  | { type: "look"; at: number }
  | { type: "play" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };
export const init = (): State => ({ rules: { store: "copies", stale: 0, focus: false, invalidate: false, poll: false }, sentAt: 80, at: 45, played: false, done: [], predict: null, tried: 0 });
export const revealed = (s: State) => s.played;

function judge(s: State): State {
  if (!s.played) return s;
  const run = simulate(s.rules, s.sentAt), now: Goal[] = [];
  if (run.disagree > 0) now.push("disagree");
  if (run.requests.length === 1) now.push("cheap");
  if (forgotOwn(run) === 0) now.push("own");
  if (run.requests.length <= 4 && run.wrong <= 60) now.push("good");
  return { ...s, tried: s.tried + 1, done: [...new Set([...s.done, ...now])] };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.played ? s : { ...s, predict: a.value };
    case "play": return s.played ? s : judge({ ...s, played: true });
    case "look": return { ...s, at: a.at };
    case "rules": return judge({ ...s, rules: { ...s.rules, ...a.value } });
    case "sent": return judge({ ...s, sentAt: a.value });
  }
}
