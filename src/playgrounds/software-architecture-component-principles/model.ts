// Purpose: after this, the reader can answer: "One class changed. Which applications must be
// rebuilt and released, how many of them for nothing, and which class do I move to fix that?"
// Core insight: a package is released as a whole, so everyone who depends on it receives every
// change in it. Put together what changes together, point dependencies at what changes least,
// and never let two packages depend on each other: a cycle turns them into one.
//
// Eight classes with fixed class-to-class dependencies and a fixed number of changes per quarter
// live in up to five packages. Package dependencies are derived from the classes, never drawn by
// hand. The reader moves classes and changes them. Three applications are shipped from the repo;
// CI rebuilds and releases an application when any package it can reach has changed.
// A release is "for nothing" when the application's own classes never reach the changed class.
//
// Plain state + pure functions, so it can be tested without a browser.

export type ClassId = "Money" | "RetryClient" | "Order" | "TaxRules" | "InvoicePdf" | "InvoiceMailer" | "CheckoutFlow" | "PayoutRun";
export type Pkg = "shared" | "orders" | "invoicing" | "checkout" | "payouts";
export type App = "checkout" | "invoicing" | "payouts";

export const PKGS: Pkg[] = ["checkout", "invoicing", "payouts", "orders", "shared"];

/** changes: how often the class changed last quarter. uses: the classes its code names. */
export const CLASSES: Record<ClassId, { changes: number; uses: ClassId[]; example: string }> = {
  Money: { changes: 0, uses: [], example: "nothing changed" },
  RetryClient: { changes: 1, uses: [], example: "a longer timeout" },
  Order: { changes: 2, uses: ["Money"], example: "a gift message field" },
  TaxRules: { changes: 4, uses: ["Money"], example: "a new VAT rate" },
  InvoicePdf: { changes: 6, uses: ["Order", "TaxRules", "Money"], example: "a QR code for bank transfers" },
  InvoiceMailer: { changes: 2, uses: ["InvoicePdf", "RetryClient"], example: "a new subject line" },
  CheckoutFlow: { changes: 9, uses: ["Order", "TaxRules", "RetryClient", "Money"], example: "a shorter payment form" },
  PayoutRun: { changes: 4, uses: ["Money", "RetryClient"], example: "weekly payouts" },
};
export const CLASS_IDS = Object.keys(CLASSES) as ClassId[];

/** Each application ships the package that holds its entry class, and everything that needs. */
export const APPS: { id: App; name: string; entry: ClassId }[] = [
  { id: "checkout", name: "Checkout", entry: "CheckoutFlow" },
  { id: "invoicing", name: "Invoicing", entry: "InvoiceMailer" },
  { id: "payouts", name: "Payouts", entry: "PayoutRun" },
];

export type Layout = Record<ClassId, Pkg>;
export const START: Layout = {
  Money: "shared", RetryClient: "shared", Order: "shared", TaxRules: "shared", InvoicePdf: "shared",
  InvoiceMailer: "invoicing", CheckoutFlow: "checkout", PayoutRun: "payouts",
};

function reach<T extends string>(from: T, next: (n: T) => T[]): Set<T> {
  const seen = new Set<T>([from]);
  const todo = [from];
  while (todo.length) for (const n of next(todo.pop()!)) if (!seen.has(n)) { seen.add(n); todo.push(n); }
  return seen;
}

/** Packages that p's classes name directly. */
export function pkgDeps(l: Layout, p: Pkg): Pkg[] {
  const out = new Set<Pkg>();
  for (const c of CLASS_IDS) if (l[c] === p) for (const u of CLASSES[c].uses) if (l[u] !== p) out.add(l[u]);
  return PKGS.filter((x) => out.has(x));
}
export const classesIn = (l: Layout, p: Pkg) => CLASS_IDS.filter((c) => l[c] === p);
export const pkgChanges = (l: Layout, p: Pkg) => classesIn(l, p).reduce((n, c) => n + CLASSES[c].changes, 0);

/** Groups of two or more packages that depend on each other. */
export function cycles(l: Layout): Pkg[][] {
  const r = Object.fromEntries(PKGS.map((p) => [p, reach(p, (x) => pkgDeps(l, x))])) as Record<Pkg, Set<Pkg>>;
  const out: Pkg[][] = [];
  for (const p of PKGS) {
    if (out.some((g) => g.includes(p))) continue;
    const g = PKGS.filter((q) => r[p].has(q) && r[q].has(p));
    if (g.length > 1) out.push(g);
  }
  return out;
}

export interface Hit { app: App; released: boolean; needed: boolean }
/** Who is rebuilt and released when class c changes. */
export function impact(l: Layout, c: ClassId): Hit[] {
  return APPS.map(({ id, entry }) => ({
    app: id,
    released: reach(l[entry], (p) => pkgDeps(l, p)).has(l[c]),
    needed: reach(entry, (x) => CLASSES[x].uses).has(c),
  }));
}

export interface Quarter { releases: number; wasted: number }
export function quarter(l: Layout): Quarter {
  let releases = 0, wasted = 0;
  for (const c of CLASS_IDS) for (const h of impact(l, c)) if (h.released) {
    releases += CLASSES[c].changes;
    if (!h.needed) wasted += CLASSES[c].changes;
  }
  return { releases, wasted };
}

/** Instability: outgoing / (incoming + outgoing), counted in packages. null when it has no dependencies at all. */
export function instability(l: Layout, p: Pkg): number | null {
  const out = pkgDeps(l, p).length;
  const inn = PKGS.filter((q) => pkgDeps(l, q).includes(p)).length;
  return out + inn === 0 ? null : out / (out + inn);
}

/** An arrow that points at a package which changes more often than the one that depends on it. */
export const uphill = (l: Layout, from: Pkg, to: Pkg) => pkgChanges(l, to) > pkgChanges(l, from);

/* ---------------- state ---------------- */

export interface State {
  layout: Layout;
  selected: ClassId;
  /** the class changed last, with who was released at that moment */
  shipped: { cls: ClassId; hits: Hit[]; pkg: Pkg } | null;
  moves: number;
  sawCycle: boolean;
  best: number;
  predict: string | null;
  revealed: boolean;
}
export type Action =
  | { type: "select"; cls: ClassId }
  | { type: "move"; to: Pkg }
  | { type: "ship" }
  | { type: "predict"; value: string }
  | { type: "reset" };

export const init = (): State => ({
  layout: { ...START }, selected: "InvoicePdf", shipped: null, moves: 0, sawCycle: false,
  best: quarter(START).wasted, predict: null, revealed: false,
});
export const PREDICT_ANSWER = "3";

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "select": return { ...s, selected: a.cls, shipped: null };
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "ship": {
      const cls = s.selected;
      return {
        ...s, shipped: { cls, hits: impact(s.layout, cls), pkg: s.layout[cls] },
        revealed: s.revealed || (cls === "InvoicePdf" && s.layout.InvoicePdf === "shared"),
      };
    }
    case "move": {
      if (s.layout[s.selected] === a.to) return s;
      const layout = { ...s.layout, [s.selected]: a.to };
      return {
        ...s, layout, shipped: null, moves: s.moves + 1,
        sawCycle: s.sawCycle || cycles(layout).length > 0,
        best: Math.min(s.best, quarter(layout).wasted),
      };
    }
  }
}

export const CHALLENGES = [
  { id: "half", text: "With one move, cut the releases for nothing from 18 to 6." },
  { id: "cycle", text: "Put Order in checkout and TaxRules in invoicing, where they seem to belong, and get a cycle." },
  { id: "zero", text: "Use the empty orders package to get to zero releases for nothing." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  switch (id) {
    case "half": return s.best <= 6;
    case "cycle": return s.sawCycle;
    case "zero": return s.best === 0;
  }
}
