// Purpose: after this, the reader can answer: "How should my test find a button and what should it
// check, so that it stays quiet when I tidy up and speaks when something is broken?"
//
// One insight: a test that uses what the user uses breaks only when the user is affected. Looking
// inside gives false alarms, and it misses faults that only show on the screen.
//
// A small simulation: the screen is a few facts, and the two choices build a real check on them.

export type VersionId = "original" | "reducer" | "css" | "moved" | "div" | "silent" | "wording";
export type Kind = "same" | "tidy" | "bug" | "wish";
export interface Version {
  name: string; kind: Kind; what: string;
  tag: "button" | "div"; cls: string; label: string;
  /** What the component keeps inside after a payment. */
  inside: string;
  /** Whether the message appears after a payment. */
  says: boolean;
}
const ORIGINAL: Version = { name: "As it is", kind: "same", what: "A button, a class name, a state called paid, and a message.", tag: "button", cls: "btn-pay", label: "Pay", inside: "paid: true", says: true };
export const VERSIONS: Record<VersionId, Version> = {
  original: ORIGINAL,
  reducer: { ...ORIGINAL, name: "State in a reducer", kind: "tidy", what: "paid: true becomes status: \"paid\".", inside: "status: \"paid\"" },
  css: { ...ORIGINAL, name: "New class names", kind: "tidy", what: "The styles move to a module with generated names.", cls: "Checkout_pay_x7f2" },
  moved: { ...ORIGINAL, name: "Logic in a hook", kind: "tidy", what: "The component itself keeps nothing any more.", inside: "nothing" },
  div: { ...ORIGINAL, name: "A div with a click", kind: "bug", what: "The button is a div now. The Tab key passes over it.", tag: "div" },
  silent: { ...ORIGINAL, name: "Message forgotten", kind: "bug", what: "The payment works, and the screen does not say so.", says: false },
  wording: { ...ORIGINAL, name: "Other wording", kind: "wish", what: "The button says Pay now, because somebody asked for it.", label: "Pay now" },
};
export const IDS = Object.keys(VERSIONS) as VersionId[];

export type Find = "class" | "testid" | "text" | "role";
export const FIND: Record<Find, { label: string; code: string }> = {
  class: { label: "By class name", code: `container.querySelector(".btn-pay")` },
  testid: { label: "By test id", code: `screen.getByTestId("pay")` },
  text: { label: "By its text", code: `screen.getByText("Pay")` },
  role: { label: "By role and name", code: `screen.getByRole("button", { name: "Pay" })` },
};
export type Check = "state" | "screen";
export const CHECK: Record<Check, { label: string; code: string }> = {
  state: { label: "The state inside", code: "expect(stateOf(Checkout).paid).toBe(true)" },
  screen: { label: "The message on the screen", code: `expect(await screen.findByText("Paid. Thank you.")).toBeVisible()` },
};

export interface Outcome { pass: boolean; why: string }
export function runTest(find: Find, check: Check, v: Version): Outcome {
  const found: Record<Find, boolean> = { class: v.cls === "btn-pay", testid: true, text: v.label === "Pay", role: v.tag === "button" && v.label === "Pay" };
  if (!found[find]) return { pass: false, why: find === "class" ? "nothing has the class btn-pay" : find === "text" ? "nothing says exactly Pay" : v.tag === "div" ? "no button is called Pay, only a div" : "no button is called Pay" };
  if (check === "state") return v.inside === "paid: true" ? { pass: true, why: "paid is true" } : { pass: false, why: "there is no state called paid" };
  return v.says ? { pass: true, why: "the message is there" } : { pass: false, why: "no message appeared" };
}
export type Verdict = "right" | "alarm" | "miss" | "look";
export const VERDICTS: Record<Verdict, string> = { right: "right", alarm: "false alarm", miss: "bug missed", look: "asks to be updated" };
export function verdict(kind: Kind, pass: boolean): Verdict {
  if (kind === "bug") return pass ? "miss" : "right";
  if (pass) return "right";
  return kind === "wish" ? "look" : "alarm";
}
export const count = (find: Find, check: Check, v: Verdict) => IDS.filter((i) => verdict(VERSIONS[i].kind, runTest(find, check, VERSIONS[i]).pass) === v).length;

export type Goal = "alarms" | "div" | "silent" | "good";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "alarms", text: "Build a test that complains about all three refactorings." },
  { id: "div", text: "Let the div with a click get past your test." },
  { id: "silent", text: "Let the forgotten message get past your test." },
  { id: "good", text: "No false alarm, and both bugs are found." },
];
export type Predict = "pass" | "fail";
export const PREDICT_ANSWER: Predict = "pass";
export interface State { find: Find; check: Check; ran: boolean; runs: number; shown: VersionId; done: Goal[]; predict: Predict | null }
export type Action =
  | { type: "find"; value: Find }
  | { type: "check"; value: Check }
  | { type: "run" }
  | { type: "show"; id: VersionId }
  | { type: "predict"; value: Predict }
  | { type: "reset" };
export const init = (): State => ({ find: "class", check: "state", ran: false, runs: 0, shown: "original", done: [], predict: null });
export const revealed = (s: State) => s.done.includes("div");

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "show": return { ...s, shown: a.id };
    case "find": return { ...s, find: a.value, ran: false };
    case "check": return { ...s, check: a.value, ran: false };
    case "run": {
      const now: Goal[] = [], alarms = count(s.find, s.check, "alarm"), pass = (id: VersionId) => runTest(s.find, s.check, VERSIONS[id]).pass;
      if (alarms === 3) now.push("alarms");
      if (pass("div")) now.push("div");
      if (pass("silent")) now.push("silent");
      if (alarms === 0 && !pass("div") && !pass("silent")) now.push("good");
      return { ...s, ran: true, runs: s.runs + 1, done: [...new Set([...s.done, ...now])] };
    }
  }
}
