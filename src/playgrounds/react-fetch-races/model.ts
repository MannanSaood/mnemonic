// Purpose: after this, the reader can answer: "Why does my search sometimes show the list for a
// text that is no longer in the box, and what does an ignore flag save compared with cancelling?"
//
// One insight: whoever answers last writes last. Two requests and one variable are enough for a
// race. The guard belongs to the request: once a newer one exists, its answer no longer counts.
//
// The View runs a real useEffect against a small simulated server (timers in this page) and
// reports what happened. This model keeps the record and judges it.

export const CUSTOMERS = ["Amara Obi", "Andre Silva", "Ann Berg", "Anna Costa", "Tomas Lind"];
export const find = (q: string) => (q === "" ? [] : CUSTOMERS.filter((c) => c.toLowerCase().startsWith(q.toLowerCase())));

export type Guard = "none" | "ignore" | "cancel";
export const GUARD: Record<Guard, string> = { none: "None", ignore: "Ignore old replies", cancel: "Cancel old requests" };

/** How long the server works on a text with one, two, and three or more letters, in ms. */
export type Delays = [number, number, number];
export const MOBILE: Delays = [2000, 1200, 400];
export const LAPTOP: Delays = [100, 100, 100];
export const delayFor = (q: string, d: Delays) => d[Math.min(Math.max(q.length, 1), 3) - 1];

export interface Asked { id: number; query: string; delay: number; state: "waiting" | "shown" | "ignored" | "cancelled"; worked: number }
export type Goal = "wrong" | "lucky" | "ignore" | "cancel";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "wrong", text: "End with a list that does not fit the text in the box." },
  { id: "lucky", text: "End with the right list and no guard at all." },
  { id: "ignore", text: "Let an old reply arrive last and still show the right list." },
  { id: "cancel", text: "Save the server some work." },
];
export type Predict = "ann" | "a" | "none";
export const PREDICT_ANSWER: Predict = "a";

export interface State {
  guard: Guard; delays: Delays; query: string; asked: Asked[]; shownFor: string | null;
  done: Goal[]; predict: Predict | null; wrongRuns: number;
}
export type Action =
  | { type: "guard"; value: Guard }
  | { type: "delays"; value: Delays }
  | { type: "query"; value: string }
  | { type: "asked"; id: number; query: string; delay: number }
  | { type: "replied"; id: number; used: boolean }
  | { type: "cancelled"; id: number; after: number }
  | { type: "clear" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

const empty = { query: "", asked: [], shownFor: null };
export const init = (): State => ({ guard: "none", delays: MOBILE, ...empty, done: [], predict: null, wrongRuns: 0 });
export const waiting = (s: State) => s.asked.some((a) => a.state === "waiting");
/** Nothing is on its way any more, so what the screen shows will stay. */
export const settled = (s: State) => s.asked.length > 0 && !waiting(s);
export const wrong = (s: State) => s.shownFor !== null && s.shownFor !== s.query;
export const revealed = (s: State) => s.done.includes("wrong");
export const work = (s: State) => s.asked.reduce((n, a) => n + a.worked, 0);
export const saved = (s: State) => s.asked.reduce((n, a) => n + (a.state === "cancelled" ? a.delay - a.worked : 0), 0);

function judge(s: State): State {
  if (!settled(s) || s.asked.length < 2) return s;
  const now: Goal[] = [];
  if (wrong(s)) now.push("wrong");
  else if (s.guard === "none") now.push("lucky");
  if (s.guard === "ignore" && !wrong(s) && s.asked.some((a) => a.state === "ignored")) now.push("ignore");
  if (saved(s) > 0) now.push("cancel");
  return { ...s, wrongRuns: s.wrongRuns + (wrong(s) ? 1 : 0), done: [...new Set([...s.done, ...now])] };
}

export function step(s: State, a: Action): State {
  const set = (id: number, change: Partial<Asked>) => s.asked.map((r) => (r.id === id ? { ...r, ...change } : r));
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "guard": return { ...s, guard: a.value, ...empty };
    case "delays": return { ...s, delays: a.value, ...empty };
    case "clear": return { ...s, ...empty };
    case "query": return { ...s, query: a.value };
    case "asked": return { ...s, asked: [...s.asked, { id: a.id, query: a.query, delay: a.delay, state: "waiting", worked: 0 }] };
    case "replied": {
      const r = s.asked.find((x) => x.id === a.id);
      if (!r || r.state !== "waiting") return s;
      return judge({ ...s, shownFor: a.used ? r.query : s.shownFor, asked: set(a.id, { state: a.used ? "shown" : "ignored", worked: r.delay }) });
    }
    case "cancelled": {
      const r = s.asked.find((x) => x.id === a.id);
      if (!r || r.state !== "waiting") return s;
      return { ...s, asked: set(a.id, { state: "cancelled", worked: Math.min(r.delay, Math.max(0, Math.round(a.after))) }) };
    }
  }
}

/** What the last screen shows when "a", "an", "ann" are typed with this gap between the letters. */
export function outcome(delays: Delays, guard: Guard, gap = 300): string {
  const texts = ["a", "an", "ann"];
  if (guard !== "none") return "ann";
  return texts.map((q, i) => ({ q, at: i * gap + delayFor(q, delays) })).reduce((x, y) => (y.at >= x.at ? y : x)).q;
}
