// Service-communication playground: one shop, one hour, one order a minute.
//
// After this, the reader can answer: which of the calls behind "Place order" should the customer
// wait for, and what may the page say about the others? (Wait where the answer can be no and the
// customer must hear it. Send a message for the rest, and say on the page what is still to come.)
//
// The four steps always run in the same order. Every order is worked out from the settings, so the
// same settings give the same hour. Plain state + a pure step function.

export type StepId = "stock" | "payment" | "parcel" | "invoice";
export type Mode = "wait" | "later";
export type Fault = StepId | "queue" | "none";
/** What the page tells a customer whose order was taken. */
export type Text = "confirmed" | "honest";

export const STEPS: { id: StepId; name: string; ms: number }[] = [
  { id: "stock", name: "Reserve stock", ms: 40 },
  { id: "payment", name: "Charge card", ms: 900 },
  { id: "parcel", name: "Book parcel", ms: 1200 },
  { id: "invoice", name: "Write invoice", ms: 300 },
];
/** The order service's own work, and handing one message to the queue. */
export const OWN_MS = 20;
export const MESSAGE_MS = 5;

export const ORDERS = 60;
export const DOWN_FROM = 20;
export const DOWN_TO = 40;
/** Orders that a healthy service refuses. */
export const SOLD_OUT = [7, 31, 52];
export const DECLINED = [4, 13, 26, 35, 44, 57];

/** ok: done, and the page was right. told: refused at once, with a reason. lost: error page.
 *  owed: taken, finished later, as the page said. untrue: the page said more than was true.
 *  cancelled: the page was honest, and the customer had left before the no arrived. */
export type Fate = "ok" | "told" | "lost" | "owed" | "untrue" | "cancelled";

export interface Setup { modes: Record<StepId, Mode>; text: Text; down: Fault }
export interface Order { fate: Fate; /** money taken for an order that then failed */ refund: boolean; /** minutes until everything was done */ minutes: number }
export interface Hour { orders: Order[]; count: Record<Fate, number>; refunds: number; pageMs: number; longest: number }

const refuses = (id: StepId, i: number) => (id === "stock" ? SOLD_OUT.includes(i) : id === "payment" ? DECLINED.includes(i) : false);

export function place(s: Setup, i: number): Order {
  const outage = i >= DOWN_FROM && i < DOWN_TO;
  let paid = false;
  // while the customer waits
  for (const { id } of STEPS) {
    if (s.modes[id] !== "wait") continue;
    if (outage && s.down === id) return { fate: "lost", refund: paid, minutes: 0 };
    if (refuses(id, i)) return { fate: "told", refund: false, minutes: 0 };
    if (id === "payment") paid = true;
  }
  const later = STEPS.filter((x) => s.modes[x.id] === "later");
  if (later.length && outage && s.down === "queue") return { fate: "lost", refund: paid, minutes: 0 };
  // after the customer has read the page
  let minutes = 0, claimLate = false;
  for (const { id } of later) {
    if (outage && s.down === id) {
      minutes = DOWN_TO - i;
      if (id !== "invoice") claimLate = true; // "confirmed, parcel booked" says nothing about the invoice
    }
    if (refuses(id, i)) return { fate: s.text === "confirmed" ? "untrue" : "cancelled", refund: paid, minutes };
    if (id === "payment") paid = true;
  }
  if (!minutes) return { fate: "ok", refund: false, minutes };
  return { fate: s.text === "confirmed" && claimLate ? "untrue" : "owed", refund: false, minutes };
}

/** How long the customer looks at the spinner on an ordinary order. */
export const pageMs = (m: Record<StepId, Mode>) => OWN_MS + STEPS.reduce((t, x) => t + (m[x.id] === "wait" ? x.ms : MESSAGE_MS), 0);

export function hour(s: Setup): Hour {
  const orders = Array.from({ length: ORDERS }, (_, i) => place(s, i));
  const count: Record<Fate, number> = { ok: 0, told: 0, lost: 0, owed: 0, untrue: 0, cancelled: 0 };
  for (const o of orders) count[o.fate]++;
  return {
    orders, count, pageMs: pageMs(s.modes),
    refunds: orders.filter((o) => o.refund).length,
    longest: Math.max(...orders.map((o) => o.minutes)),
  };
}

export type Prediction = "declined" | "confirmed" | "error";
export interface State extends Setup { prediction: Prediction | null; /** the card was charged after the page at least once */ revealed: boolean }
export type Action =
  | { type: "mode"; step: StepId; mode: Mode }
  | { type: "all"; mode: Mode }
  | { type: "text"; text: Text }
  | { type: "down"; down: Fault }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

const every = (mode: Mode): Record<StepId, Mode> => ({ stock: mode, payment: mode, parcel: mode, invoice: mode });
export const init = (): State => ({ modes: every("wait"), text: "confirmed", down: "parcel", prediction: null, revealed: false });

/** Nobody lost, nobody misled, nobody told no after leaving, while the parcel service is down. */
export function solved(s: State): boolean {
  const c = hour(s).count;
  return s.down === "parcel" && c.lost + c.untrue + c.cancelled === 0;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "mode": return { ...s, modes: { ...s.modes, [a.step]: a.mode }, revealed: s.revealed || (a.step === "payment" && a.mode === "later") };
    case "all": return { ...s, modes: every(a.mode), revealed: s.revealed || a.mode === "later" };
    case "text": return { ...s, text: a.text };
    case "down": return { ...s, down: a.down };
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
