// After this, the reader can answer: should this switch become one type per case, or stay a switch?
// The insight: a design is cheap to extend along one side of the table only. Types make a new kind cheap,
// switches make a new operation cheap, so look at what your own requests keep adding.

export interface Item { id: string; name: string; file: string }
export const KINDS: Item[] = [
  { id: "seats", name: "Seats", file: "seats" },
  { id: "usage", name: "Usage", file: "usage" },
  { id: "setup", name: "Setup fee", file: "setup" },
  { id: "credit", name: "Prepaid credit", file: "credit" },
  { id: "discount", name: "Discount", file: "discount" },
  { id: "late", name: "Late fee", file: "late_fee" },
];
export const OPS: Item[] = [
  { id: "amount", name: "Amount", file: "amount" },
  { id: "label", name: "Label", file: "label" },
  { id: "refund", name: "Refund", file: "refund" },
  { id: "tax", name: "Tax code", file: "tax_code" },
  { id: "account", name: "Ledger account", file: "ledger" },
  { id: "csv", name: "CSV row", file: "csv_row" },
];

/** What happens when somebody adds a kind and overlooks one of several switches. */
export type Miss = "silent" | "compiler";
export type What = "kind" | "op";
export interface Cost { edited: number; created: number }
export interface Request { what: What; id: string; switches: Cost; types: Cost; missed: string | null }
export interface State {
  startOps: 1 | 3;
  kinds: number;
  ops: number;
  miss: Miss;
  /** Cases that no switch handles, as kind:op. */
  holes: string[];
  history: Request[];
}

export const init = (startOps: 1 | 3 = 3): State => ({ startOps, kinds: 3, ops: startOps, miss: "silent", holes: [], history: [] });

export type Action =
  | { type: "add"; what: What }
  | { type: "miss"; value: Miss }
  | { type: "fix" }
  | { type: "start"; ops: 1 | 3 }
  | { type: "reset" };

/** Files opened for the next request. The interface lives in one file, together with the code that creates lines. */
export function cost(s: State, what: What): { switches: Cost; types: Cost } {
  return what === "kind"
    ? { switches: { edited: s.ops, created: 0 }, types: { edited: 1, created: 1 } }
    : { switches: { edited: 0, created: 1 }, types: { edited: s.kinds + 1, created: 0 } };
}

export const canAdd = (s: State, what: What) => (what === "kind" ? s.kinds < KINDS.length : s.ops < OPS.length);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "add": {
      if (!canAdd(s, a.what)) return s;
      const c = cost(s, a.what);
      if (a.what === "op") {
        const id = OPS[s.ops].id;
        return { ...s, ops: s.ops + 1, history: [...s.history, { what: "op", id, ...c, missed: null }] };
      }
      const id = KINDS[s.kinds].id;
      // With one switch there is nothing to overlook. With more, the last one is overlooked.
      const missed = s.ops > 1 ? OPS[s.ops - 1].id : null;
      return {
        ...s, kinds: s.kinds + 1,
        holes: missed && s.miss === "silent" ? [...s.holes, `${id}:${missed}`] : s.holes,
        history: [...s.history, { what: "kind", id, ...c, missed }],
      };
    }
    case "miss": return { ...s, miss: a.value };
    case "fix": return s.holes.length ? { ...s, holes: [] } : s;
    case "start": return { ...init(a.ops), miss: s.miss };
    case "reset": return init();
  }
}

export interface Totals { kinds: number; ops: number; switches: Cost; types: Cost }
export function totals(s: State): Totals {
  const sum = (pick: (r: Request) => number) => s.history.reduce((n, r) => n + pick(r), 0);
  return {
    kinds: s.history.filter((r) => r.what === "kind").length,
    ops: s.history.filter((r) => r.what === "op").length,
    switches: { edited: sum((r) => r.switches.edited), created: sum((r) => r.switches.created) },
    types: { edited: sum((r) => r.types.edited), created: sum((r) => r.types.created) },
  };
}

export function verdict(s: State): string {
  const t = totals(s);
  if (t.switches.edited === t.types.edited) return "So far neither design wins on edits. With that, the switch is the simpler one to read, because each answer stands in one place.";
  if (t.types.edited < t.switches.edited) return "Your requests mostly brought new kinds. A type per kind takes them well, because each one arrives as one file with everything in it.";
  return "Your requests mostly brought new questions about the same kinds. Switches take those well, because each one arrives as one function with every answer in it.";
}
