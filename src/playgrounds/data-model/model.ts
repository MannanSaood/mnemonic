// Data-model playground: a `Page` of invoices from a paginated billing API. The reader toggles
// which special methods class Page defines, picks an ordinary expression (len(page), for, in,
// while last:, ==, seen.add, sorted, with), predicts what Python will call, and runs it. The
// trace shows the lookup the interpreter actually performs: on type(page), never on the
// instance, with the documented fallbacks (iteration through __getitem__, truth through
// __len__, == through identity) and the TypeError when nothing is left.
//
// Purpose. After this, the reader can answer: "When I write len(x), x[i], for, in, if x:, ==,
// a set add, sorted() or with, which special method does Python look up, where does it look,
// and what does it fall back to when the method is missing?"
//
// The starting class is a plausible first draft (__getitem__ and __eq__ only). It iterates by
// accident, its empty last page is true, and it cannot go in a set.
//
// Behaviour checked against docs.python.org/3/reference/datamodel.html and by running the same
// class on CPython 3.11 and 3.13 (error messages are copied from those runs).
//
// Plain state + a pure step function, so it can be tested without a browser.

export const METHODS = ["__len__", "__bool__", "__getitem__", "__iter__", "__contains__", "__eq__", "__hash__", "__lt__", "__enter__"] as const;
export type Method = (typeof METHODS)[number];
export type Defs = Record<Method, boolean>;

/** The line each toggle adds to class Page. */
export const METHOD_SRC: Record<Method, string> = {
  __len__: "def __len__(self): return len(self.rows)",
  __bool__: "def __bool__(self): return bool(self.rows)",
  __getitem__: "def __getitem__(self, i): return self.rows[i]",
  __iter__: "def __iter__(self): return iter(self.rows)",
  __contains__: "def __contains__(self, inv): return inv in self.rows",
  __eq__: "def __eq__(self, other): same number and rows",
  __hash__: "def __hash__(self): return hash(self.number)",
  __lt__: "def __lt__(self, other): return self.number < other.number",
  __enter__: "def __enter__ / __exit__: close the HTTP response",
};

/** A first draft a competent engineer might write: index into rows, compare pages. */
export const START_DEFS: Defs = {
  __len__: false, __bool__: false, __getitem__: true, __iter__: false, __contains__: false,
  __eq__: true, __hash__: false, __lt__: false, __enter__: false,
};

export const ROWS = ["inv_101", "inv_102", "inv_103"];

export const EXPRS = ["len", "index", "for", "in", "truth", "eq", "hash", "sorted", "with"] as const;
export type ExprId = (typeof EXPRS)[number];

export const EXPR: Record<ExprId, { code: string; context: string }> = {
  len: { code: "len(page)", context: "page is page 1 of the invoice export: 3 rows." },
  index: { code: "page[0]", context: "The first invoice on the page." },
  for: { code: "for inv in page: ledger.write(inv)", context: "Write every invoice on the page." },
  in: { code: "inv_102 in page", context: "Is this invoice on the page?" },
  truth: { code: "while last: ...", context: "last is the empty page the v2 API sends after the final page." },
  eq: { code: "page == again", context: "again is page 1 fetched a second time: same number, same rows." },
  hash: { code: "seen.add(page)", context: "Remember exported pages in a set, so a restart can skip them." },
  sorted: { code: "sorted([last, page])", context: "Put pages back in page order." },
  with: { code: "with page: ...", context: "Close the page's HTTP response when the block ends." },
};

/** What the reader can predict for each expression. The lists never change with the toggles. */
export const OPTIONS: Record<ExprId, { value: string; label: string }[]> = {
  len: [
    { value: "hook", label: "Page.__len__ → 3" },
    { value: "instance", label: "the instance's own self.__len__ → 3" },
    { value: "error", label: "TypeError" },
  ],
  index: [
    { value: "hook", label: "Page.__getitem__(0)" },
    { value: "iter", label: "Page.__iter__, first item" },
    { value: "error", label: "TypeError" },
  ],
  for: [
    { value: "iter", label: "Page.__iter__" },
    { value: "getitem", label: "__getitem__(0), (1), … until IndexError" },
    { value: "error", label: "TypeError" },
  ],
  in: [
    { value: "contains", label: "Page.__contains__" },
    { value: "iter", label: "__iter__, then == on each row" },
    { value: "getitem", label: "__getitem__(0), (1), … then ==" },
    { value: "error", label: "TypeError" },
  ],
  truth: [
    { value: "bool", label: "Page.__bool__ → False" },
    { value: "len", label: "Page.__len__ → 0, so False" },
    { value: "default", label: "no hook, so True" },
    { value: "error", label: "TypeError" },
  ],
  eq: [
    { value: "hook", label: "Page.__eq__ → True" },
    { value: "identity", label: "falls back to identity → False" },
    { value: "error", label: "TypeError" },
  ],
  hash: [
    { value: "hook", label: "Page.__hash__, added" },
    { value: "identity", label: "object.__hash__ (identity), added" },
    { value: "error", label: "TypeError: unhashable" },
  ],
  sorted: [
    { value: "hook", label: "Page.__lt__ orders them" },
    { value: "identity", label: "ordered by id(), any order" },
    { value: "error", label: "TypeError" },
  ],
  with: [
    { value: "hook", label: "__enter__, body, __exit__" },
    { value: "noop", label: "the body just runs" },
    { value: "error", label: "TypeError" },
  ],
};

export type HopKind = "look" | "miss" | "skip" | "call" | "fallback" | "error" | "bug" | "result";
export interface Hop { kind: HopKind; text: string }

export interface Outcome {
  id: string;
  hops: Hop[];
  /** One line: what the expression produced. */
  result: string;
  /** One line: why. */
  why: string;
  error: boolean;
  /** A fallback path was taken (not the direct hook). */
  fallback: boolean;
  /** Ran without an exception but did the wrong thing for this code. */
  bug: boolean;
}

const ty = (obj = "page"): Hop => ({ kind: "look", text: `type(${obj}) is Page: look on the class, not the instance` });
const miss = (m: string): Hop => ({ kind: "miss", text: `Page.${m}: not defined` });
const skipInst = (obj = "page"): Hop => ({ kind: "skip", text: `${obj}.__dict__['__len__'] is never consulted` });

/** The lookup Python performs for one expression, given what class Page defines. Pure. */
export function evaluate(expr: ExprId, d: Defs, patched: boolean): Outcome {
  switch (expr) {
    case "len": {
      const hops: Hop[] = [ty()];
      if (patched) hops.push(skipInst());
      if (d.__len__) {
        hops.push({ kind: "call", text: "Page.__len__(page) → 3" }, { kind: "result", text: "3" });
        return { id: "hook", hops, result: "3", why: "len() calls the __len__ it finds on type(page).", error: false, fallback: false, bug: false };
      }
      hops.push(miss("__len__"), { kind: "error", text: "TypeError: object of type 'Page' has no len()" });
      return {
        id: "error", hops, result: "TypeError: object of type 'Page' has no len()",
        why: patched
          ? "self.__len__ lives in the instance dict. len() looks only at type(page), so the instance attribute is invisible to it, though page.__len__() still works by hand."
          : "len() has no fallback: no __len__ on the class means no length.",
        error: true, fallback: false, bug: false,
      };
    }
    case "index": {
      const hops: Hop[] = [ty()];
      if (d.__getitem__) {
        hops.push({ kind: "call", text: "Page.__getitem__(page, 0) → inv_101" });
        return { id: "hook", hops, result: "inv_101", why: "Subscription calls __getitem__ on the class. __iter__ plays no part.", error: false, fallback: false, bug: false };
      }
      hops.push(miss("__getitem__"), { kind: "error", text: "TypeError: 'Page' object is not subscriptable" });
      return { id: "error", hops, result: "TypeError: 'Page' object is not subscriptable", why: "page[0] needs __getitem__. Being iterable is not enough.", error: true, fallback: false, bug: false };
    }
    case "for": {
      const hops: Hop[] = [ty(), { kind: "look", text: "for calls iter(page)" }];
      if (d.__iter__) {
        hops.push({ kind: "call", text: "Page.__iter__(page) → a list_iterator" });
        for (const r of ROWS) hops.push({ kind: "call", text: `next() → ${r}` });
        hops.push({ kind: "result", text: "next() raises StopIteration: the loop ends" });
        return { id: "iter", hops, result: "3 invoices written", why: "iter() found __iter__ on the class and used the iterator it returned.", error: false, fallback: false, bug: false };
      }
      hops.push(miss("__iter__"));
      if (d.__getitem__) {
        hops.push({ kind: "fallback", text: "Page.__getitem__ exists: use the old sequence protocol" });
        ROWS.forEach((r, i) => hops.push({ kind: "call", text: `Page.__getitem__(page, ${i}) → ${r}` }));
        hops.push({ kind: "result", text: "Page.__getitem__(page, 3) raises IndexError: the loop ends" });
        return {
          id: "getitem", hops, result: "3 invoices written",
          why: "With no __iter__, iter() falls back to calling __getitem__ with 0, 1, 2, … and stops at IndexError.",
          error: false, fallback: true, bug: false,
        };
      }
      hops.push(miss("__getitem__"), { kind: "error", text: "TypeError: 'Page' object is not iterable" });
      return { id: "error", hops, result: "TypeError: 'Page' object is not iterable", why: "Neither __iter__ nor __getitem__: nothing to iterate with.", error: true, fallback: false, bug: false };
    }
    case "in": {
      const hops: Hop[] = [ty()];
      if (d.__contains__) {
        hops.push({ kind: "call", text: "Page.__contains__(page, inv_102) → True" });
        return { id: "contains", hops, result: "True", why: "in calls __contains__ on the container's class: here one list lookup.", error: false, fallback: false, bug: false };
      }
      hops.push(miss("__contains__"));
      if (d.__iter__) {
        hops.push(
          { kind: "fallback", text: "iterate with Page.__iter__ and compare each row" },
          { kind: "call", text: "next() → inv_101 == inv_102? False" },
          { kind: "call", text: "next() → inv_102 == inv_102? True" },
          { kind: "result", text: "True" },
        );
        return { id: "iter", hops, result: "True", why: "With no __contains__, in walks the iterator and compares each item until one matches.", error: false, fallback: true, bug: false };
      }
      hops.push(miss("__iter__"));
      if (d.__getitem__) {
        hops.push(
          { kind: "fallback", text: "old sequence protocol: index from 0 and compare" },
          { kind: "call", text: "Page.__getitem__(page, 0) → inv_101 == inv_102? False" },
          { kind: "call", text: "Page.__getitem__(page, 1) → inv_102 == inv_102? True" },
          { kind: "result", text: "True" },
        );
        return { id: "getitem", hops, result: "True", why: "No __contains__ and no __iter__, so in indexes from 0 with __getitem__ until a match or IndexError.", error: false, fallback: true, bug: false };
      }
      hops.push(miss("__getitem__"), { kind: "error", text: "TypeError: argument of type 'Page' is not iterable" });
      return { id: "error", hops, result: "TypeError: argument of type 'Page' is not iterable", why: "in tried __contains__, then __iter__, then __getitem__. All missing.", error: true, fallback: false, bug: false };
    }
    case "truth": {
      const hops: Hop[] = [ty("last")];
      if (patched) hops.push(skipInst("last"));
      if (d.__bool__) {
        hops.push({ kind: "call", text: "Page.__bool__(last) → False" }, { kind: "result", text: "False: the export stops" });
        return { id: "bool", hops, result: "False: the loop ends", why: "Truth testing calls __bool__ first.", error: false, fallback: false, bug: false };
      }
      hops.push(miss("__bool__"));
      if (d.__len__) {
        hops.push({ kind: "fallback", text: "no __bool__: try __len__" }, { kind: "call", text: "Page.__len__(last) → 0, so False" }, { kind: "result", text: "False: the export stops" });
        return { id: "len", hops, result: "False: the loop ends", why: "With no __bool__, truth falls back to __len__: zero means false, like an empty list.", error: false, fallback: true, bug: false };
      }
      hops.push(miss("__len__"), { kind: "bug", text: "no hook at all: every object is true → True" }, { kind: "bug", text: "list_invoices(cursor=None) returns page 1 again" });
      return {
        id: "default", hops, result: "True: the loop fetches page 1 again, forever",
        why: patched
          ? "The instance's __len__ is ignored, the class has neither __bool__ nor __len__, so the empty page is true."
          : "A class with neither __bool__ nor __len__ makes every instance true, even one with no rows.",
        error: false, fallback: true, bug: true,
      };
    }
    case "eq": {
      const hops: Hop[] = [ty()];
      if (d.__eq__) {
        hops.push({ kind: "call", text: "Page.__eq__(page, again) → True" });
        return { id: "hook", hops, result: "True", why: "== calls the left operand's __eq__, found on its class.", error: false, fallback: false, bug: false };
      }
      hops.push(
        { kind: "fallback", text: "object.__eq__(page, again): not the same object → NotImplemented" },
        { kind: "fallback", text: "reflected: object.__eq__(again, page) → NotImplemented" },
        { kind: "bug", text: "both sides gave up: == compares identity → False" },
      );
      return { id: "identity", hops, result: "False", why: "Without __eq__, == means is. Two fetches of the same page are two objects.", error: false, fallback: true, bug: true };
    }
    case "hash": {
      const hops: Hop[] = [ty()];
      if (d.__hash__) {
        hops.push({ kind: "call", text: "Page.__hash__(page) → hash(1)" }, { kind: "result", text: "added; seen.add(again) would find it" });
        return {
          id: "hook", hops, result: "added",
          why: d.__eq__ ? "Equal pages hash equal (both use the page number), so the set can dedupe them." : "Hashable, but with no __eq__ the set still compares by identity, so again would be added as a second page.",
          error: false, fallback: false, bug: !d.__eq__,
        };
      }
      if (d.__eq__) {
        hops.push(
          { kind: "miss", text: "Page.__hash__ is None: class creation set it, because Page defines __eq__ and not __hash__" },
          { kind: "error", text: "TypeError: unhashable type: 'Page'" },
        );
        return {
          id: "error", hops, result: "TypeError: unhashable type: 'Page'",
          why: "Defining __eq__ without __hash__ sets __hash__ to None, so equal objects can never land in different hash slots.",
          error: true, fallback: false, bug: false,
        };
      }
      hops.push(miss("__hash__"), { kind: "fallback", text: "object.__hash__(page): derived from id(page)" }, { kind: "bug", text: "added; seen.add(again) adds a second copy" });
      return { id: "identity", hops, result: "added (by identity)", why: "With neither __eq__ nor __hash__, pages hash and compare by identity, so a set cannot dedupe a refetched page.", error: false, fallback: true, bug: true };
    }
    case "sorted": {
      const hops: Hop[] = [{ kind: "look", text: "sorted() compares with < only" }, ty()];
      if (d.__lt__) {
        hops.push({ kind: "call", text: "page < last → Page.__lt__(page, last) → True" }, { kind: "result", text: "[page 1, last (page 3)]" });
        return { id: "hook", hops, result: "[page 1, last]", why: "sorted() only ever asks <, so __lt__ alone is enough.", error: false, fallback: false, bug: false };
      }
      hops.push(
        miss("__lt__"),
        { kind: "fallback", text: "reflected: last > page → Page.__gt__: not defined" },
        { kind: "error", text: "TypeError: '<' not supported between instances of 'Page' and 'Page'" },
      );
      return { id: "error", hops, result: "TypeError: '<' not supported between instances of 'Page' and 'Page'", why: "Unlike ==, ordering has no identity fallback.", error: true, fallback: false, bug: false };
    }
    case "with": {
      const hops: Hop[] = [ty()];
      if (d.__enter__) {
        hops.push(
          { kind: "call", text: "Page.__enter__(page) → page" },
          { kind: "call", text: "the body runs" },
          { kind: "call", text: "Page.__exit__(page, None, None, None): response closed" },
        );
        return { id: "hook", hops, result: "response closed", why: "with looks up __enter__ and __exit__ on the class, then calls __exit__ however the block ends.", error: false, fallback: false, bug: false };
      }
      hops.push(miss("__enter__"), { kind: "error", text: "TypeError: 'Page' object does not support the context manager protocol" });
      return { id: "error", hops, result: "TypeError: 'Page' object does not support the context manager protocol", why: "with needs both methods on the class, and checks before the body runs.", error: true, fallback: false, bug: false };
    }
  }
}

/* ---------------- state ---------------- */

export interface RunRecord {
  id: number;
  expr: ExprId;
  guess: string;
  outcome: Outcome;
  correct: boolean;
  defs: Defs;
  patched: boolean;
}

export interface State {
  defs: Defs;
  /** __init__ also does self.__len__ = lambda: len(self.rows): a method on the instance. */
  patched: boolean;
  expr: ExprId;
  guess: string | null;
  /** The run for the current round, shown until the reader changes anything. */
  shown: RunRecord | null;
  history: RunRecord[];
}

export type Action =
  | { type: "toggle"; method: Method }
  | { type: "patch" }
  | { type: "pick"; expr: ExprId }
  | { type: "guess"; guess: string }
  | { type: "run" }
  | { type: "reset" };

export function init(): State {
  return { defs: { ...START_DEFS }, patched: false, expr: "for", guess: null, shown: null, history: [] };
}

/** Any change starts a new round: predict again before running. */
const newRound = (st: State, patch: Partial<State>): State => ({ ...st, ...patch, guess: null, shown: null });

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset":
      return init();
    case "toggle":
      return newRound(st, { defs: { ...st.defs, [a.method]: !st.defs[a.method] } });
    case "patch":
      return newRound(st, { patched: !st.patched });
    case "pick":
      return a.expr === st.expr && !st.shown ? st : newRound(st, { expr: a.expr });
    case "guess":
      if (st.shown || !OPTIONS[st.expr].some((o) => o.value === a.guess)) return st;
      return { ...st, guess: a.guess };
    case "run": {
      if (st.shown || st.guess === null) return st;
      const outcome = evaluate(st.expr, st.defs, st.patched);
      const rec: RunRecord = {
        id: st.history.length + 1, expr: st.expr, guess: st.guess, outcome,
        correct: st.guess === outcome.id, defs: { ...st.defs }, patched: st.patched,
      };
      return { ...st, shown: rec, history: [rec, ...st.history] };
    }
  }
}

/* ---------------- challenges and score ---------------- */

export interface Goal { id: string; text: string; met: (h: RunRecord[]) => boolean }
export const GOALS: Goal[] = [
  { id: "fallback", text: "Iterate a Page that has no __iter__.", met: (h) => h.some((r) => r.expr === "for" && r.outcome.id === "getitem") },
  { id: "stop", text: "Make while last: stop on the empty page, without writing __bool__.", met: (h) => h.some((r) => r.expr === "truth" && r.outcome.id === "len") },
  { id: "dedupe", text: "Make seen.add(page) work while page == again is still True.", met: (h) => h.some((r) => r.expr === "hash" && r.outcome.id === "hook" && r.defs.__eq__) },
  { id: "instance", text: "Try fixing len(page) with self.__len__ in __init__.", met: (h) => h.some((r) => r.expr === "len" && r.patched && !r.defs.__len__) },
];

export interface Score { runs: number; right: number; fallbacks: number; errors: number; silent: number; exprs: number }
export function score(h: RunRecord[]): Score {
  return {
    runs: h.length,
    right: h.filter((r) => r.correct).length,
    fallbacks: h.filter((r) => r.outcome.fallback).length,
    errors: h.filter((r) => r.outcome.error).length,
    silent: h.filter((r) => r.outcome.bug).length,
    exprs: new Set(h.map((r) => r.expr)).size,
  };
}

const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;

/** The closing sentence, built from the reader's own runs. */
export function takeaway(h: RunRecord[]): string | null {
  if (h.length === 0) return null;
  const s = score(h);
  return `You predicted ${s.right} of ${n(s.runs, "lookup")} across ${n(s.exprs, "kind")} of expression. ` +
    `${n(s.fallbacks, "run")} took a fallback, ${n(s.errors, "run")} ended in TypeError, and ${n(s.silent, "run")} raised nothing yet did the wrong thing. ` +
    "Every outcome was decided by what class Page defines: Python looks up the special method on type(page), falls back in a fixed order, and never asks the instance.";
}
