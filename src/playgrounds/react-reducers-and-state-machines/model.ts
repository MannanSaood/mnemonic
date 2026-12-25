// Purpose: after this, the reader can answer: "A reply arrives after the user cancelled. Where do I
// put the rule for it, and how do I test every order of events?"
//
// One insight: with all rules in one function of state and event, a list of events is a test. You
// can run every story and find those that break a promise.
//
// The reader edits the rules of a checkout. check() plays each story of up to five events that can
// happen: the bank answers each payment once.

export type Status = "cart" | "paying" | "paid" | "failed" | "cancelled" | "refund";
export type Ev = "pay" | "ok" | "no" | "cancel";
export const STATUS: Record<Status, string> = { cart: "in the cart", paying: "paying", paid: "paid", failed: "failed", cancelled: "cancelled", refund: "refund due" };
export const EVENT: Record<Ev, string> = { pay: "pay pressed", ok: "payment succeeded", no: "payment failed", cancel: "order cancelled" };
export const STATES = Object.keys(STATUS) as Status[];
export const EVENTS = Object.keys(EVENT) as Ev[];

export type To = Status | "ignore";
export type Rules = Record<Status, Record<Ev, To>>;
/** What each handler has in mind when it sets the status without looking. */
export const TARGET: Record<Ev, Status> = { pay: "paying", ok: "paid", no: "failed", cancel: "cancelled" };
const row = (r: Partial<Record<Ev, To>> = {}): Record<Ev, To> => ({ pay: "ignore", ok: "ignore", no: "ignore", cancel: "ignore", ...r });

export const NAIVE: Rules = Object.fromEntries(STATES.map((s) => [s, { ...TARGET }])) as unknown as Rules;
export const GOOD: Rules = {
  cart: row({ pay: "paying", cancel: "cancelled" }),
  paying: row({ ok: "paid", no: "failed", cancel: "cancelled" }),
  paid: row(),
  failed: row({ pay: "paying", cancel: "cancelled" }),
  cancelled: row({ ok: "refund" }),
  refund: row(),
};
/** The choices in a cell: what the handler has in mind, nothing, or a refund for money that arrived. */
export const choices = (e: Ev): To[] => (e === "ok" ? [TARGET[e], "ignore", "refund"] : [TARGET[e], "ignore"]);

export const next = (rules: Rules, s: Status, e: Ev): Status => (rules[s][e] === "ignore" ? s : (rules[s][e] as Status));

/** The world around the page: what the customer and the bank really did. */
interface World { status: Status; open: number; charged: number; cancelled: boolean }
export interface Frame extends World { event: Ev; happened: boolean }
const START: World = { status: "cart", open: 0, charged: 0, cancelled: false };

function advance(rules: Rules, w: World, event: Ev): Frame {
  if ((event === "ok" || event === "no") && w.open === 0) return { ...w, event, happened: false }; // no payment to answer
  const accepted = rules[w.status][event] !== "ignore";
  return {
    event, happened: true, status: next(rules, w.status, event),
    open: w.open + (event === "pay" ? (accepted ? 1 : 0) : event === "cancel" ? 0 : -1),
    charged: w.charged + (event === "ok" ? 1 : 0),
    cancelled: w.cancelled || (event === "cancel" && accepted),
  };
}
export function play(rules: Rules, story: Ev[]): Frame[] {
  const out: Frame[] = [];
  for (const e of story) out.push(advance(rules, out.at(-1) ?? START, e));
  return out;
}

export type PromiseId = "cancelled" | "money" | "once" | "paid" | "works";
export const PROMISES: Record<PromiseId, string> = {
  cancelled: "A cancelled order never becomes paid or failed again.",
  money: "Money for a cancelled order is marked for refund.",
  once: "One order is never charged twice.",
  paid: "An order that was charged and not cancelled says paid.",
  works: "The normal way works: pay and get paid, try again after a failure, or cancel.",
};
export function broken(frames: Frame[]): PromiseId[] {
  const end = frames.at(-1);
  if (!end) return [];
  const out: PromiseId[] = [];
  if (end.cancelled && !["cancelled", "refund"].includes(end.status)) out.push("cancelled");
  if (end.cancelled && end.charged > 0 && end.status !== "refund") out.push("money");
  if (end.charged > 1) out.push("once");
  if (end.charged > 0 && !end.cancelled && end.status !== "paid") out.push("paid");
  return out;
}

/** Rules that ignore everything are never wrong about late events, so the normal way is checked too. */
const NORMAL: [Ev[], Status][] = [
  [["pay", "ok"], "paid"], [["pay", "no", "pay", "ok"], "paid"], [["cancel"], "cancelled"], [["pay", "cancel"], "cancelled"], [["pay", "no", "cancel"], "cancelled"],
];

export const LONGEST = 5;
export interface Report { stories: number; bad: number; example: Ev[] | null; promise: PromiseId | null }
/** Plays every story that can happen, shortest first. */
export function check(rules: Rules): Report {
  const r: Report = { stories: 0, bad: 0, example: null, promise: null };
  let level: { story: Ev[]; last: World }[] = [{ story: [], last: START }];
  for (let n = 1; n <= LONGEST; n++) {
    const longer: typeof level = [];
    for (const { story, last } of level) for (const e of EVENTS) {
      const f = advance(rules, last, e);
      if (!f.happened) continue;
      const s = [...story, e], faults = broken([f]);
      r.stories++;
      if (faults.length) { r.bad++; r.example ??= s; r.promise ??= faults[0]; }
      longer.push({ story: s, last: f });
    }
    level = longer;
  }
  const stuck = NORMAL.filter(([story, want]) => play(rules, story).at(-1)!.status !== want);
  if (stuck.length && r.bad === 0) return { ...r, bad: stuck.length, example: stuck[0][0], promise: "works" };
  return r;
}

export type Predict = "cancelled" | "failed" | "error";
export const PREDICT_ANSWER: Predict = "failed";
export const MAX = 6;
export interface State { rules: Rules; story: Ev[]; edits: number; report: Report | null; first: Report | null; predict: Predict | null; seen: boolean }
export type Action =
  | { type: "add"; event: Ev }
  | { type: "remove"; index: number }
  | { type: "earlier"; index: number }
  | { type: "load"; story: Ev[] }
  | { type: "rule"; status: Status; event: Ev }
  | { type: "check" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({ rules: NAIVE, story: ["pay"], edits: 0, report: null, first: null, predict: null, seen: false });
/** The prediction is answered once the reader has played the late failure. */
const look = (s: State): State => ({ ...s, seen: s.seen || s.story.join().startsWith("pay,cancel,no") });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.seen ? s : { ...s, predict: a.value };
    case "add": return s.story.length < MAX ? look({ ...s, story: [...s.story, a.event] }) : s;
    case "remove": return look({ ...s, story: s.story.filter((_, i) => i !== a.index) });
    case "earlier": {
      if (a.index < 1) return s;
      const story = [...s.story];
      [story[a.index - 1], story[a.index]] = [story[a.index], story[a.index - 1]];
      return look({ ...s, story });
    }
    case "load": return look({ ...s, story: a.story.slice(0, MAX) });
    case "rule": {
      const list = choices(a.event), to = list[(list.indexOf(s.rules[a.status][a.event]) + 1) % list.length];
      return { ...s, rules: { ...s.rules, [a.status]: { ...s.rules[a.status], [a.event]: to } }, edits: s.edits + 1, report: null };
    }
    case "check": { const report = check(s.rules); return { ...s, report, first: s.first ?? report }; }
  }
}
