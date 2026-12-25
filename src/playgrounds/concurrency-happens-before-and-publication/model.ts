// Handing a routing table to other threads. A builder thread fills a new table (gateway, fee) and
// shares it through one reference. Requests on another core follow the reference and use what they
// find. The reader picks the hand-over, then plays the machine: each click lets one of the builder's
// writes reach the requests' core, and a request can be sent at any moment.
//
// Purpose. After this, the reader can answer: "I filled the object before I shared it. Can another
// thread still find it empty, and which hand-overs rule that out?" A second finding: a perfect
// hand-over does not help when the builder goes on changing the object afterwards.
//
// Requests read the reference first, then the gateway, then the fee. The writes may arrive in any
// order that the hand-over does not forbid.

export type Handover = "plain" | "half" | "lock" | "atomic" | "channel";
export const HANDOVERS: Handover[] = ["plain", "half", "lock", "atomic", "channel"];
export const NAMES: Record<Handover, string> = {
  plain: "plain write", half: "lock, builder only", lock: "lock on both sides", atomic: "atomic pointer", channel: "channel",
};
/** early: the builder shares the table before it has written the fee. */
export type Moment = "full" | "early";
export const MOMENT_NAMES: Record<Moment, string> = { full: "after the last field", early: "before the fee is in" };

export type Write = "gateway" | "fee" | "ref";
export const WRITES: Write[] = ["gateway", "fee", "ref"];
export interface Setup { hand: Handover; when: Moment }

export const orders = (h: Handover) => h === "lock" || h === "atomic" || h === "channel";
export const source = (s: Setup): Write[] => (s.when === "full" ? ["gateway", "fee", "ref"] : ["gateway", "ref", "fee"]);

/** The writes that must have arrived before w may. */
export function before(s: Setup, w: Write): Write[] {
  if (w !== "ref" || !orders(s.hand)) return [];
  const src = source(s);
  return src.slice(0, src.indexOf("ref"));
}
export function blocked(s: Setup, landed: Write[], w: Write): string | null {
  const missing = before(s, w).filter((x) => !landed.includes(x));
  return missing.length ? `Held back: the ${missing.join(" and the ")} must arrive first.` : null;
}

export interface Seen { table: "old" | "new"; gateway: string | null; fee: number | null }
export const OLD: Seen = { table: "old", gateway: "north", fee: 1.4 };
export const NEW: Seen = { table: "new", gateway: "south", fee: 2.9 };
export function request(landed: Write[]): Seen {
  if (!landed.includes("ref")) return OLD;
  return { table: "new", gateway: landed.includes("gateway") ? NEW.gateway : null, fee: landed.includes("fee") ? NEW.fee : null };
}
export const half = (s: Seen) => s.gateway === null || s.fee === null;

/** Every arrival order the hand-over allows. */
export function arrivals(s: Setup): Write[][] {
  const out: Write[][] = [];
  const go = (cur: Write[]) => {
    if (cur.length === WRITES.length) { out.push(cur); return; }
    for (const w of WRITES) if (!cur.includes(w) && !blocked(s, cur, w)) go([...cur, w]);
  };
  go([]);
  return out;
}

/** Mix every arrival order with a request's three reads in every possible way. */
export function tryAll(s: Setup): { total: number; bad: number } {
  let total = 0, bad = 0;
  for (const a of arrivals(s)) {
    const n = a.length;
    // r, g, f: how many writes have arrived when the reference, the gateway and the fee are read
    for (let r = 0; r <= n; r++) for (let g = r; g <= n; g++) for (let f = g; f <= n; f++) {
      total++;
      if (!a.slice(0, r).includes("ref")) continue;
      if (!a.slice(0, g).includes("gateway") || !a.slice(0, f).includes("fee")) bad++;
    }
  }
  return { total, bad };
}

/* ---------------- the playground ---------------- */

export type Guess = "no" | "yes";
export const ANSWER: Guess = "yes";
export interface Tried extends Setup { total: number; bad: number }
export interface Entry { id: number; seen: Seen }
export interface State { setup: Setup; landed: Write[]; log: Entry[]; next: number; tried: Tried[]; guess: Guess | null; /** a half-built table was seen under a plain write shared after the last field */ caught: boolean }
export type Action =
  | { type: "guess"; guess: Guess } | { type: "hand"; hand: Handover } | { type: "when"; when: Moment }
  | { type: "land"; write: Write } | { type: "request" } | { type: "again" } | { type: "all" } | { type: "reset" };

export const init = (): State => ({ setup: { hand: "plain", when: "full" }, landed: [], log: [], next: 1, tried: [], guess: null, caught: false });
const same = (a: Setup, b: Setup) => a.hand === b.hand && a.when === b.when;
export const triedNow = (s: State) => s.tried.find((t) => same(t, s.setup));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.caught ? s : { ...s, guess: a.guess };
    case "hand": return { ...s, setup: { ...s.setup, hand: a.hand }, landed: [], log: [] };
    case "when": return { ...s, setup: { ...s.setup, when: a.when }, landed: [], log: [] };
    case "land": return s.landed.includes(a.write) || blocked(s.setup, s.landed, a.write) ? s : { ...s, landed: [...s.landed, a.write] };
    case "request": {
      const seen = request(s.landed);
      return { ...s, log: [{ id: s.next, seen }, ...s.log].slice(0, 4), next: s.next + 1, caught: s.caught || (half(seen) && s.setup.when === "full") };
    }
    case "again": return { ...s, landed: [], log: [] };
    case "all": {
      const r = { ...s.setup, ...tryAll(s.setup) };
      const tried = triedNow(s) ? s.tried : [...s.tried, r];
      return { ...s, tried, caught: s.caught || (r.bad > 0 && r.when === "full") };
    }
    case "reset": return init();
  }
}

export function explain(seen: Seen): string {
  if (seen.table === "old") return "Used the old table: north at 1.4%. Late, and complete.";
  if (!half(seen)) return "Used the new table: south at 2.9%. Complete.";
  const miss = [seen.gateway === null ? "gateway is empty" : "", seen.fee === null ? "fee is 0" : ""].filter(Boolean).join(" and the ");
  return `Followed the reference to the new table, but the ${miss}. The payment goes wrong.`;
}
