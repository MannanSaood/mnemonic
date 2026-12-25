// Purpose: after this, the reader can answer: "I want to change a message that three services read.
// Who has to be released first, and does it matter that they share the code that reads it?"
// Core insight: a shared library knows the whole message, so any difference concerns every user of
// it. A reader that takes only the fields it needs is touched only when one of those goes away or
// changes meaning. Adding is safe for such a reader, with one exception: a new value in a field it
// already decides on.
//
// Orders publishes a message. Email, Billing and Warehouse read it. The reader changes the message
// step by step and releases consumers. All steps are replayed under three designs.
//
// Plain state + pure functions, so it can be tested without a browser.

export type Design = "strict" | "loose" | "contract";
export type Consumer = "email" | "billing" | "warehouse";
export type ChangeId = "gift" | "hold" | "coupon" | "rename" | "beside" | "drop";
export const DESIGNS: Design[] = ["strict", "loose", "contract"];
export const CONSUMERS: Consumer[] = ["email", "billing", "warehouse"];
export const CHANGES: ChangeId[] = ["gift", "hold", "coupon", "rename", "beside", "drop"];
export const DESIGN_LABEL: Record<Design, string> = {
  strict: "Shared library, strict", loose: "Shared library, ignores new fields", contract: "Contract, own readers",
};

/** What each service does with the message, and what it does with a status it has never seen. */
export const SERVICES: Record<Consumer, { name: string; job: string; reads: string[]; newStatus: "ignores" | "fails" | "skips" }> = {
  email: { name: "Email", job: "Sends the receipt.", reads: ["email", "total"], newStatus: "ignores" },
  billing: { name: "Billing", job: "Charges when the status is paid, refunds when it is cancelled.", reads: ["id", "total", "status"], newStatus: "fails" },
  warehouse: { name: "Warehouse", job: "Ships when the status is paid, leaves every other order alone.", reads: ["id", "address", "status"], newStatus: "skips" },
};

export const CHANGE_LABEL: Record<ChangeId, string> = {
  gift: "Add gift_note", hold: "Add the status on_hold", coupon: "Remove coupon",
  rename: "Rename total to total_cents", beside: "Add total_cents next to total", drop: "Remove total",
};

export interface Shape { fields: string[]; statuses: string[] }
export const START: Shape = { fields: ["id", "email", "address", "total", "coupon", "status"], statuses: ["paid", "cancelled"] };

const VALUE: Record<string, string> = {
  id: '"ord_812"', email: '"li@example.com"', address: '"14 Canal St"', total: '"49.90"', total_cents: "4990",
  coupon: '"SPRING"', gift_note: '"Happy birthday"',
};
export const show = (f: string, s: Shape) => (f === "status" ? `"${s.statuses[s.statuses.length - 1] === "on_hold" ? "on_hold" : "paid"}"` : VALUE[f]);

export interface World {
  design: Design;
  /** what Orders sends now */
  now: Shape;
  /** the message as each consumer knew it when it was last released */
  built: Record<Consumer, Shape>;
  releases: number;
  /** how often a change stopped a consumer that was working */
  breaks: number;
  last: { change: ChangeId; broke: Consumer[] } | null;
}
export type Move = { type: "change"; change: ChangeId } | { type: "release"; consumer: Consumer };

export const world = (design: Design): World => ({ design, now: START, built: { email: START, billing: START, warehouse: START }, releases: 0, breaks: 0, last: null });

/** The fields a consumer's own reader takes, given what the message looked like at its last release. */
export const reads = (c: Consumer, built: Shape) => SERVICES[c].reads.map((f) => (f === "total" && built.fields.includes("total_cents") ? "total_cents" : f));

/** Why this consumer cannot read today's message, or null if it can. */
export function problem(w: World, c: Consumer): string | null {
  const b = w.built[c], s = SERVICES[c];
  const missing = (list: string[]) => list.find((f) => !w.now.fields.includes(f));
  const extra = w.now.fields.find((f) => !b.fields.includes(f));
  const status = w.now.statuses.find((v) => !b.statuses.includes(v));
  if (w.design === "contract") {
    const gone = missing(reads(c, b));
    if (gone) return `It reads ${gone}, and the message no longer has it.`;
    return status && s.newStatus === "fails" ? `It does not know what to do with ${status}.` : null;
  }
  const gone = missing(b.fields);
  if (gone) return `The library requires ${gone}${reads(c, b).includes(gone) ? "" : `, which ${s.name} never uses`}.`;
  if (w.design === "strict" && extra) return `The library rejects the unknown field ${extra}.`;
  return status ? `The library rejects the unknown status ${status}${s.newStatus === "ignores" ? `, which ${s.name} never uses` : ""}.` : null;
}
export const broken = (w: World) => CONSUMERS.filter((c) => problem(w, c) !== null);

export function canChange(n: Shape, c: ChangeId): boolean {
  const has = (f: string) => n.fields.includes(f);
  switch (c) {
    case "gift": return !has("gift_note");
    case "hold": return !n.statuses.includes("on_hold");
    case "coupon": return has("coupon");
    case "rename": case "beside": return has("total") && !has("total_cents");
    case "drop": return has("total") && has("total_cents");
  }
}

function apply(n: Shape, c: ChangeId): Shape {
  const add = (f: string) => ({ ...n, fields: [...n.fields, f] });
  const cut = (f: string) => ({ ...n, fields: n.fields.filter((x) => x !== f) });
  switch (c) {
    case "gift": return add("gift_note");
    case "hold": return { ...n, statuses: [...n.statuses, "on_hold"] };
    case "coupon": return cut("coupon");
    case "rename": return { ...n, fields: n.fields.map((f) => (f === "total" ? "total_cents" : f)) };
    case "beside": return add("total_cents");
    case "drop": return cut("total");
  }
}

export function move(w: World, m: Move): World {
  if (m.type === "release") return w.built[m.consumer] === w.now ? w : { ...w, built: { ...w.built, [m.consumer]: w.now }, releases: w.releases + 1 };
  if (!canChange(w.now, m.change)) return w;
  const before = broken(w), next = { ...w, now: apply(w.now, m.change) };
  const broke = broken(next).filter((c) => !before.includes(c));
  return { ...next, breaks: w.breaks + broke.length, last: { change: m.change, broke } };
}
export const replay = (d: Design, moves: Move[]): World => moves.reduce(move, world(d));

/* ---------------- state ---------------- */

export interface State {
  moves: Move[];
  world: World;
  movedTotal: boolean;
  brokeByAdding: boolean;
  brokeUnused: boolean;
  predict: string | null;
  revealed: boolean;
}
export type Action =
  | { type: "move"; move: Move }
  | { type: "design"; design: Design }
  | { type: "releaseAll" }
  | { type: "again" }
  | { type: "predict"; value: string }
  | { type: "reset" };

export const PREDICT_ANSWER = "3";
export const init = (): State => ({ moves: [], world: world("strict"), movedTotal: false, brokeByAdding: false, brokeUnused: false, predict: null, revealed: false });

function note(s: State): State {
  const w = s.world, f = w.now.fields, on = (c: ChangeId) => s.moves.some((m) => m.type === "change" && m.change === c);
  return {
    ...s,
    revealed: s.revealed || (w.design === "strict" && on("gift")),
    movedTotal: s.movedTotal || (w.design === "contract" && w.breaks === 0 && !f.includes("total")),
    brokeByAdding: s.brokeByAdding || (w.design === "contract" && w.last?.change === "hold" && w.last.broke.length > 0),
    brokeUnused: s.brokeUnused || (w.design !== "contract" && w.last?.change === "coupon" && w.last.broke.length > 0),
  };
}

function act(s: State, m: Move): State {
  const next = move(s.world, m);
  return next === s.world ? s : note({ ...s, moves: [...s.moves, m], world: next });
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "move": return act(s, a.move);
    case "releaseAll": return broken(s.world).reduce((t, consumer) => act(t, { type: "release", consumer }), s);
    case "design": return a.design === s.world.design ? s : note({ ...s, world: replay(a.design, s.moves) });
    case "again": return { ...s, moves: [], world: world(s.world.design) };
  }
}

export const CHALLENGES = [
  { id: "unused", text: "Remove a field that nobody reads, and break someone with it." },
  { id: "total", text: "With the contract, get rid of total without ever breaking a consumer." },
  { id: "adding", text: "With the contract, break a consumer by only adding something." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  return id === "unused" ? s.brokeUnused : id === "total" ? s.movedTotal : s.brokeByAdding;
}
