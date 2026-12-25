// After this, the reader can answer: what does search by meaning find that word search misses,
// and which three kinds of query does it get wrong?
// A toy embedding: a small hand-made table gives each known word a position on eight topics.
// Real embeddings are learned and have hundreds of topics without names. The cosine is the real one.

export const TOPICS = ["ending", "plan", "money", "delivery", "login", "error", "change", "person"] as const;
type Vec = number[];
const at = (o: Partial<Record<(typeof TOPICS)[number], number>>): Vec => TOPICS.map((t) => o[t] ?? 0);
const TABLE: [string[], Vec][] = [
  [["cancel", "stop", "end", "quit", "terminate", "close", "leave"], at({ ending: 1 })],
  [["subscription", "plan", "membership", "contract", "renew", "renews", "renewal", "monthly"], at({ plan: 1 })],
  [["refund", "money", "pay", "payment", "paid", "charge", "charged", "invoice", "price", "bill", "card"], at({ money: 1 })],
  [["parcel", "delivery", "deliver", "ship", "shipping", "package", "arrive", "arrived", "order", "track", "courier"], at({ delivery: 1 })],
  [["password", "login", "log", "sign", "account", "locked", "access"], at({ login: 1 })],
  [["error", "fails", "failed", "broken", "problem", "code", "declined", "crash"], at({ error: 1 })],
  [["change", "update", "edit", "switch", "move", "new", "reset", "different"], at({ change: 1 })],
  [["person", "phone", "call", "talk", "human", "support", "contact", "speak"], at({ person: 1 })],
];
const STOP = new Set("a an and are at be can do does for from get have how i if in is it my not of on or our the this to we what when where why you your with will me s t don".split(" "));
export const words = (t: string): string[] => t.toLowerCase().match(/[a-z]+-\d+|[a-z]+|\d+/g) ?? [];

export function embed(text: string): Vec {
  const v = TOPICS.map(() => 0);
  for (const w of words(text)) {
    const row = TABLE.find(([ws]) => ws.includes(w));
    if (row) row[1].forEach((x, i) => { v[i] += x; });
    else if (/-\d+$/.test(w)) { v[TOPICS.indexOf("error")] += 0.6; } // a code is "something technical", which one is lost
  }
  const len = Math.hypot(...v);
  return len ? v.map((x) => x / len) : v;
}
export const cosine = (a: Vec, b: Vec) => a.reduce((n, x, i) => n + x * b[i], 0); // both have length 1

export interface Article { id: number; title: string; text: string }
export const ARTICLES: Article[] = [
  { id: 1, title: "Cancel your membership", text: "Quit at any time. Your membership will end after the paid month." },
  { id: 2, title: "Switch to another plan", text: "Move to a different plan. The new price starts next month." },
  { id: 3, title: "Get a refund", text: "We refund the price of an order within 30 days to the card you paid with." },
  { id: 4, title: "Track a parcel", text: "See when your order will arrive and which courier has the package." },
  { id: 5, title: "Reset your password", text: "Locked out? Get a new password and sign in to your account." },
  { id: 6, title: "Error E-4012", text: "The payment failed because the card was declined. Try another card." },
  { id: 7, title: "Error E-4021", text: "The app failed to start. Update it, the problem is known." },
  { id: 8, title: "Talk to a person", text: "Call us or write to support. A human answers." },
];
const VEC = ARTICLES.map((a) => embed(`${a.title} ${a.text}`));

export interface Hit { id: number; score: number }
const order = (a: Hit, b: Hit) => b.score - a.score || a.id - b.id;
export function byMeaning(q: string): Hit[] {
  const v = embed(q);
  return ARTICLES.map((a, i) => ({ id: a.id, score: cosine(v, VEC[i]) })).sort(order);
}
/** Share of the words of the question that stand in the article. */
export function byWords(q: string): Hit[] {
  const ws = [...new Set(words(q))].filter((w) => !STOP.has(w));
  return ARTICLES.map((a) => {
    const have = new Set(words(`${a.title} ${a.text}`));
    return { id: a.id, score: ws.length ? ws.filter((w) => have.has(w)).length / ws.length : 0 };
  }).sort(order);
}

export interface Query { id: string; text: string; want: number | null; words: string; meaning: string }
export const QUERIES: Query[] = [
  { id: "stop", text: "How do I stop my subscription?", want: 1, words: "No article contains “stop” or “subscription”. Word search is blind here.", meaning: "“Stop” sits near “cancel” and “subscription” near “membership”, so the right article comes first." },
  { id: "code", text: "E-4012", want: 6, words: "The code stands in exactly one article. Word search is certain.", meaning: "Both error articles are technical. The nearest one is the wrong code, because a code carries no meaning." },
  { id: "not", text: "Do not cancel my membership", want: null, words: "The words match the article about cancelling.", meaning: "The little word “not” hardly moves the point. The article about cancelling is still the nearest." },
];

export interface State { text: string; asked: string[]; prediction: string | null }
export type Action = { type: "predict"; value: string } | { type: "ask"; text: string } | { type: "type"; text: string } | { type: "reset" };
export const init = (): State => ({ text: "", asked: [], prediction: null });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.asked.length ? s : { ...s, prediction: a.value };
    case "ask": { const q = QUERIES.find((x) => x.text === a.text); return { ...s, text: a.text, asked: q && !s.asked.includes(q.id) ? [...s.asked, q.id] : s.asked }; }
    case "type": return { ...s, text: a.text.slice(0, 80) };
    case "reset": return init();
  }
}

/** Flat picture of the eight topics: each topic pulls towards its place on a circle. */
export function flat(v: Vec): { x: number; y: number } {
  let x = 0, y = 0;
  v.forEach((k, i) => { const a = (i / TOPICS.length) * 2 * Math.PI - Math.PI / 2; x += k * k * Math.cos(a); y += k * k * Math.sin(a); });
  return { x, y };
}
export const POINTS = VEC.map((v, i) => ({ id: ARTICLES[i].id, ...flat(v) }));
