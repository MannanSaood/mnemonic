// Purpose: after this, the reader can answer: "Why does a screen that is changed by hand go wrong,
// and why can a described screen not?"
//
// One insight: five on/off facts combine in 32 ways. Handlers that change the screen must each be
// right for every combination they can meet. One function from facts to screen is right for all.
//
// Two payment forms get the same events. "hand" patches its screen in each handler. "view" keeps
// facts and calls view(facts).

export interface Facts { card: boolean; sending: boolean; declined: boolean; paid: boolean; online: boolean }
export interface Screen { payOn: boolean; spinner: boolean; error: boolean; receipt: boolean; notice: boolean }
export type EventId = "card" | "clear" | "pay" | "no" | "yes" | "drop" | "back";
export type SideId = "hand" | "view";

export const FACTS: (keyof Facts)[] = ["card", "sending", "declined", "paid", "online"];
export const EVENTS: Record<EventId, string> = {
  card: "Type a full card number", clear: "Clear the card", pay: "Press Pay",
  no: "Bank says no", yes: "Bank says yes", drop: "Connection drops", back: "Connection returns",
};
/** The handlers that look right and are not. The reader can repair each one. */
export const FRAGILE: EventId[] = ["card", "no", "back"];

export const START: Facts = { card: false, sending: false, declined: false, paid: false, online: true };

/** The whole described form. */
export const view = (f: Facts): Screen => ({
  payOn: f.card && f.online && !f.sending && !f.paid,
  spinner: f.sending,
  error: f.declined,
  receipt: f.paid,
  notice: !f.online,
});

/** What happened, as facts. Both forms live in the same world. */
export function happen(f: Facts, e: EventId): Facts {
  switch (e) {
    case "card": return { ...f, card: true, declined: false };
    case "clear": return { ...f, card: false, declined: false };
    case "pay": return { ...f, sending: true, declined: false };
    case "no": return { ...f, sending: false, declined: true };
    case "yes": return { ...f, sending: false, paid: true };
    case "drop": return { ...f, online: false };
    case "back": return { ...f, online: true };
  }
}

/** The handlers of the form that is changed by hand. Each knows only its own event. */
export function patch(s: Screen, e: EventId, f: Facts, repaired: EventId[]): Screen {
  const payOn = repaired.includes(e) ? view(f).payOn : true;
  switch (e) {
    case "card": return { ...s, payOn, error: false };
    case "clear": return { ...s, payOn: false, error: false };
    case "pay": return { ...s, payOn: false, spinner: true, error: false };
    case "no": return { ...s, payOn, spinner: false, error: true };
    case "yes": return { ...s, payOn: false, spinner: false, receipt: true };
    case "drop": return { ...s, payOn: false, notice: true };
    case "back": return { ...s, payOn, notice: false };
  }
}

export const same = (a: Screen, b: Screen) => (Object.keys(a) as (keyof Screen)[]).every((k) => a[k] === b[k]);
export const bits = (f: Facts): number => FACTS.reduce((n, k, i) => n + (f[k] ? 2 ** i : 0), 0);
export const fromBits = (n: number): Facts => Object.fromEntries(FACTS.map((k, i) => [k, (n >> i) % 2 === 1])) as unknown as Facts;

/** Can this happen at all, whatever the screen says? */
export const possible = (f: Facts, e: EventId): boolean => {
  if (e === "no" || e === "yes") return f.sending;
  if (f.paid) return e === "drop" ? f.online : e === "back" ? !f.online : false;
  if (e === "card") return !f.card;
  if (e === "clear") return f.card;
  if (e === "drop") return f.online;
  if (e === "back") return !f.online;
  return true;
};

/** Charges that a press on Pay sends although the facts forbid it. */
export type Fault = "twice" | "offline" | "nocard";
export const faultOf = (f: Facts): Fault | null => (f.sending ? "twice" : !f.online ? "offline" : !f.card ? "nocard" : null);
export const FAULT: Record<Fault, string> = {
  twice: "A second payment went out while the first was running. The customer pays twice.",
  offline: "A payment was sent without a connection. The customer waits for an answer that cannot come.",
  nocard: "A payment was sent without a card number.",
};

export type Predict = "off" | "on" | "gone";
export const PREDICT_ANSWER: Predict = "on";

export interface State {
  facts: Facts;
  hand: Screen;
  repaired: EventId[];
  tape: { event: EventId; wrong: boolean }[];
  /** Combinations of facts met so far, and those in which the hand-changed screen was wrong. */
  met: number[];
  wrong: number[];
  faults: Fault[];
  blame: EventId[];
  message: string | null;
  predict: Predict | null;
}
export type Action =
  | { type: "event"; event: EventId }
  | { type: "press"; side: SideId }
  | { type: "repair"; event: EventId }
  | { type: "again" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export const init = (): State => ({
  facts: START, hand: view(START), repaired: [], tape: [], met: [bits(START)], wrong: [], faults: [], blame: [], message: null, predict: null,
});

export const broken = (s: State) => !same(s.hand, view(s.facts));
export const revealed = (s: State) => s.tape.some((t) => t.event === "back" && t.wrong) || s.blame.includes("back");
/** The faults in a screen, in words. */
export function differences(s: State): string[] {
  const want = view(s.facts), out: string[] = [];
  if (s.hand.payOn !== want.payOn) out.push(`Pay is ${s.hand.payOn ? "on and should be off" : "off and should be on"}`);
  if (s.hand.spinner !== want.spinner) out.push("the sending message is wrong");
  if (s.hand.error !== want.error) out.push("the error is wrong");
  return out;
}

const add = <T>(list: T[], x: T): T[] => (list.includes(x) ? list : [...list, x]);

function apply(s: State, event: EventId): State {
  const facts = happen(s.facts, event);
  const hand = patch(s.hand, event, facts, s.repaired);
  const wrong = !same(hand, view(facts));
  const n = bits(facts);
  return {
    ...s, facts, hand, message: null, met: add(s.met, n), wrong: wrong ? add(s.wrong, n) : s.wrong,
    tape: [...s.tape, { event, wrong }].slice(-12), blame: wrong && !broken(s) ? add(s.blame, event) : s.blame,
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "repair": return { ...s, repaired: s.repaired.includes(a.event) ? s.repaired.filter((e) => e !== a.event) : [...s.repaired, a.event] };
    // A new customer: the page is loaded again, and what the reader learned stays.
    case "again": return { ...s, facts: START, hand: view(START), tape: [], message: null };
    case "event": return a.event !== "pay" && possible(s.facts, a.event) ? apply(s, a.event) : s;
    case "press": {
      const on = a.side === "hand" ? s.hand.payOn : view(s.facts).payOn;
      if (!on) return s;
      const fault = faultOf(s.facts);
      if (fault) return { ...s, faults: [...s.faults, fault], message: FAULT[fault], hand: { ...s.hand, payOn: false, spinner: true, error: false } };
      return apply(s, "pay");
    }
  }
}
