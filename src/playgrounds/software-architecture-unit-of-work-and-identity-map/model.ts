// Purpose: after this, the reader can answer: "Two functions in one request change the same order. Why can
// one change vanish, why does a transaction not bring it back, and what does a session do about it?"
// The insight: the change vanishes because there are two copies in memory. A transaction makes the writes
// one unit. Only sharing one object per row, and writing it once at the end, removes the second copy.
//
// One request is a list of lines. The same lines run in two worlds: "apart", where each function loads and
// saves for itself, and "session". The reader moves through the lines, reorders them and cuts the power.

export type World = "apart" | "session";
export type First = "page" | "coupon";
export interface Settings { first: First; tx: boolean; wrap: boolean; coupon: boolean }

export type Op =
  | "begin" | "loadPage" | "wrap" | "loadCoupon" | "discount" | "saveCoupon" | "markCoupon" | "savePage" | "commit";

export interface Row { total: number; gift: boolean; used: boolean }
export const START: Row = { total: 8000, gift: false, used: false };
export const WRAP = 300, DISCOUNT = 500;

export interface Copy { total: number; gift: boolean }
export interface Mem { page: Copy | null; coupon: Copy | null }
export interface Snap {
  /** what every other request can see */
  db: Row;
  /** written inside an open transaction, not yet visible */
  pending: Row | null;
  mem: Mem;
  /** the session's object, and whether the coupon is to be marked */
  shared: Copy | null;
  mark: boolean;
  sql: string[];
}

export function program(s: Settings): Op[] {
  const coupon: Op[] = s.coupon ? ["loadCoupon", "discount", "saveCoupon", "markCoupon"] : [];
  const page: Op[] = s.wrap ? ["loadPage", "wrap"] : ["loadPage"];
  const body = s.first === "page" ? [...page, ...coupon, "savePage" as Op] : [...coupon, ...page, "savePage" as Op];
  return ["begin", ...body, "commit"];
}

/** Which function a line belongs to, for the reader. */
export const owner = (op: Op) => (op === "loadPage" || op === "wrap" || op === "savePage" ? "edit" : op === "begin" || op === "commit" ? "" : "redeem");

export function lineText(op: Op, world: World, s: Settings): string {
  const apart: Record<Op, string> = {
    begin: s.tx ? "begin transaction" : "(no transaction)",
    loadPage: "order = load(881)", wrap: "gift wrap, +3.00",
    loadCoupon: "order = load(881)", discount: "−5.00", saveCoupon: "save(order)", markCoupon: "mark coupon used",
    savePage: "save(order)", commit: s.tx ? "commit" : "(done)",
  };
  const session: Record<Op, string> = {
    begin: "open session",
    loadPage: "order = s.order(881)", wrap: "gift wrap, +3.00",
    loadCoupon: "order = s.order(881)", discount: "−5.00", saveCoupon: "(nothing to save)", markCoupon: "coupon.used = true",
    savePage: "(nothing to save)", commit: "s.commit()",
  };
  return (world === "apart" ? apart : session)[op];
}

const fresh = (): Snap => ({ db: START, pending: null, mem: { page: null, coupon: null }, shared: null, mark: false, sql: [] });
const pick = (r: Row): Copy => ({ total: r.total, gift: r.gift });

function apart(w: Snap, op: Op, s: Settings): Snap {
  const seen = w.pending ?? w.db;
  const write = (r: Row, sql: string): Snap => ({ ...w, ...(s.tx ? { pending: r } : { db: r }), sql: [...w.sql, sql] });
  switch (op) {
    case "begin": return s.tx ? { ...w, pending: w.db } : w;
    case "loadPage": return { ...w, mem: { ...w.mem, page: pick(seen) }, sql: [...w.sql, "SELECT order"] };
    case "loadCoupon": return { ...w, mem: { ...w.mem, coupon: pick(seen) }, sql: [...w.sql, "SELECT order"] };
    case "wrap": return { ...w, mem: { ...w.mem, page: { total: w.mem.page!.total + WRAP, gift: true } } };
    case "discount": return { ...w, mem: { ...w.mem, coupon: { ...w.mem.coupon!, total: w.mem.coupon!.total - DISCOUNT } } };
    case "saveCoupon": return write({ ...seen, ...w.mem.coupon! }, "UPDATE order");
    case "markCoupon": return write({ ...seen, used: true }, "UPDATE coupon");
    case "savePage": return write({ ...seen, ...w.mem.page! }, "UPDATE order");
    case "commit": return s.tx ? { ...w, db: w.pending!, pending: null } : w;
  }
}

function session(w: Snap, op: Op): Snap {
  switch (op) {
    case "loadPage": case "loadCoupon":
      return w.shared ? w : { ...w, shared: pick(w.db), sql: [...w.sql, "SELECT order"] };
    case "wrap": return { ...w, shared: { total: w.shared!.total + WRAP, gift: true } };
    case "discount": return { ...w, shared: { ...w.shared!, total: w.shared!.total - DISCOUNT } };
    case "markCoupon": return { ...w, mark: true, sql: [...w.sql, "SELECT coupon"] };
    case "commit": {
      const o = w.shared!, changed = o.total !== w.db.total || o.gift !== w.db.gift;
      return { ...w, db: { ...o, used: w.db.used || w.mark }, sql: [...w.sql, ...(changed ? ["UPDATE order"] : []), ...(w.mark ? ["UPDATE coupon"] : [])] };
    }
    default: return w;
  }
}

/** The world after the first `pos` lines. */
export function runTo(world: World, s: Settings, pos: number): Snap {
  return program(s).slice(0, pos).reduce((w, op) => (world === "apart" ? apart(w, op, s) : session(w, op)), fresh());
}

/** What the business asked for. */
export const wanted = (s: Settings): Row => ({
  total: START.total + (s.wrap ? WRAP : 0) - (s.coupon ? DISCOUNT : 0), gift: s.wrap, used: s.coupon,
});
const same = (a: Row, b: Row) => a.total === b.total && a.gift === b.gift && a.used === b.used;
export type Verdict = "untouched" | "whole" | "wrong";
export const verdict = (s: Settings, db: Row): Verdict => (same(db, wanted(s)) ? "whole" : same(db, START) ? "untouched" : "wrong");

export type Predict = "78" | "83" | "75";
export const PREDICT_ANSWER: Predict = "83";

export interface State { set: Settings; pos: number; cut: boolean; predict: Predict | null; revealed: boolean }
export const init = (): State => ({ set: { first: "page", tx: false, wrap: true, coupon: true }, pos: 0, cut: false, predict: null, revealed: false });
export type Action =
  | { type: "next" } | { type: "back" } | { type: "end" } | { type: "cut" } | { type: "restart" } | { type: "reset" }
  | { type: "goto"; pos: number }
  | { type: "set"; set: Partial<Settings> }
  | { type: "predict"; value: Predict };

export function step(st: State, a: Action): State {
  const n = program(st.set).length;
  const at = (pos: number): State => {
    const p = Math.max(0, Math.min(n, pos));
    return { ...st, pos: p, cut: false, revealed: st.revealed || p === n };
  };
  switch (a.type) {
    case "next": return st.cut ? st : at(st.pos + 1);
    case "back": return at(st.pos - 1);
    case "end": return at(n);
    case "goto": return at(a.pos);
    case "cut": return st.pos === 0 || st.pos === n ? st : { ...st, cut: true };
    case "restart": return { ...st, pos: 0, cut: false };
    case "set": return { ...st, set: { ...st.set, ...a.set }, pos: 0, cut: false };
    case "predict": return st.revealed ? st : { ...st, predict: a.value };
    case "reset": return init();
  }
}
export const euros = (c: number) => (c / 100).toFixed(2);
export const writes = (w: Snap) => w.sql.filter((q) => q.startsWith("UPDATE")).length;
