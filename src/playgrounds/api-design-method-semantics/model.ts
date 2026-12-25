// After this, the reader can answer: who else sends my requests, and how does the method decide
// whether that does harm?
export type Method = "GET" | "PUT" | "DELETE" | "POST";
export type CallId = "show" | "approve" | "order" | "address" | "draft" | "points";
/** What the handler really does each time it runs. */
type Nature = "read" | "once" | "set" | "add";

export const CALLS: { id: CallId; name: string; nature: Nature; methods: Method[]; start: Method; unit: string }[] = [
  { id: "show", name: "Show an order", nature: "read", methods: ["GET", "POST"], start: "POST", unit: "shown" },
  { id: "approve", name: "Approve a refund, linked in an email", nature: "once", methods: ["GET", "POST"], start: "GET", unit: "approved" },
  { id: "order", name: "Place an order", nature: "add", methods: ["GET", "POST"], start: "POST", unit: "orders" },
  { id: "address", name: "Set the delivery address", nature: "set", methods: ["GET", "PUT", "POST"], start: "POST", unit: "address set" },
  { id: "draft", name: "Delete a draft, linked on a page", nature: "set", methods: ["GET", "DELETE", "POST"], start: "GET", unit: "draft deleted" },
  { id: "points", name: "Add 10 points", nature: "add", methods: ["GET", "PUT", "POST"], start: "POST", unit: "times 10 points" },
];

export interface State { methods: Record<CallId, Method>; scanner: boolean; lost: boolean; ran: boolean; prediction: string | null }
export type Action =
  | { type: "predict"; value: string }
  | { type: "method"; id: CallId; value: Method }
  | { type: "toggle"; what: "scanner" | "lost" }
  | { type: "run" }
  | { type: "reset" };

export const init = (): State => ({
  methods: Object.fromEntries(CALLS.map((c) => [c.id, c.start])) as Record<CallId, Method>,
  scanner: true, lost: true, ran: false, prediction: null,
});

export type Verdict = "good" | "early" | "double" | "stuck" | "ask";
export interface Outcome { sent: string[]; runs: number; verdict: Verdict; text: string }

/** Who sends this call on this day, and what that does to the data. */
export function outcome(s: State, id: CallId): Outcome {
  const c = CALLS.find((x) => x.id === id)!, m = s.methods[id];
  const sent: string[] = [];
  const early = m === "GET" && s.scanner;
  if (early) sent.push("scanner");
  sent.push("person");
  const repeats = m !== "POST";
  if (s.lost && repeats) sent.push("proxy, again");
  const runs = sent.length;

  if (c.nature === "read") {
    if (s.lost && !repeats) return { sent, runs, verdict: "stuck", text: "The reply got lost, and nobody may send a POST again. The person sees an error for a plain read." };
    return { sent, runs, verdict: "good", text: runs > 1 ? `Read ${runs} times. That changes nothing.` : "Read once." };
  }
  if (early) return { sent, runs, verdict: "early", text: c.nature === "add" ? `${runs} ${c.unit}, and the first one before the person did anything.` : "Done by the scanner, before the person did anything." };
  if (runs > 1) {
    if (c.nature === "add" || c.nature === "once") return { sent, runs, verdict: "double", text: `${runs} ${c.unit}. The proxy repeated it, because ${m} says a repeat is harmless.` };
    return { sent, runs, verdict: "good", text: "Done. The reply got lost, the proxy sent it again, and the result is the same." };
  }
  if (s.lost) {
    return c.nature === "set"
      ? { sent, runs, verdict: "stuck", text: "Done, but the reply got lost and nobody may repeat a POST. The person sees an error without need." }
      : { sent, runs, verdict: "ask", text: "Done once. The reply got lost, so the person is told to check before trying again. That is right for this call." };
  }
  return { sent, runs, verdict: "good", text: "Done once." };
}
export function result(s: State) {
  const all = CALLS.map((c) => outcome(s, c.id));
  const n = (v: Verdict) => all.filter((o) => o.verdict === v).length;
  return { early: n("early"), double: n("double"), stuck: n("stuck"), ask: n("ask"), good: n("good"), clean: n("early") + n("double") + n("stuck") === 0 };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "method": return CALLS.find((c) => c.id === a.id)!.methods.includes(a.value) ? { ...s, methods: { ...s.methods, [a.id]: a.value } } : s;
    case "toggle": return { ...s, [a.what]: !s[a.what] };
    case "run": return { ...s, ran: true };
    case "reset": return init();
  }
}
