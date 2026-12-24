// Slices: a dispatcher builds one header list per tenant by appending that tenant's key to a shared
// base slice. The reader sizes the base, appends for each tenant and sees which array each
// append wrote to.
//
// After this, the reader can answer: when does append overwrite data that another slice is using?
// (When the slice it is given has spare capacity. Then it writes the next slot of the shared array.
// With no spare capacity it copies to a new array. s[:n:n] removes the spare capacity.)
//
// The growth rule is runtime.nextslicecap for a one-element append: double below 256 elements.
// Header is two strings, 32 bytes, and for the sizes used here the doubled array is exactly a
// malloc size class, so the capacity is not rounded up further.

export type Tenant = "acme" | "globex" | "initech";
export const TENANTS: Tenant[] = ["acme", "globex", "initech"];
export type How = "plain" | "capped";
/** A slot holds a shared header ("h1"), a tenant's key ("acme") or nothing yet. */
export type Cell = string | null;
export interface Arr { id: number; cells: Cell[] }
export interface Slice { arr: number; len: number; cap: number }
export interface Last { text: string; arr: number; slot: number; moved: boolean; overwrote: string | null }

export interface State {
  /** Headers in the literal that base started as. */
  literal: number;
  arrays: Arr[];
  base: Slice;
  requests: Partial<Record<Tenant, Slice>>;
  how: How;
  /** Every append made for a tenant so far. */
  appends: number;
  copied: number;
  last: Last | null;
  found: { leak: boolean; lucky: boolean; fixed: boolean; front: boolean };
}
export type Action =
  | { type: "literal"; n: number }
  | { type: "share" }
  | { type: "tenant"; who: Tenant }
  | { type: "how"; how: How }
  | { type: "rewrite"; who: Tenant }
  | { type: "reset" };

export const MAX_LITERAL = 6;

export const nextCap = (oldCap: number, newLen: number): number => {
  if (newLen > 2 * oldCap) return newLen;
  if (oldCap < 256) return 2 * oldCap;
  let c = oldCap;
  while (c < newLen) c += (c + 3 * 256) >> 2;
  return c;
};

const cellsOf = (arrays: Arr[], s: Slice): Cell[] => arrays.find((a) => a.id === s.arr)!.cells.slice(0, s.len);

/** append(s, value): writes in place when there is room, moves to a new array when there is not. */
export function append(arrays: Arr[], s: Slice, value: string): { arrays: Arr[]; out: Slice; moved: boolean; overwrote: string | null } {
  if (s.len < s.cap) {
    const old = arrays.find((a) => a.id === s.arr)!.cells[s.len];
    return {
      arrays: arrays.map((a) => (a.id === s.arr ? { ...a, cells: a.cells.map((c, i) => (i === s.len ? value : c)) } : a)),
      out: { ...s, len: s.len + 1 }, moved: false, overwrote: old,
    };
  }
  const cap = nextCap(s.cap, s.len + 1);
  const id = Math.max(...arrays.map((a) => a.id)) + 1;
  const cells: Cell[] = Array.from({ length: cap }, () => null);
  cellsOf(arrays, s).forEach((c, i) => { cells[i] = c; });
  cells[s.len] = value;
  return { arrays: [...arrays, { id, cells }], out: { arr: id, len: s.len + 1, cap }, moved: true, overwrote: null };
}

/** s[:len(s):len(s)] */
export const clip = (s: Slice): Slice => ({ ...s, cap: s.len });

/** What a tenant's request would send right now. */
export const sent = (s: State, who: Tenant): Cell[] | null => (s.requests[who] ? cellsOf(s.arrays, s.requests[who]!) : null);
/** The request's last header must be that tenant's key. */
export const wrong = (s: State, who: Tenant): boolean => { const c = sent(s, who); return c !== null && c[c.length - 1] !== who; };
export const built = (s: State): Tenant[] => TENANTS.filter((t) => s.requests[t]);
/** Arrays that some slice still points to. The garbage collector frees the others. */
export const live = (s: State): Arr[] => s.arrays.filter((a) => a.id === s.base.arr || TENANTS.some((t) => s.requests[t]?.arr === a.id));

function fresh(n: number, how: How, found: State["found"]): State {
  return {
    literal: n,
    arrays: [{ id: 1, cells: Array.from({ length: n }, (_, i) => `h${i + 1}`) }],
    base: { arr: 1, len: n, cap: n }, requests: {}, how, appends: 0, copied: 0, last: null, found,
  };
}
const none = { leak: false, lucky: false, fixed: false, front: false };
/** Start right after the change request: a literal of three, then one append. */
export const init = (): State => ({ ...share(fresh(3, "plain", none)), copied: 0, last: null });

function share(s: State): State {
  const name = `h${s.base.len + 1}`;
  const r = append(s.arrays, s.base, name);
  return judge({
    ...s, arrays: r.arrays, base: r.out, copied: s.copied + (r.moved ? s.base.len : 0),
    last: { text: `base = append(base, ${name})`, arr: r.out.arr, slot: s.base.len, moved: r.moved, overwrote: r.overwrote },
  });
}

function judge(s: State): State {
  const b = built(s);
  const ok = b.length >= 2 && b.every((t) => !wrong(s, t));
  const f = s.found;
  return {
    ...s, found: {
      ...f,
      leak: f.leak || b.some((t) => wrong(s, t)),
      lucky: f.lucky || (ok && s.how === "plain"),
      fixed: f.fixed || (ok && s.how === "capped" && s.base.cap > s.base.len),
    },
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "literal": return fresh(Math.min(MAX_LITERAL, Math.max(1, Math.round(a.n))), s.how, s.found);
    // One array of 12 slots is as much as the drawing holds.
    case "share": return s.base.len < 2 * MAX_LITERAL && (s.base.len < s.base.cap || s.base.cap <= MAX_LITERAL) ? share(s) : s;
    case "tenant": {
      const from = s.how === "capped" ? clip(s.base) : s.base;
      const r = append(s.arrays, from, a.who);
      const expr = s.how === "capped" ? `base[:${from.len}:${from.len}]` : "base";
      return judge({
        ...s, arrays: r.arrays, requests: { ...s.requests, [a.who]: r.out },
        appends: s.appends + 1, copied: s.copied + (r.moved ? from.len : 0),
        last: { text: `${a.who} = append(${expr}, key)`, arr: r.out.arr, slot: from.len, moved: r.moved, overwrote: r.overwrote === a.who ? null : r.overwrote },
      });
    }
    // A tenant list built with the old expression would hide the difference, so start over.
    case "how": return { ...s, how: a.how, requests: {}, appends: 0, copied: 0, last: null, arrays: s.arrays.filter((x) => x.id === s.base.arr).map((x) => ({ ...x, cells: x.cells.map((c, i) => (i < s.base.len ? c : null)) })) };
    case "rewrite": {
      const t = s.requests[a.who];
      if (!t) return s;
      const old = cellsOf(s.arrays, t)[0];
      const arrays = s.arrays.map((x) => (x.id === t.arr ? { ...x, cells: x.cells.map((c, i) => (i === 0 ? "h1*" : c)) } : x));
      return { ...s, arrays, last: { text: `${a.who}[0] = changed`, arr: t.arr, slot: 0, moved: false, overwrote: old === "h1*" ? null : old }, found: { ...s.found, front: s.found.front || s.base.arr === t.arr } };
    }
    case "reset": return init();
  }
}
