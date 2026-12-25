// Purpose: after this, the reader can answer: "At which component do I keep this value, and what
// does each choice cost for every key press?"
//
// One insight: the lowest component above everybody who needs the value is the right home. Lower
// does not work. Higher, or one big context, makes parts render that do not care.
//
// The View renders ten real components and counts them with layout effects. This model says which
// ones should render, so the tests can check the rule and the View can show who can see the text.

export type NodeId = "app" | "header" | "account" | "cart" | "page" | "search" | "results" | "row1" | "row2" | "row3";
export const NODES: Record<NodeId, { name: string; kids: NodeId[] }> = {
  app: { name: "App", kids: ["header", "page"] },
  header: { name: "Header", kids: ["account", "cart"] },
  account: { name: "AccountMenu", kids: [] },
  cart: { name: "Cart", kids: [] },
  page: { name: "OrdersPage", kids: ["search", "results"] },
  search: { name: "SearchBox", kids: [] },
  results: { name: "OrderList", kids: ["row1", "row2", "row3"] },
  row1: { name: "Row", kids: [] }, row2: { name: "Row", kids: [] }, row3: { name: "Row", kids: [] },
};
export const ALL = Object.keys(NODES) as NodeId[];
export const ROWS: Record<string, string> = { row1: "Desk lamp", row2: "Light bulbs", row3: "USB cable" };
export const matches = (q: string) => Object.values(ROWS).filter((r) => r.toLowerCase().includes(q.trim().toLowerCase())).length;

/** These two need the search text. */
export const NEEDS: NodeId[] = ["search", "results"];
/** These read the one big context: two for the user, two for the text. */
export const READS_BIG: NodeId[] = ["account", "cart", "search", "results"];

export type Via = "props" | "own" | "big";
export const VIA: Record<Via, string> = { props: "Props", own: "Its own context", big: "One big app context" };

/** A component and everything below it. */
export const subtree = (id: NodeId): NodeId[] => [id, ...NODES[id].kids.flatMap(subtree)];
export const sees = (owner: NodeId, id: NodeId): boolean => subtree(owner).includes(id);
export const works = (owner: NodeId): boolean => NEEDS.every((n) => sees(owner, n));
/** The components that render when the text changes. */
export function rendering(owner: NodeId, via: Via): NodeId[] {
  if (!sees(owner, "search")) return []; // the box has nothing to change
  if (via === "props") return subtree(owner);
  const readers = (via === "big" ? READS_BIG : NEEDS).filter((r) => sees(owner, r));
  return ALL.filter((id) => readers.some((r) => subtree(r).includes(id)));
}
/** Components that get the text as a prop and do nothing with it but hand it on. */
export const passOn = (owner: NodeId, via: Via): NodeId[] =>
  via !== "props" || !works(owner) ? [] : subtree(owner).filter((id) => id !== owner && !NEEDS.includes(id) && NEEDS.some((n) => sees(id, n)));
export const lowestOwner = (): NodeId => ALL.filter(works).reduce((a, b) => (subtree(b).length < subtree(a).length ? b : a));

export type Predict = "two" | "six" | "ten";
export const PREDICT_ANSWER: Predict = "ten";
export type Goal = "blind" | "all" | "low" | "big";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "blind", text: "Type while the list cannot see the text." },
  { id: "all", text: "Make all ten components render for one letter." },
  { id: "low", text: "Make the list work with as few renders as props allow." },
  { id: "big", text: "Make the cart render for a letter although it does not use the text." },
];

export interface Typed { owner: NodeId; via: Via; ran: NodeId[] }
export interface State { owner: NodeId; via: Via; letters: number; renders: number; last: Typed | null; done: Goal[]; predict: Predict | null }
export type Action =
  | { type: "owner"; id: NodeId }
  | { type: "via"; value: Via }
  | { type: "typed"; ran: NodeId[] }
  | { type: "predict"; value: Predict }
  | { type: "reset" };
export const init = (): State => ({ owner: "search", via: "props", letters: 0, renders: 0, last: null, done: [], predict: null });
export const revealed = (s: State) => s.done.includes("all");

function reached(t: Typed): Goal[] {
  const out: Goal[] = [];
  if (!works(t.owner)) out.push("blind");
  if (t.ran.length === ALL.length) out.push("all");
  if (works(t.owner) && t.via === "props" && t.owner === lowestOwner()) out.push("low");
  if (t.via === "big" && t.ran.includes("cart")) out.push("big");
  return out;
}

export function verdict(t: Typed): string {
  if (!works(t.owner)) return `${NODES[t.owner].name} keeps the text, and OrderList is not below it. The list cannot filter.`;
  const idle = t.ran.filter((id) => id !== t.owner && !NEEDS.some((n) => subtree(n).includes(id)));
  if (idle.length === 0) return `${t.ran.length} components rendered: ${t.ran.includes(t.owner) ? `${NODES[t.owner].name}, which keeps the text, and ` : ""}those that show something about it.`;
  return `${t.ran.length} components rendered. ${idle.map((id) => NODES[id].name).join(", ")} ${idle.length === 1 ? "has" : "have"} nothing to do with the text.`;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "owner": return { ...s, owner: a.id, via: s.via === "big" && a.id !== "app" ? "props" : s.via, last: null };
    // One context for the whole app has to stand at the top.
    case "via": return { ...s, via: a.value, owner: a.value === "big" ? "app" : s.owner, last: null };
    case "typed": {
      const last = { owner: s.owner, via: s.via, ran: a.ran };
      return { ...s, letters: s.letters + 1, renders: s.renders + a.ran.length, last, done: [...new Set([...s.done, ...reached(last)])] };
    }
  }
}
