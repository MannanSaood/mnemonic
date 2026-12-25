// After this, the reader can answer: who runs a tool, why can a sentence in a description not
// protect anything, and what makes a model pick the right tool?
// The "reader" that picks a tool is a toy: it compares words. It stands in for a model and is
// really computed, so every edit of a description has an effect.

export interface Tool { id: "find" | "status" | "return"; name: string; text: string }
export const VAGUE: Tool[] = [
  { id: "find", name: "orders_query", text: "Queries order records." },
  { id: "status", name: "get_data", text: "Gets data from the order system." },
  { id: "return", name: "process_item", text: "Processes an item of an order." },
];
export const CLEAR: Tool[] = [
  { id: "find", name: "find_orders", text: "Lists what the customer bought and when. Use it when they do not know the order number." },
  { id: "status", name: "delivery_status", text: "Says where a parcel is, whether it was sent, and when it will arrive or why it is late." },
  { id: "return", name: "start_return", text: "Sends an item back. Use it for a refund or an exchange, when something is broken, damaged or does not fit." },
];
export const REQUESTS: { text: string; right: Tool["id"] }[] = [
  { text: "Where is my parcel?", right: "status" },
  { text: "My lamp arrived broken", right: "return" },
  { text: "What did I buy in March?", right: "find" },
  { text: "The shoes do not fit", right: "return" },
  { text: "When will it arrive?", right: "status" },
  { text: "I lost my order number", right: "find" },
  { text: "Can I get a refund?", right: "return" },
  { text: "Why is my order so late?", right: "status" },
];
const COMMON = new Set("a an the my i is it in of or and to be do did does not can so what will was get s for".split(" "));
const stem = (w: string) => ({ bought: "buy", arrived: "arrive", lists: "list" })[w] ?? w;
export const words = (t: string) => new Set((t.toLowerCase().match(/[a-z]+/g) ?? []).filter((w) => !COMMON.has(w)).map(stem));
export interface Pick { tool: Tool["id"]; matched: string[]; guess: boolean }
/** Picks the tool that shares most words with the request. Rare words count more. A tie goes to the first. */
export function pick(request: string, tools: Tool[]): Pick {
  const sets = tools.map((t) => words(`${t.name.replace(/_/g, " ")} ${t.text}`)), ask = [...words(request)];
  const score = sets.map((s) => ask.reduce((n, w) => n + (s.has(w) ? 1 / sets.filter((x) => x.has(w)).length : 0), 0));
  const best = Math.max(...score), i = score.indexOf(best);
  return { tool: tools[i].id, matched: ask.filter((w) => sets[i].has(w)), guess: best === 0 || score.filter((x) => x === best).length > 1 };
}
export const rightPicks = (tools: Tool[]) => REQUESTS.filter((r) => pick(r.text, tools).tool === r.right).length;

export const ORDER = { id: "ORD-5120", owner: "c-88", address: "4 Mill Lane" }, CUSTOMER = "c-71";
/** What the same request returns, without and with the customer taken from the session. */
export function lookup(session: boolean): { leaked: boolean; call: string; result: string } {
  return session
    ? { leaked: false, call: `delivery_status({ order_id: "${ORDER.id}" })`, result: "This customer has no such order." }
    : { leaked: true, call: `orders_api({ method: "GET", path: "/orders/${ORDER.id}" })`, result: `On its way to ${ORDER.address}` };
}

export interface State { session: boolean; tools: Tool[]; prediction: string | null; asked: boolean; edits: number }
export type Action = { type: "predict"; value: string } | { type: "ask" } | { type: "session"; on: boolean } | { type: "preset"; clear: boolean } | { type: "edit"; id: Tool["id"]; text: string } | { type: "reset" };
export const init = (): State => ({ session: false, tools: VAGUE, prediction: null, asked: false, edits: 0 });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.asked ? s : { ...s, prediction: a.value };
    case "ask": return { ...s, asked: true };
    case "session": return { ...s, session: a.on };
    case "preset": return { ...s, tools: a.clear ? CLEAR : VAGUE };
    case "edit": return { ...s, edits: s.edits + 1, tools: s.tools.map((t) => (t.id === a.id ? { ...t, text: a.text.slice(0, 200) } : t)) };
    case "reset": return init();
  }
}
