// One shop writes a price while two pages read it. The reader marks the line at which put and get take
// effect, and a checker plays every possible order of steps against that choice.
//
// Purpose. After this, the reader can answer: "At which step does this operation take effect, and what if there is none?"
// If one pair of lines explains all schedules, the store is linearizable. If no pair does, look for a stale read.

export type Design = "version" | "cache";
export const DESIGNS: Record<Design, { name: string; put: string[]; get: string[] }> = {
  version: {
    name: "with versions",
    put: ["save the price under a new version", "set the version", "write a line to the log"],
    get: ["read the version", "load the price of that version"],
  },
  cache: {
    name: "with a cache",
    put: ["save the price", "delete the cached copy"],
    get: ["look in the cache, return if it is there", "load the price from the store", "put it into the cache"],
  },
};
export type Price = "old" | "new";
export const CLIENTS = ["shop", "page 1", "page 2"] as const;

export interface Step { who: number; line: number; text: string }
export interface Call { who: number; from: number; to: number; /** time of each line it ran */ at: (number | undefined)[]; result: Price }
export interface Trace { steps: Step[]; calls: Call[] }

interface Memory { store: Price; saved: boolean; version: Price; cache: Price | null }
/** Runs one line. Returns the new memory, and the result if the call is done. */
function runLine(design: Design, m: Memory, who: number, line: number, held: Price | null): { m: Memory; held: Price | null; done: boolean; text: string } {
  if (who === 0) {
    const text = DESIGNS[design].put[line], done = line === DESIGNS[design].put.length - 1;
    if (design === "version") return { m: line === 0 ? { ...m, saved: true } : line === 1 ? { ...m, version: "new" } : m, held: "new", done, text };
    return { m: line === 0 ? { ...m, store: "new" } : { ...m, cache: null }, held: "new", done, text };
  }
  if (design === "version") return line === 0
    ? { m, held: m.version, done: false, text: `reads the version: ${m.version}` }
    : { m, held, done: true, text: `loads the ${held} price` };
  if (line === 0) return m.cache ? { m, held: m.cache, done: true, text: `finds the ${m.cache} price in the cache` } : { m, held, done: false, text: "finds nothing in the cache" };
  if (line === 1) return { m, held: m.store, done: false, text: `loads the ${m.store} price` };
  return { m: { ...m, cache: held }, held, done: true, text: `puts the ${held} price into the cache` };
}

const traces = new Map<Design, Trace[]>();
/** Every order in which the three calls can run, one step at a time. */
export function allTraces(design: Design): Trace[] {
  const known = traces.get(design);
  if (known) return known;
  const out: Trace[] = [];
  const go = (m: Memory, line: number[], held: (Price | null)[], done: boolean[], steps: Step[], at: (number | undefined)[][]) => {
    if (done.every(Boolean)) {
      out.push({ steps, calls: at.map((a, who) => { const t = a.filter((x) => x !== undefined); return { who, from: t[0], to: t[t.length - 1], at: a, result: held[who]! }; }) });
      return;
    }
    for (let who = 0; who < 3; who++) {
      if (done[who]) continue;
      const r = runLine(design, m, who, line[who], held[who]);
      const set = <T,>(list: T[], v: T) => list.map((x, i) => (i === who ? v : x));
      go(r.m, set(line, line[who] + 1), set(held, r.held), set(done, r.done), [...steps, { who, line: line[who], text: r.text }], set(at, [...at[who], steps.length]));
    }
  };
  go({ store: "old", saved: false, version: "old", cache: null }, [0, 0, 0], [null, null, null], [false, false, false], [], [[], [], []]);
  traces.set(design, out);
  return out;
}

export interface Choice { put: number; get: number }
/** Do the results fit the order given by the chosen lines? A read that ended early takes effect at its last line. */
export function fits(t: Trace, c: Choice): boolean {
  const put = t.calls[0].at[c.put]!;
  return t.calls.slice(1).every((g) => ((g.at[c.get] ?? g.to) > put ? "new" : "old") === g.result);
}
/** A read that started after the shop heard that the price is changed, and still got the old one. */
export const staleRead = (t: Trace) => t.calls.slice(1).find((g) => g.result === "old" && g.from > t.calls[0].to) ?? null;

export interface Report { total: number; bad: number; example: Trace | null; stale: number }
export function check(design: Design, c: Choice): Report {
  const all = allTraces(design), bad = all.filter((t) => !fits(t, c)), stale = all.filter((t) => staleRead(t));
  // Show a stale read if there is one: it needs no choice of lines to be wrong.
  return { total: all.length, bad: bad.length, stale: stale.length, example: stale[0] ?? bad[0] ?? null };
}
export const pairs = (design: Design): Choice[] => DESIGNS[design].put.flatMap((_, put) => DESIGNS[design].get.map((_, get) => ({ put, get })));
export const goodPairs = (design: Design) => pairs(design).filter((c) => check(design, c).bad === 0);

export type Guess = "one" | "many" | "none";
export const ANSWER: Guess = "none";
export interface Try extends Choice { design: Design }
export interface State { design: Design; put: number | null; get: number | null; checked: boolean; guess: Guess | null; tried: Try[] }
export type Action = { type: "guess"; guess: Guess } | { type: "design"; design: Design } | { type: "mark"; op: "put" | "get"; line: number } | { type: "check" } | { type: "reset" };
export const init = (): State => ({ design: "version", put: null, get: null, checked: false, guess: null, tried: [] });
export const triedPairs = (s: State, design: Design) => s.tried.filter((t) => t.design === design);
/** The reader has seen that the cache has no pair: after three failed tries. */
export const revealed = (s: State) => triedPairs(s, "cache").length >= 3;
export const solved = (s: State) => triedPairs(s, "version").some((t) => check("version", t).bad === 0);
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "design": return { ...s, design: a.design, put: null, get: null, checked: false };
    case "mark": return { ...s, [a.op]: a.line, checked: false };
    case "check": {
      if (s.put === null || s.get === null || s.checked) return s;
      const t: Try = { design: s.design, put: s.put, get: s.get };
      const known = s.tried.some((x) => x.design === t.design && x.put === t.put && x.get === t.get);
      return { ...s, checked: true, tried: known ? s.tried : [...s.tried, t] };
    }
    case "reset": return init();
  }
}
