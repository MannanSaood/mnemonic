// Purpose: after this, the reader can answer: "The line between our two sites is cut. Should the
// smaller side go on taking orders?"
// Core insight: during a split the smaller side can refuse or accept, and there is no third way.
// Refusing loses customers for an hour. Accepting creates two versions that somebody must join.
// Which is better depends on the kind of data: carts can be joined, a voucher paid twice cannot.
//
// Three copies: two in Paris, one in Madrid. Every action below is replayed under the chosen rules.
// Plain state + pure functions, tested without a browser.

export type Site = "Paris" | "Madrid";
export type Kind = "cart" | "voucher";
export type Rule = "majority" | "merge" | "last";
export const RULES: Rule[] = ["majority", "merge", "last"];
export const RULE_LABEL: Record<Rule, string> = { majority: "Only with a majority", merge: "Accept, join later", last: "Accept, newest wins" };

export interface Op { at: string; site: Site; kind: Kind; key: string; item: string; who: string }
export const CUT = { from: "12:00", to: "13:00" };
export const OPS: Op[] = [
  { at: "11:50", site: "Paris", kind: "cart", key: "Anna", item: "lamp", who: "Anna" },
  { at: "12:05", site: "Madrid", kind: "cart", key: "Anna", item: "chair", who: "Anna" },
  { at: "12:10", site: "Paris", kind: "voucher", key: "SUN-50", item: "50", who: "Dana" },
  { at: "12:15", site: "Madrid", kind: "cart", key: "Ben", item: "book", who: "Ben" },
  { at: "12:20", site: "Paris", kind: "cart", key: "Anna", item: "rug", who: "Anna's husband" },
  { at: "12:25", site: "Madrid", kind: "voucher", key: "SUN-50", item: "50", who: "Dana's friend" },
  { at: "12:35", site: "Madrid", kind: "voucher", key: "SEA-20", item: "20", who: "Eve" },
  { at: "12:40", site: "Paris", kind: "cart", key: "Carl", item: "cup", who: "Carl" },
  { at: "12:45", site: "Madrid", kind: "cart", key: "Ben", item: "pen", who: "Ben" },
  { at: "13:10", site: "Madrid", kind: "voucher", key: "SEA-20", item: "20", who: "Eve, again" },
];

export type Outcome = "ok" | "refused" | "used" | "twice";
export interface Line { op: Op; outcome: Outcome }
export interface Result { lines: Line[]; refused: number; lost: string[]; twice: number; carts: Record<string, string[]> }
interface Value { items: string[]; at: string }

/** Replays the day. `cut` says whether the line between the sites fails from 12:00 to 13:00. */
export function play(rules: Record<Kind, Rule>, cut: boolean): Result {
  const sites: Record<Site, Map<string, Value>> = { Paris: new Map(), Madrid: new Map() };
  const lines: Line[] = [], lost: string[] = [], paid = new Map<string, number>();
  let refused = 0, joined = !cut;
  const kindOf = (key: string): Kind => (OPS.find((o) => o.key === key)!.kind);
  const join = () => {
    joined = true;
    for (const key of new Set([...sites.Paris.keys(), ...sites.Madrid.keys()])) {
      const a = sites.Paris.get(key), b = sites.Madrid.get(key), rule = rules[kindOf(key)];
      const newest = !b || (a && a.at >= b.at) ? a! : b;
      const all = [...new Set([...(a?.items ?? []), ...(b?.items ?? [])])];
      const items = rule === "merge" ? all : newest.items;
      if (kindOf(key) === "cart") lost.push(...all.filter((i) => !items.includes(i)).map((i) => `${key}'s ${i}`));
      const value = { items, at: newest.at };
      sites.Paris.set(key, value); sites.Madrid.set(key, value);
    }
  };
  for (const op of OPS) {
    const split = cut && op.at >= CUT.from && op.at < CUT.to;
    if (cut && op.at >= CUT.to && !joined) join();
    if (split && op.site === "Madrid" && rules[op.kind] === "majority") { refused++; lines.push({ op, outcome: "refused" }); continue; }
    const seen = sites[op.site].get(op.key);
    if (op.kind === "voucher" && seen) { lines.push({ op, outcome: "used" }); continue; }
    const value = { items: [...(seen?.items ?? []), op.item], at: op.at };
    sites[op.site].set(op.key, value);
    if (!split) sites[op.site === "Paris" ? "Madrid" : "Paris"].set(op.key, value);
    if (op.kind === "voucher") paid.set(op.key, (paid.get(op.key) ?? 0) + 1);
    lines.push({ op, outcome: op.kind === "voucher" && paid.get(op.key)! > 1 ? "twice" : "ok" });
  }
  const carts: Record<string, string[]> = {};
  for (const [key, v] of sites.Paris) if (kindOf(key) === "cart") carts[key] = v.items;
  return { lines, refused, lost, twice: [...paid.values()].filter((n) => n > 1).length, carts };
}
export const clean = (r: Result) => r.refused === 0 && r.lost.length === 0 && r.twice === 0;

/* ---------------- state ---------------- */

export interface State { cut: boolean; rules: Record<Kind, Rule>; seen: string[]; predict: string | null; revealed: boolean }
export type Action = { type: "cut" } | { type: "rule"; kind: Kind; rule: Rule } | { type: "predict"; value: string } | { type: "reset" };
export const PREDICT_ANSWER = "none";
export const init = (): State => ({ cut: false, rules: { cart: "majority", voucher: "majority" }, seen: [], predict: null, revealed: false });
const note = (s: State): State => (s.cut ? { ...s, revealed: true, seen: [...new Set([...s.seen, `${s.rules.cart}:${s.rules.voucher}`])] } : s);
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "cut": return note({ ...s, cut: !s.cut });
    case "rule": return note({ ...s, rules: { ...s.rules, [a.kind]: a.rule } });
  }
}
export const CHALLENGES = [
  { id: "twice", text: "Pay a voucher twice." },
  { id: "lost", text: "Lose something from a cart that the customer saw in it." },
  { id: "best", text: "Lose nothing, pay nothing twice, and refuse as few people as you can." },
] as const;
export const challengeDone = (s: State, id: (typeof CHALLENGES)[number]["id"]) => s.seen.some((key) => {
  const [cart, voucher] = key.split(":") as [Rule, Rule], r = play({ cart, voucher }, true);
  return id === "twice" ? r.twice > 0 : id === "lost" ? r.lost.length > 0 : cart === "merge" && voucher === "majority";
});
