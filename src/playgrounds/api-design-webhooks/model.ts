// After this, the reader can answer: which check stops which bad message, and why does a receiver
// that asks for the current state need so few of them?
export type OrderId = "ord_80" | "ord_81" | "ord_82" | "ord_83";
export type Rule = "signature" | "time" | "ids" | "ask" | "fast";
export interface Msg { event: string; type: "payment.succeeded" | "payment.refunded"; order: OrderId; signed: boolean; age: string; old: boolean; story: string; retry?: boolean }
const BASE: Msg[] = [
  { event: "evt_21", type: "payment.succeeded", order: "ord_81", signed: true, age: "2 s", old: false, story: "A normal payment." },
  { event: "evt_21", type: "payment.succeeded", order: "ord_81", signed: true, age: "1 s", old: false, story: "The same event. Your first answer got lost on the way." },
  { event: "evt_66", type: "payment.succeeded", order: "ord_82", signed: false, age: "1 s", old: false, story: "Forged. Nobody has paid for this order." },
  { event: "evt_24", type: "payment.refunded", order: "ord_83", signed: true, age: "2 s", old: false, story: "Paid at 9:00 and refunded at 9:05. The refund arrives first." },
  { event: "evt_23", type: "payment.succeeded", order: "ord_83", signed: true, age: "3 s", old: false, story: "The payment from 9:00, after a second try." },
  { event: "evt_02", type: "payment.succeeded", order: "ord_80", signed: true, age: "9 days", old: true, story: "Recorded nine days ago and sent again by a stranger. The order was refunded since." },
];
/** What the payments API says when it is asked. */
export const TRUTH: Record<OrderId, { state: "paid" | "refunded" | "open"; parcels: number }> = {
  ord_80: { state: "refunded", parcels: 0 }, ord_81: { state: "paid", parcels: 1 },
  ord_82: { state: "open", parcels: 0 }, ord_83: { state: "refunded", parcels: 0 },
};
export const RULES: { id: Rule; label: string }[] = [
  { id: "signature", label: "check the signature" },
  { id: "time", label: "refuse what is older than 5 minutes" },
  { id: "ids", label: "remember event ids" },
  { id: "fast", label: "save and answer first, work later" },
  { id: "ask", label: "ask the API what is true now" },
];

export interface State { rules: Record<Rule, boolean>; at: number; sawOrder: boolean; prediction: string | null }
export type Action = { type: "predict"; value: string } | { type: "rule"; rule: Rule } | { type: "next" } | { type: "all" } | { type: "rewind" } | { type: "reset" };
export const init = (): State => ({ rules: { signature: false, time: false, ids: false, ask: false, fast: true }, at: 0, sawOrder: false, prediction: null });

/** Slow work before the answer makes the sender repeat the first event once more. */
export const stream = (rules: Record<Rule, boolean>): Msg[] =>
  rules.fast ? BASE : [...BASE.slice(0, 2), { ...BASE[0], retry: true, story: "The same event again. You were still working when the sender stopped waiting." }, ...BASE.slice(2)];

export interface Done { msg: Msg; verdict: "refused" | "ignored" | "shipped" | "stopped" | "nothing"; why: string; bad: boolean }
export function result(s: State) {
  const msgs = stream(s.rules), r = s.rules;
  const parcels: Record<OrderId, number> = { ord_80: 0, ord_81: 0, ord_82: 0, ord_83: 0 };
  const seen = new Set<string>(), done: Done[] = [];
  let lookups = 0;
  for (const msg of msgs.slice(0, s.at)) {
    const add = (verdict: Done["verdict"], why: string) => done.push({ msg, verdict, why, bad: verdict === "shipped" && parcels[msg.order] > TRUTH[msg.order].parcels });
    if (r.signature && !msg.signed) { add("refused", "400. The signature does not fit."); continue; }
    if (r.time && msg.old) { add("refused", "400. Signed nine days ago."); continue; }
    if (r.ids && seen.has(msg.event)) { add("ignored", "204. This id is in the list already."); continue; }
    seen.add(msg.event);
    if (r.ask) {
      lookups++;
      const t = TRUTH[msg.order];
      if (t.state === "paid" && parcels[msg.order] === 0) { parcels[msg.order]++; add("shipped", "The API says paid, and nothing was shipped yet."); }
      else add("nothing", t.state === "paid" ? "The API says paid, and the parcel is already out." : `The API says ${t.state === "open" ? "not paid" : "refunded"}.`);
    } else if (msg.type === "payment.succeeded") { parcels[msg.order]++; add("shipped", "The message says paid."); }
    else add("stopped", "The message says refunded. Nothing to ship.");
  }
  const wrong = (Object.keys(parcels) as OrderId[]).reduce((a, o) => a + Math.max(0, parcels[o] - TRUTH[o].parcels), 0);
  return { msgs, done, parcels, wrong, lookups, finished: s.at >= msgs.length, refused: done.filter((d) => d.verdict === "refused").length };
}
export function step(s: State, a: Action): State {
  const n = stream(s.rules).length;
  const seen = (x: State): State => ({ ...x, sawOrder: x.sawOrder || result(x).done.some((d) => d.msg.event === "evt_23" && d.verdict === "shipped") });
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "rule": { const rules = { ...s.rules, [a.rule]: !s.rules[a.rule] }; return seen({ ...s, rules, at: s.at >= n ? stream(rules).length : Math.min(s.at, stream(rules).length) }); }
    case "next": return seen({ ...s, at: Math.min(n, s.at + 1) });
    case "all": return seen({ ...s, at: n });
    case "rewind": return { ...s, at: 0 };
    case "reset": return init();
  }
}
