// MRO playground: a Refund record built from three mixins, saved once.
//
// Purpose. After this, the reader can answer: "Whose save() does super().save() call?"
// The next class in the order of the object that is being saved. The class that contains the call
// does not decide it, and a class that does not pass the call on ends the chain for all after it.
//
// The order is computed with C3, the algorithm that CPython uses. All 1296 combinations of base
// order, links and parents were compared with CPython 3.13.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Mixin = "Timestamped" | "Audited" | "Versioned";
export type Name = Mixin | "Record";
export const MIXINS: Mixin[] = ["Timestamped", "Audited", "Versioned"];

/** How a mixin's save() goes on: super().save(), Record.save(self), or not at all. */
export type Link = "super" | "record" | "none";
export const LINKS: Link[] = ["super", "record", "none"];
/** What the mixins inherit from: Record, or nothing but object. */
export type Parent = "Record" | "object";

export interface Config { bases: Name[]; links: Record<Mixin, Link>; parent: Parent }

/* ---------------- C3 ---------------- */

/** Merge parent orders: take the first head that is in no other list's tail. null if there is none. */
export function merge(lists: string[][]): string[] | null {
  const out: string[] = [];
  let rest = lists.filter((l) => l.length > 0);
  while (rest.length > 0) {
    const head = rest.map((l) => l[0]).find((h) => rest.every((l) => !l.slice(1).includes(h)));
    if (head === undefined) return null;
    out.push(head);
    rest = rest.map((l) => (l[0] === head ? l.slice(1) : l)).filter((l) => l.length > 0);
  }
  return out;
}

/** The order of one of the given classes on its own. */
export const orderOf = (n: Name, parent: Parent): string[] =>
  n === "Record" ? ["Record", "object"] : parent === "Record" ? [n, "Record", "object"] : [n, "object"];

/** Refund.__mro__, or null when Python refuses to create the class. */
export function mro(c: Config): string[] | null {
  const merged = merge([...c.bases.map((b) => orderOf(b, c.parent)), [...c.bases]]);
  return merged && ["Refund", ...merged];
}

/* ---------------- saving ---------------- */

export interface Call { name: Name; how: "first" | "super" | "direct"; text: string }
export interface Outcome {
  mro: string[] | null;
  calls: Call[];
  /** classes whose save() was never called */
  skipped: Name[];
  /** the class that did not pass the call on to the next one, if any was skipped because of it */
  cutBy: Name | null;
  written: boolean;
  /** what the audit entry already contained, or null without an entry */
  audit: { version: boolean; time: boolean } | null;
}

export function outcome(c: Config): Outcome {
  const order = mro(c);
  if (!order) return { mro: null, calls: [], skipped: [], cutBy: null, written: false, audit: null };
  const chain = order.filter((n): n is Name => n !== "Refund" && n !== "object");
  const calls: Call[] = [];
  const ran = (n: Name) => calls.some((k) => k.name === n);
  let audit: Outcome["audit"] = null;
  let at: number | null = 0, how: Call["how"] = "first";
  while (at !== null) {
    const name: Name = chain[at];
    if (name === "Record") { calls.push({ name, how, text: "writes the row" }); break; }
    if (name === "Audited") audit = { version: ran("Versioned"), time: ran("Timestamped") };
    calls.push({ name, how, text: { Timestamped: "sets updated_at", Audited: "writes an audit entry", Versioned: "adds 1 to version" }[name] });
    const link: Link = c.links[name];
    if (link === "none") at = null;
    else if (link === "record") { at = chain.indexOf("Record"); how = "direct"; }
    else { at = at + 1; how = "super"; }
  }
  const skipped = chain.filter((n) => !ran(n));
  const direct = calls.findIndex((k) => k.how === "direct");
  const cutBy = skipped.length === 0 ? null : direct > 0 ? calls[direct - 1].name : calls[calls.length - 1].name;
  return { mro: order, calls, skipped, cutBy, written: ran("Record"), audit };
}

/* ---------------- source ---------------- */

const BODY: Record<Mixin, string> = {
  Timestamped: 'self.data["updated_at"] = now()',
  Audited: "audit_log.append(self.data.copy())",
  Versioned: 'self.data["version"] += 1',
};
export const LINK_CODE: Record<Link, string> = { super: "super().save()", record: "Record.save(self)", none: "(nothing)" };

export const classSource = (n: Mixin, c: Config): string[] => [
  `class ${n}${c.parent === "Record" ? "(Record)" : ""}:`,
  "    def save(self):",
  `        ${BODY[n]}`,
  ...(c.links[n] === "none" ? [] : [`        ${LINK_CODE[c.links[n]]}`]),
];
export const refundSource = (c: Config) => `class Refund(${c.bases.join(", ")}): ...`;

/** The class whose save() a super() call in this mixin reaches, in a Refund and in the mixin on its own. */
export function nextAfter(n: Mixin, c: Config): { inRefund: string | null; alone: string } {
  const order = mro(c);
  return { inRefund: order ? order[order.indexOf(n) + 1] : null, alone: orderOf(n, c.parent)[1] };
}

/* ---------------- state ---------------- */

export interface Run { config: Config; outcome: Outcome }
export type Guess = "Record" | "Audited" | "object";

export interface Challenge { id: string; text: string; met: (runs: Run[]) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: "full", text: "Save a refund so that all four classes run.", met: (rs) => rs.some((r) => r.outcome.mro !== null && r.outcome.skipped.length === 0) },
  { id: "lost", text: "Lose the row without any error.", met: (rs) => rs.some((r) => r.outcome.mro !== null && !r.outcome.written) },
  { id: "quiet", text: "Get the row written while the version stays the same.", met: (rs) => rs.some((r) => r.outcome.written && r.outcome.skipped.includes("Versioned")) },
  { id: "refuse", text: "Find an order of base classes that Python refuses.", met: (rs) => rs.some((r) => r.outcome.mro === null) },
];

export interface State { config: Config; guess: Guess | null; last: Run | null; runs: Run[] }
export type Action =
  | { type: "move"; name: Name; by: -1 | 1 }
  | { type: "link"; name: Mixin; link: Link }
  | { type: "parent"; parent: Parent }
  | { type: "guess"; guess: Guess }
  | { type: "save" }
  | { type: "reset" };

export function init(): State {
  return {
    config: { bases: ["Timestamped", "Audited", "Versioned", "Record"], links: { Timestamped: "super", Audited: "super", Versioned: "super" }, parent: "Record" },
    guess: null, last: null, runs: [],
  };
}

/** The question is about the first save with the starting order. */
export const revealed = (st: State) => st.runs.length > 0;

export function step(st: State, a: Action): State {
  const set = (c: Partial<Config>): State => ({ ...st, last: null, config: { ...st.config, ...c } });
  switch (a.type) {
    case "reset": return init();
    case "move": {
      const from = st.config.bases.indexOf(a.name), to = from + a.by;
      if (to < 0 || to >= st.config.bases.length) return st;
      const bases = [...st.config.bases];
      [bases[from], bases[to]] = [bases[to], bases[from]];
      return set({ bases });
    }
    case "link": return set({ links: { ...st.config.links, [a.name]: a.link } });
    case "parent": return set({ parent: a.parent });
    case "guess": return st.guess || revealed(st) ? st : { ...st, guess: a.guess };
    case "save": {
      const r: Run = { config: st.config, outcome: outcome(st.config) };
      return { ...st, last: r, runs: [...st.runs, r] };
    }
  }
}
