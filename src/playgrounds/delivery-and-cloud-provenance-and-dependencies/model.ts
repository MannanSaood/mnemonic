// A bad library in 40 services, and four files at the door.
//
// After this, the reader can answer: where do I look when a library is announced as bad? (In the
// parts lists of what runs. Hand-written dependency files miss most copies.) And: what does
// provenance add to a signature? (Which code and which builder. A signature names only the person.)
//
// The 40 services are made up and fixed. Pure state + step, tested in
// tests/delivery-and-cloud-provenance-and-dependencies.test.ts.

export type Search = "manifest" | "lock" | "parts";
export type Rule = "none" | "signature" | "provenance";
/** How the bad version got in, or why a service is clean. */
export type Kind = "direct" | "indirect" | "stale" | "handmade" | "clean" | "cleanHandmade";
export interface Service { id: number; kind: Kind }
export type Seen = "hit" | "unknown" | "no";
export const TOTAL = 40;

const PLACES: Partial<Record<number, Kind>> = {
  3: "direct", 17: "direct", 32: "direct",
  5: "indirect", 11: "indirect", 21: "indirect", 26: "indirect", 38: "indirect",
  8: "stale", 29: "stale", 14: "handmade", 23: "cleanHandmade", 35: "cleanHandmade",
};
export const SERVICES: Service[] = Array.from({ length: TOTAL }, (_, i) => ({ id: i + 1, kind: PLACES[i + 1] ?? "clean" }));
export const affected = (s: Service) => !["clean", "cleanHandmade"].includes(s.kind);
export const AFFECTED = SERVICES.filter(affected).length;

/** What a search says about one service. */
export function look(s: Service, how: Search): Seen {
  if (how === "manifest") return s.kind === "direct" ? "hit" : "no";
  if (how === "lock") return s.kind === "direct" || s.kind === "indirect" ? "hit" : "no";
  if (s.kind === "handmade" || s.kind === "cleanHandmade") return "unknown";
  return affected(s) ? "hit" : "no";
}
export interface Found { hits: number; missed: number; unknown: number; minutes: number }
/** Reading a repository takes the reader's own minutes. The lists are one query. */
export function search(how: Search, each: number): Found {
  const seen = SERVICES.map((s) => [s, look(s, how)] as const);
  return {
    hits: seen.filter(([, r]) => r === "hit").length,
    missed: seen.filter(([s, r]) => r === "no" && affected(s)).length,
    unknown: seen.filter(([, r]) => r === "unknown").length,
    minutes: how === "parts" ? 1 : TOTAL * each,
  };
}

export interface Image { id: string; name: string; intact: boolean; signed: boolean; statement: null | { main: boolean }; wanted: boolean }
export const IMAGES: Image[] = [
  { id: "main", name: "Built by the pipeline from main", intact: true, signed: true, statement: { main: true }, wanted: true },
  { id: "laptop", name: "Built on a laptop, signed by a colleague", intact: true, signed: true, statement: null, wanted: false },
  { id: "branch", name: "Built by the pipeline from an unreviewed branch", intact: true, signed: true, statement: { main: false }, wanted: false },
  { id: "changed", name: "Built from main, changed afterwards", intact: false, signed: true, statement: { main: true }, wanted: false },
];
export function admit(i: Image, rule: Rule): { ok: boolean; why: string } {
  if (rule === "none") return { ok: true, why: "Nobody asks." };
  if (!i.intact) return { ok: false, why: "The content no longer fits the signature." };
  if (rule === "signature") return { ok: true, why: i.id === "laptop" ? "The person is known. The code is not." : "The signature is valid." };
  if (!i.statement) return { ok: false, why: "No statement about a build." };
  return i.statement.main ? { ok: true, why: "Our builder, our repository, main." } : { ok: false, why: "Our builder says it was another branch." };
}

export interface State { each: number; search: Search | null; tried: Search[]; rule: Rule }
export type Action = { type: "search"; value: Search } | { type: "each"; value: number } | { type: "rule"; value: Rule } | { type: "reset" };
export const init = (): State => ({ each: 4, search: null, tried: [], rule: "none" });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "each": return Number.isFinite(a.value) ? { ...s, each: Math.min(60, Math.max(1, Math.round(a.value))) } : s;
    case "search": return { ...s, search: a.value, tried: s.tried.includes(a.value) ? s.tried : [...s.tried, a.value] };
    case "rule": return { ...s, rule: a.value };
  }
}
