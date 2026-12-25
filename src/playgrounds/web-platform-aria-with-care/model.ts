// Purpose: after this, the reader can answer "what do I owe when I write role=tab?"
// Insight: a role changes what the user expects and nothing about what the element does. Three plain buttons
// serve a user better than three tabs whose keys and states are missing.
//
// The view builds real tabs from the same settings. This model plays the test user, who does what works
// with the thing that was announced.

export type Part = "state" | "keys" | "stop" | "link" | "panel";
export const PARTS: Part[] = ["state", "keys", "stop", "link", "panel"];
export type Role = "button" | "tab";
export interface Setting { role: Role; parts: Record<Part, boolean> }

/** Plain buttons owe nothing. One state makes them complete. */
export const owes = (role: Role): Part[] => (role === "tab" ? PARTS : ["state"]);

export interface Step { task: string; does: string; ok: boolean; result: string }

export function trial({ role, parts: p }: Setting): Step[] {
  const tab = role === "tab";
  return [
    { task: "Find out which part is open", does: tab ? "Listens to the three tabs" : "Listens to the three buttons", ok: p.state, result: p.state ? (tab ? "Hears “selected” at one of them." : "Hears “pressed” at one of them.") : "All three sound the same." },
    { task: "Go to the next one", does: tab ? "Presses the right arrow, as with every tab" : "Presses Tab, as with every button", ok: !tab || p.keys, result: !tab || p.keys ? "Reaches Addresses." : "Nothing moves." },
    { task: "Open it", does: tab && p.keys ? "It is open already" : "Presses Enter", ok: true, result: "The addresses are shown." },
    { task: "Go into the content", does: "Presses Tab once", ok: tab ? p.stop && p.panel : true, result: tab ? (!p.stop ? "Lands on the next tab, not in the content." : p.panel ? "Is in the content." : "Jumps over the content, because nothing in it can have focus.") : "Goes on to Devices, as expected, and then to the text below." },
    { task: "Know which part this is", does: "Listens", ok: tab ? p.link && p.panel : true, result: tab ? (p.link && p.panel ? "Hears “Addresses, tab panel”." : "Hears a text without a title.") : "Hears the heading “Addresses”." },
  ];
}
export const score = (s: Setting) => trial(s).filter((t) => t.ok).length;

export interface Run { role: Role; kept: number; score: number }
export interface State { set: Setting; runs: Run[]; shown: Step[] | null; selected: number; prediction: "better" | "same" | "worse" | null }
export type Action =
  | { type: "role"; role: Role }
  | { type: "part"; part: Part }
  | { type: "try" }
  | { type: "select"; at: number }
  | { type: "predict"; value: "better" | "same" | "worse" }
  | { type: "reset" };

const none: Record<Part, boolean> = { state: false, keys: false, stop: false, link: false, panel: false };
export const init = (): State => ({ set: { role: "button", parts: none }, runs: [], shown: null, selected: 0, prediction: null });
/** The role alone has been tried. */
export const triedRole = (s: State) => s.runs.some((r) => r.role === "tab");

export function moveTo(key: string, at: number, count: number): number | null {
  return key === "ArrowRight" ? (at + 1) % count : key === "ArrowLeft" ? (at + count - 1) % count : key === "Home" ? 0 : key === "End" ? count - 1 : null;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "role": return { ...s, set: { role: a.role, parts: none }, shown: null };
    case "part": return { ...s, set: { ...s.set, parts: { ...s.set.parts, [a.part]: !s.set.parts[a.part] } }, shown: null };
    case "try": return { ...s, shown: trial(s.set), runs: [...s.runs, { role: s.set.role, kept: owes(s.set.role).filter((p) => s.set.parts[p]).length, score: score(s.set) }] };
    case "select": return { ...s, selected: a.at };
    case "predict": return triedRole(s) ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
