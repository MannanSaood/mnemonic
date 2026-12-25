// Purpose: after this, the reader can answer: "Why does my page flicker or lose input after it has
// loaded, although the HTML from the server looked right, and where do I put the part that only the
// browser knows?"
//
// One insight: the first render in the browser must repeat the HTML of the server. What only the
// browser knows (time zone, saved values) comes in a second render, after loading.
//
// The View uses the real renderToString and hydrateRoot. Only the server is simulated: the HTML is
// made in this page, with the settings of a server. This model says what React should do.

export const AT = "2026-12-24T22:30:00Z";
export type Zone = "UTC" | "Asia/Kolkata" | "America/New_York";
export const ZONES: Record<Zone, string> = { UTC: "UTC, like the server", "Asia/Kolkata": "Kolkata", "America/New_York": "New York" };
export const timeIn = (zone: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: zone }).format(new Date(AT));

export type DateFix = "raw" | "silent" | "after";
export const DATE: Record<DateFix, string> = { raw: "Format it while rendering", silent: "Same, and silence the warning", after: "UTC first, local after loading" };
export type MenuFix = "raw" | "after";
export const MENU: Record<MenuFix, string> = { raw: "Ask for the browser while rendering", after: "Read it after loading" };

export interface Setup { zone: Zone; date: DateFix; menu: MenuFix; boundary: boolean }
export interface Expected { errors: boolean; rebuilt: "nothing" | "date" | "page"; time: string; timeRight: boolean }
export const SERVER_TIME = () => timeIn("UTC");
export function expected({ zone, date, menu, boundary }: Setup): Expected {
  const differs = timeIn(zone) !== SERVER_TIME();
  const badDate = date === "raw" && differs, badMenu = menu === "raw";
  return {
    errors: badDate || badMenu,
    rebuilt: badMenu || (badDate && !boundary) ? "page" : badDate ? "date" : "nothing",
    time: date === "silent" ? SERVER_TIME() : timeIn(zone),
    timeRight: date !== "silent" || !differs,
  };
}

/** What the View found out after React had taken over. */
export interface Result { errors: number; kept: { date: boolean; page: boolean }; noteBefore: string; noteAfter: string; time: string; deadClicks: number }
export type Goal = "dead" | "lost" | "silent" | "clean";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "dead", text: "Press the button while the page looks ready and is not." },
  { id: "lost", text: "Lose a note that you typed before the JavaScript arrived." },
  { id: "silent", text: "Get rid of the error and leave a wrong time on the screen." },
  { id: "clean", text: "Outside UTC: no error, the note is kept, and the time is right." },
];
export type Predict = "patch" | "rebuild" | "nothing";
export const PREDICT_ANSWER: Predict = "rebuild";
export type Phase = "none" | "html" | "live";
export interface State { setup: Setup; phase: Phase; deadClicks: number; pays: number; result: Result | null; visits: number; done: Goal[]; predict: Predict | null }
export type Action =
  | { type: "setup"; value: Partial<Setup> }
  | { type: "open" }
  | { type: "dead" }
  | { type: "live"; result: Omit<Result, "deadClicks"> }
  | { type: "pay" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };
export const init = (): State => ({ setup: { zone: "Asia/Kolkata", date: "raw", menu: "after", boundary: false }, phase: "none", deadClicks: 0, pays: 0, result: null, visits: 0, done: [], predict: null });
export const revealed = (s: State) => s.result !== null && s.result.errors > 0 || s.done.includes("lost");
const add = (s: State, ...now: Goal[]): State => ({ ...s, done: [...new Set([...s.done, ...now])] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "setup": return { ...s, setup: { ...s.setup, ...a.value }, phase: "none", result: null, deadClicks: 0, pays: 0 };
    case "open": return { ...s, phase: "html", result: null, deadClicks: 0, pays: 0, visits: s.visits + 1 };
    case "dead": return s.phase === "html" ? add({ ...s, deadClicks: s.deadClicks + 1 }, "dead") : s;
    case "pay": return { ...s, pays: s.pays + 1 };
    case "live": {
      if (s.phase !== "html") return s;
      const r: Result = { ...a.result, deadClicks: s.deadClicks }, now: Goal[] = [];
      if (r.noteBefore && r.noteAfter !== r.noteBefore) now.push("lost");
      const right = r.time === timeIn(s.setup.zone);
      if (s.setup.date === "silent" && !right && r.errors === 0) now.push("silent");
      if (s.setup.zone !== "UTC" && r.errors === 0 && right && r.noteBefore && r.noteAfter === r.noteBefore) now.push("clean");
      return add({ ...s, phase: "live", result: r }, ...now);
    }
  }
}
