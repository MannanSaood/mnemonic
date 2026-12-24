// Purpose. After this, the reader can answer: "Two pieces of code look the same (or do not).
// Should they become one?" Look at who can ask for a change. One rule written twice must be one
// thing, or an edit misses a copy. Two rules that happen to match must stay two, or an edit for
// one breaks the other, and every repair adds a parameter.
//
// The model: a marketplace's payments code, with two pairs of functions.
// - fees: refundFee and payoutFee are the same line for line. Support owns one, the bank's price
//   list decides the other.
// - vat: the checkout and the invoice each write the VAT rule in their own style. It is one rule.
// Each pair exists in two versions, "apart" and "merged", and the same three change requests go to
// both. First the obvious edit is made: the function the request names. Then the rules are really
// executed on sample amounts and compared with what the business asked for, so a break is computed
// and never scripted. A broken version must be repaired, which costs more edits.
//
// Plain data + pure functions, so it can be tested without a browser.

export type Pair = "fees" | "vat";
export type Design = "apart" | "merged";
export const PAIRS: Pair[] = ["fees", "vat"];
export const DESIGNS: Design[] = ["apart", "merged"];

/* ---------------- the rules, as data that is executed ---------------- */

export interface Fee { waiveUnder: number; min: number; max: number }
export interface Vat { percent: number; roundDown: boolean; booksFree: boolean }
interface Rules { fees: Fee; vat: Vat }

export function runFee(r: Fee, cents: number): number {
  if (cents < r.waiveUnder) return 0;
  return Math.min(Math.max(Math.round(cents / 100), r.min), r.max);
}
export function runVat(r: Vat, net: number, book: boolean): number {
  if (book && r.booksFree) return 0;
  const raw = (net * r.percent) / 100;
  return r.roundDown ? Math.floor(raw) : Math.round(raw);
}

const START: Rules = {
  fees: { waiveUnder: 0, min: 25, max: 500 },
  vat: { percent: 20, roundDown: false, booksFree: false },
};

export interface Request {
  from: string;
  text: string;
  /** which of the pair's two functions the request is about; "both" means the one shared rule */
  about: 0 | 1 | "both";
  patch: Partial<Fee> & Partial<Vat>;
  /** what merging the fees needs to serve both callers again */
  param?: string;
}
export const REQUESTS: Record<Pair, Request[]> = {
  fees: [
    { from: "Support", text: "Refunds under 10.00 should be free.", about: 0, patch: { waiveUnder: 1000 }, param: "waiveUnder" },
    { from: "The bank", text: "A payout now costs at least 0.40.", about: 1, patch: { min: 40 }, param: "min" },
    { from: "Support", text: "Never charge more than 3.00 for a refund.", about: 0, patch: { max: 300 }, param: "max" },
  ],
  vat: [
    { from: "Finance", text: "VAT goes from 20% to 21%.", about: "both", patch: { percent: 21 } },
    { from: "Finance", text: "Round VAT down to a whole cent.", about: "both", patch: { roundDown: true } },
    { from: "Finance", text: "Books carry no VAT.", about: "both", patch: { booksFree: true } },
  ],
};
export const FUNCS: Record<Pair, [string, string]> = {
  fees: ["refundFee", "payoutFee"],
  vat: ["cartTotal", "invoiceVat"],
};

/* ---------------- one version of one pair ---------------- */

export interface Version {
  /** the rule each of the two functions follows today */
  have: [Fee | Vat, Fee | Vat];
  edits: number;
  breaks: number;
  /** request parameters the shared function has grown */
  params: string[];
}
export interface Lane {
  /** requests applied so far */
  done: number;
  /** what the business wants from each function now */
  want: [Fee | Vat, Fee | Vat];
  apart: Version;
  merged: Version;
}
export interface State { lanes: Record<Pair, Lane> }

const lane = (p: Pair): Lane => {
  const r = START[p];
  const v = (): Version => ({ have: [r, r], edits: 0, breaks: 0, params: [] });
  return { done: 0, want: [r, r], apart: v(), merged: v() };
};
export const init = (): State => ({ lanes: { fees: lane("fees"), vat: lane("vat") } });

export interface Probe { label: string; want: number; got: number; ok: boolean; fn: 0 | 1 }
const money = (c: number) => (c / 100).toFixed(2);

const FEE_SAMPLES = [800, 2000, 40000];
const VAT_SAMPLES: [number, boolean][] = [[1000, false], [1999, false], [1500, true]];

/** Run both functions on the sample amounts and compare them with what the business wants. */
export function probes(p: Pair, l: Lane, d: Design): Probe[] {
  const out: Probe[] = [];
  for (const fn of [0, 1] as const) {
    if (p === "fees") {
      for (const c of FEE_SAMPLES) {
        const want = runFee(l.want[fn] as Fee, c), got = runFee(l[d].have[fn] as Fee, c);
        out.push({ fn, label: `${fn === 0 ? "refund" : "payout"} of ${money(c)}`, want, got, ok: want === got });
      }
    } else {
      for (const [c, book] of VAT_SAMPLES) {
        const want = runVat(l.want[fn] as Vat, c, book), got = runVat(l[d].have[fn] as Vat, c, book);
        out.push({ fn, label: `${fn === 0 ? "checkout" : "invoice"}: VAT on ${book ? "a book at " : ""}${money(c)}`, want, got, ok: want === got });
      }
    }
  }
  return out;
}
export const broken = (p: Pair, l: Lane, d: Design) => probes(p, l, d).some((x) => !x.ok);

export type Action =
  | { type: "apply"; pair: Pair }
  | { type: "repair"; pair: Pair; design: Design }
  | { type: "reset" };

type Two = [Fee | Vat, Fee | Vat];
const patched = (t: Two, at: 0 | 1 | "both", patch: object): Two =>
  t.map((r, i) => (at === "both" || at === i ? { ...r, ...patch } : r)) as Two;

export function step(s: State, a: Action): State {
  if (a.type === "reset") return init();
  const l = s.lanes[a.pair];
  const put = (n: Lane): State => ({ lanes: { ...s.lanes, [a.pair]: n } });

  if (a.type === "apply") {
    const r = REQUESTS[a.pair][l.done];
    if (!r || DESIGNS.some((d) => broken(a.pair, l, d))) return s;
    const next: Lane = { ...l, done: l.done + 1, want: patched(l.want, r.about, r.patch) };
    for (const d of DESIGNS) {
      // The obvious edit. Merged: the shared function, so both callers change. Apart: the function
      // the request names, or the first copy of a shared rule, since nothing points at the second.
      const at = d === "merged" ? "both" : r.about === "both" ? 0 : r.about;
      next[d] = { ...l[d], have: patched(l[d].have, at, r.patch), edits: l[d].edits + 1 };
      if (broken(a.pair, next, d)) next[d] = { ...next[d], breaks: next[d].breaks + 1 };
    }
    return put(next);
  }

  if (!broken(a.pair, l, a.design)) return s;
  const r = REQUESTS[a.pair][l.done - 1];
  const v = l[a.design];
  // Merged: add a parameter to the shared function, then pass a value from both callers.
  // Apart: find the second copy and edit it too.
  const cost = a.design === "merged" ? 3 : 1;
  const params = a.design === "merged" && r.param ? [...v.params, r.param] : v.params;
  return put({ ...l, [a.design]: { ...v, have: l.want, edits: v.edits + cost, params } });
}

export const complete = (p: Pair, l: Lane) =>
  l.done === REQUESTS[p].length && DESIGNS.every((d) => !broken(p, l, d));

/** Edits and breakages if the reader had picked these designs for the two pairs. */
export function total(s: State, pick: Record<Pair, Design>): { edits: number; breaks: number } {
  return PAIRS.reduce((t, p) => {
    const v = s.lanes[p][pick[p]];
    return { edits: t.edits + v.edits, breaks: t.breaks + v.breaks };
  }, { edits: 0, breaks: 0 });
}

/* ---------------- the code on screen, generated from the same rules ---------------- */

export interface CodeLine { text: string; changed: boolean }

function feeFn(name: string, r: Fee): string[] {
  return [
    `function ${name}(cents) {`,
    ...(r.waiveUnder ? [`  if (cents < ${r.waiveUnder}) return 0;`] : []),
    `  return clamp(round(cents / 100), ${r.min}, ${r.max});`,
    "}",
  ];
}

function vatExpr(r: Vat, style: 0 | 1): string {
  const f = r.roundDown ? "floor" : "round";
  return style === 0 ? `${f}(item.net * ${(r.percent / 100).toFixed(2)})` : `${f}((item.net * ${r.percent}) / 100)`;
}

function source(p: Pair, v: Version, d: Design): string[] {
  if (p === "fees") {
    const [refund, payout] = v.have as [Fee, Fee];
    if (d === "apart") return [...feeFn("refundFee", refund), "", ...feeFn("payoutFee", payout)];
    const has = (k: string) => v.params.includes(k);
    const sig = ["cents", ...v.params].join(", ");
    const call = (r: Fee) => ["cents", ...v.params.map((k) => String(r[k as keyof Fee]))].join(", ");
    return [
      `function fee(${sig}) {`,
      ...(has("waiveUnder") ? ["  if (cents < waiveUnder) return 0;"] : refund.waiveUnder ? [`  if (cents < ${refund.waiveUnder}) return 0;`] : []),
      `  return clamp(round(cents / 100), ${has("min") ? "min" : refund.min}, ${has("max") ? "max" : refund.max});`,
      "}",
      "",
      `refundFee = (cents) => fee(${call(refund)});`,
      `payoutFee = (cents) => fee(${call(payout)});`,
    ];
  }
  const [cart, inv] = v.have as [Vat, Vat];
  const guard = (r: Vat, out: string) => (r.booksFree ? [`  if (item.isBook) return ${out};`] : []);
  if (d === "apart") {
    return [
      "function cartTotal(item) {", ...guard(cart, "item.net"), `  return item.net + ${vatExpr(cart, 0)};`, "}", "",
      "function invoiceVat(item) {", ...guard(inv, "0"), `  return ${vatExpr(inv, 1)};`, "}",
    ];
  }
  return [
    "function vatOn(item) {", ...guard(cart, "0"), `  return ${vatExpr(cart, 1)};`, "}", "",
    "cartTotal = (item) => item.net + vatOn(item);",
    "invoiceVat = (item) => vatOn(item);",
  ];
}

/** The version's code now, with the lines that differ from the version it started as. */
export function code(p: Pair, l: Lane, d: Design): CodeLine[] {
  const first = new Set(source(p, lane(p)[d], d));
  return source(p, l[d], d).map((text) => ({ text, changed: !first.has(text) }));
}
