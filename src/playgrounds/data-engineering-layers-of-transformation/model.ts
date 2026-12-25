// After this, the reader can answer: a rule was wrong for a month, can I repair the numbers? (Yes, if
// the input was kept as it came: fix the rule and build again. If only the result was kept, the
// answer depends on how long the source still has the old events.)
//
// Nine payment events of one month. The first version of the job has two faults: it subtracts refunds
// twice, and it drops countries that are not on its list. Every total is computed from the events.

export interface Event { order: string; day: number; kind: "payment" | "refund"; euros: number; country: string }
export const EVENTS: Event[] = [
  { order: "P1", day: 2, kind: "payment", euros: 40, country: "DE" },
  { order: "P2", day: 5, kind: "payment", euros: 60, country: "FR" },
  { order: "P3", day: 8, kind: "payment", euros: 80, country: "DE" },
  { order: "P3", day: 12, kind: "refund", euros: -30, country: "DE" },
  { order: "P4", day: 13, kind: "payment", euros: 90, country: "IE" },
  { order: "P5", day: 16, kind: "payment", euros: 50, country: "FR" },
  { order: "P6", day: 24, kind: "payment", euros: 30, country: "DE" },
  { order: "P5", day: 27, kind: "refund", euros: -50, country: "FR" },
  { order: "P7", day: 29, kind: "payment", euros: 20, country: "IE" },
];
export const TODAY = 31;
export const ORDERS = [...new Set(EVENTS.map((e) => e.order))].sort();
export interface Rules { refund: boolean; country: boolean }
export const FIRST: Rules = { refund: false, country: false };
export const RIGHT: Rules = { refund: true, country: true };

/** Net amount of an order under the given rules, or null if the job drops it. */
export function net(order: string, rules: Rules): number | null {
  const ev = EVENTS.filter((e) => e.order === order);
  if (!rules.country && ev.some((e) => e.country === "IE")) return null;
  return ev.reduce((n, e) => n + e.euros * (e.kind === "refund" && !rules.refund ? 2 : 1), 0);
}

export interface State { rules: Rules; built: Rules | null; keep: number; guess: string | null }
export type Action =
  | { type: "guess"; value: string } | { type: "fix"; rule: keyof Rules } | { type: "keep"; days: number }
  | { type: "rebuild" } | { type: "reset" };
export const init = (): State => ({ rules: FIRST, built: null, keep: 7, guess: null });

export type Design = "result" | "raw";
/** The source can send an order again only if it still has every event of it. */
export const inSource = (order: string, keep: number) => EVENTS.filter((e) => e.order === order).every((e) => e.day > TODAY - keep);
export interface Row { order: string; net: number | null; want: number; ok: boolean; repaired: boolean }
export function table(s: State, d: Design): Row[] {
  return ORDERS.map((order) => {
    const again = s.built !== null && (d === "raw" || inSource(order, s.keep));
    const got = net(order, again ? s.built! : FIRST), want = net(order, RIGHT)!;
    return { order, net: got, want, ok: got === want, repaired: again && got === want && net(order, FIRST) !== want };
  });
}
export const total = (rows: Row[]) => rows.reduce((n, r) => n + (r.net ?? 0), 0);
export const TRUE_TOTAL = ORDERS.reduce((n, o) => n + net(o, RIGHT)!, 0);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.built ? s : { ...s, guess: a.value };
    case "fix": return { ...s, rules: { ...s.rules, [a.rule]: !s.rules[a.rule] } };
    case "keep": return { ...s, keep: Math.min(31, Math.max(0, a.days)) };
    case "rebuild": return { ...s, built: s.rules };
    case "reset": return init();
  }
}
