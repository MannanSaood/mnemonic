// Descriptors playground: one attribute name, five things the class can hold under it, one dict.
//
// Purpose. After this, the reader can answer: "obj.x is defined on the class and also stored in
// the instance. Which one do I get?"
// A read asks three places in a fixed order: a data descriptor on the class, the instance dict,
// the rest of the class. property is the first kind, functions and cached_property are the last,
// so the same number in the instance dict is ignored by one and wins over the others.
//
// Results and error texts were compared with CPython 3.13.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Entry = "property" | "cached" | "method" | "value" | "none";
export const ENTRIES: Entry[] = ["property", "cached", "method", "value", "none"];
export const isData = (e: Entry) => e === "property";

/** The three stops of a read, then the error. */
export type Stop = "data" | "dict" | "class" | "error";
export const STOPS: Stop[] = ["data", "dict", "class", "error"];

export const STORED = 500;
/** Each answer of the tax service is one cent higher, so a new call can be told from an old value. */
export const quote = (call: number) => 811 + call;

export interface Tally { reads: number; calls: number }
export type Op = "read" | "assign" | "delete" | "stash";
export interface Event { id: number; op: Op; entry: Entry; stop: Stop | null; result: string; note: string; ok: boolean; called: boolean }

export type Guess = "stored" | "fresh" | "error";
export interface State {
  entry: Entry;
  /** what the instance dict holds under "tax" */
  dict: number | null;
  tally: Record<Entry, Tally>;
  log: Event[];
  guess: Guess | null;
  /** a property was read while the dict held a value; a method was hidden by one */
  ignored: boolean;
  hidden: boolean;
  next: number;
}
export type Action = { type: Op } | { type: "entry"; entry: Entry } | { type: "guess"; guess: Guess } | { type: "reset" };

const zero = (): Record<Entry, Tally> => ({
  property: { reads: 0, calls: 0 }, cached: { reads: 0, calls: 0 }, method: { reads: 0, calls: 0 }, value: { reads: 0, calls: 0 }, none: { reads: 0, calls: 0 },
});
/** The row from the database already carried a tax of 500. */
export function init(): State {
  return { entry: "property", dict: STORED, tally: zero(), log: [], guess: null, ignored: false, hidden: false, next: 1 };
}

export const totalCalls = (st: State) => ENTRIES.reduce((n, e) => n + st.tally[e].calls, 0);

/** Where a read finds its answer, for any combination. */
export function stopOf(entry: Entry, dict: number | null): Stop {
  if (isData(entry)) return "data";
  if (dict !== null) return "dict";
  return entry === "none" ? "error" : "class";
}

function push(st: State, e: Omit<Event, "id" | "entry">, change: Partial<State> = {}): State {
  return { ...st, ...change, next: st.next + 1, log: [{ ...e, id: st.next, entry: st.entry }, ...st.log].slice(0, 12) };
}

function read(st: State): State {
  const stop = stopOf(st.entry, st.dict);
  const called = stop === "data" || (stop === "class" && st.entry === "cached");
  const value = quote(totalCalls(st) + 1);
  const t = st.tally[st.entry];
  st = { ...st, ignored: st.ignored || (st.entry === "property" && st.dict !== null), hidden: st.hidden || (st.entry === "method" && stop === "dict") };
  const tally = { ...st.tally, [st.entry]: { reads: t.reads + 1, calls: t.calls + (called ? 1 : 0) } };
  if (stop === "data") return push(st, { op: "read", stop, ok: true, called, result: String(value), note: st.dict === null ? "property defines __set__, so it is asked first. Its getter calls the tax service." : `property defines __set__, so it is asked first. The ${st.dict} in the dict is never looked at.` }, { tally });
  if (stop === "dict") return push(st, { op: "read", stop, ok: true, called, result: String(st.dict), note: "No data descriptor on the class, so the instance's own value wins." }, { tally });
  if (stop === "error") return push(st, { op: "read", stop, ok: false, called, result: "AttributeError: 'Invoice' object has no attribute 'tax'", note: "All three places are empty." }, { tally });
  if (st.entry === "cached") return push(st, { op: "read", stop, ok: true, called, result: String(value), note: `The dict was empty, so cached_property ran the function and stored ${value} in the dict. The next read stops there.` }, { tally, dict: value });
  if (st.entry === "method") return push(st, { op: "read", stop, ok: true, called, result: "<bound method Invoice.tax>", note: "A function has __get__, which returns it bound to this invoice. Nothing is called yet." }, { tally });
  return push(st, { op: "read", stop, ok: true, called, result: "0", note: "A plain value on the class is returned as it is, for every invoice." }, { tally });
}

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "entry": return a.entry === st.entry ? st : { ...st, entry: a.entry };
    case "guess": return st.guess || revealed(st) ? st : { ...st, guess: a.guess };
    case "read": return read(st);
    case "assign":
      if (isData(st.entry)) return push(st, { op: "assign", stop: "data", ok: false, called: false, result: "AttributeError: property 'tax' of 'Invoice' object has no setter", note: "An assignment asks the class for __set__ first. This property has one that refuses." });
      return push(st, { op: "assign", stop: "dict", ok: true, called: false, result: `dict now holds ${STORED}`, note: "Nothing on the class has __set__, so the value goes into the instance dict." }, { dict: STORED });
    case "delete":
      if (isData(st.entry)) return push(st, { op: "delete", stop: "data", ok: false, called: false, result: "AttributeError: property 'tax' of 'Invoice' object has no deleter", note: "del also asks the class first." });
      if (st.dict === null) return push(st, { op: "delete", stop: "error", ok: false, called: false, result: "AttributeError: 'Invoice' object has no attribute 'tax'", note: "del removes from the instance dict, and there is nothing in it." });
      return push(st, { op: "delete", stop: "dict", ok: true, called: false, result: "dict is empty", note: st.entry === "cached" ? "This is how you clear a cached_property. The next read computes again." : "What the class holds becomes visible again." }, { dict: null });
    case "stash":
      return push(st, { op: "stash", stop: "dict", ok: true, called: false, result: `dict now holds ${STORED}`, note: "Writing to vars(invoice) goes past the lookup, straight into the dict." }, { dict: STORED });
  }
}

/** Answered by a read of the property while the dict holds a value. */
export const revealed = (st: State) => st.ignored;

export interface Challenge { id: string; text: string; met: (st: State) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: "ignored", text: "Read tax and get a number that is different from the one in the dict.", met: (st) => st.ignored },
  { id: "once", text: "Read tax three times with one call to the tax service.", met: (st) => st.tally.cached.reads >= 3 && st.tally.cached.calls === 1 },
  { id: "hidden", text: "Hide a method behind a number.", met: (st) => st.hidden },
];
