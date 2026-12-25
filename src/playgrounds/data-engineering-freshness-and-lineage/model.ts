// After this, the reader can answer: all jobs were green, so how can the report be old, who is
// touched, and what alarm would have come in time? (An empty file is no error. Everything downstream
// of it. An alarm on the age of the source, early enough for the repair.)
//
// A small simulation. Hours of one morning. Prices stop at 02:00. Everything is due at 08:00.

export type Node = "prices" | "orders" | "ads" | "margins" | "clean" | "results" | "sales" | "margin" | "buying" | "list" | "adrep";
export const NAME: Record<Node, string> = {
  prices: "prices", orders: "orders", ads: "ad costs", clean: "clean orders", margins: "margins", results: "ad results",
  list: "price list", margin: "margin report", buying: "buying plan", sales: "sales report", adrep: "ad report",
};
export const NEEDS: Record<Node, Node[]> = {
  prices: [], orders: [], ads: [], clean: ["orders"], margins: ["prices", "clean"], results: ["ads", "clean"],
  list: ["prices"], margin: ["margins"], buying: ["margins"], sales: ["clean"], adrep: ["results"],
};
export const OUTPUTS: Node[] = ["list", "margin", "buying", "sales", "adrep"];
/** Everything made from a node, directly or through others. */
export function hurt(from: Node): Node[] {
  const found: Node[] = [];
  const visit = (n: Node) => (Object.keys(NEEDS) as Node[]).forEach((m) => { if (NEEDS[m].includes(n) && !found.includes(m)) { found.push(m); visit(m); } });
  visit(from);
  return found;
}
export const STOPPED = 2, DUE = 8, REBUILD = 1, USUAL_GAP = 2;
export type Watch = "jobs" | "source" | "report";

export interface State { picks: Node[]; opened: boolean; watch: Watch; limit: number; repair: number; tried: number[] }
export type Action = { type: "pick"; node: Node } | { type: "open" } | { type: "watch"; value: Watch } | { type: "limit"; value: number } | { type: "repair"; value: number } | { type: "reset" };
export const init = (): State => ({ picks: [], opened: false, watch: "jobs", limit: 6, repair: 2, tried: [] });

export interface Morning { rings: number | null; ready: number; inTime: boolean; false: boolean }
export function morning(s: State): Morning {
  // Without an alarm, a reader notices at 09:00. The report's own age breaks its promise at 08:00.
  const rings = s.watch === "jobs" ? null : s.watch === "report" ? DUE : STOPPED + s.limit;
  const ready = (rings ?? 9) + s.repair + REBUILD;
  return { rings, ready, inTime: ready <= DUE, false: s.watch === "source" && s.limit < USUAL_GAP };
}
/** The limits that work, given how long a repair takes. */
export const goodLimits = (repair: number) => [1, 2, 3, 4, 5, 6, 7, 8].filter((l) => l >= USUAL_GAP && STOPPED + l + repair + REBUILD <= DUE);
export const score = (s: State) => OUTPUTS.filter((o) => s.picks.includes(o) === hurt("prices").includes(o)).length;
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "pick": return s.opened || !OUTPUTS.includes(a.node) ? s : { ...s, picks: s.picks.includes(a.node) ? s.picks.filter((p) => p !== a.node) : [...s.picks, a.node] };
    case "open": return { ...s, opened: true };
    case "watch": return { ...s, watch: a.value };
    case "limit": { const limit = Math.min(8, Math.max(1, Math.round(a.value))); return { ...s, limit, tried: [...new Set([...s.tried, limit])] }; }
    case "repair": return { ...s, repair: Math.min(5, Math.max(1, Math.round(a.value))) };
    case "reset": return init();
  }
}
export const clock = (h: number) => `${String(h).padStart(2, "0")}:00`;
