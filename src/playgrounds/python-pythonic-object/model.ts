// Pythonic object playground: a text campaign, and a set of numbers that opted out.
//
// Purpose. After this, the reader can answer: "Which methods must I write so that my object is
// found in a set, and what has to agree between them?"
// A set searches by __hash__ and confirms with __eq__. Equal numbers with different hashes are
// not found, and nothing reports it. A test with two identical texts would even pass.
//
// Outcomes and error texts were compared with a run in CPython 3.13.
// Plain state + a pure step function, so it can be tested without a browser.

export interface Methods {
  repr: boolean;
  /** inherited: equal only to itself */
  eq: "inherited" | "digits";
  /** none: not written, so inherited, or None when __eq__ is written */
  hash: "none" | "text" | "digits";
}

export interface Customer { name: string; phone: string; optOut: string | null }
export const CUSTOMERS: Customer[] = [
  { name: "Ana", phone: "+49 30 901820", optOut: "+4930901820" },
  { name: "Ben", phone: "+49 30 555123", optOut: null },
  { name: "Cleo", phone: "+49 30 777444", optOut: "+49 30 777444" },
];
export const digits = (text: string) => text.replace(/[^0-9]/g, "");

export type HashKind = "identity" | "unhashable" | "text" | "digits";
export const hashKind = (m: Methods): HashKind => (m.hash !== "none" ? m.hash : m.eq === "digits" ? "unhashable" : "identity");

/** a == b, for two separate objects */
export const equal = (m: Methods, a: string, b: string) => m.eq === "digits" && digits(a) === digits(b);
export function sameHash(m: Methods, a: string, b: string): boolean {
  switch (hashKind(m)) {
    case "text": return a === b;
    case "digits": return digits(a) === digits(b);
    default: return false; // two objects, two identities
  }
}

export interface Row { name: string; optedOut: boolean; equal: boolean; sameHash: boolean; found: boolean; sent: boolean; log: string }
export interface Run { methods: Methods; error: string | null; rows: Row[]; ignored: number }

export const logLine = (m: Methods, i: number, phone: string) =>
  m.repr ? `sent to PhoneNumber('${phone}')` : `sent to <campaign.PhoneNumber object at 0x7f3a5c0${(0x1d0 + i * 0x90).toString(16)}>`;

export function run(m: Methods): Run {
  if (hashKind(m) === "unhashable") return { methods: m, error: "TypeError: unhashable type: 'PhoneNumber'", rows: [], ignored: 0 };
  const rows = CUSTOMERS.map((c, i) => {
    const eq = c.optOut !== null && equal(m, c.phone, c.optOut);
    const h = c.optOut !== null && sameHash(m, c.phone, c.optOut);
    const found = eq && h;
    return { name: c.name, optedOut: c.optOut !== null, equal: eq, sameHash: h, found, sent: !found, log: logLine(m, i, c.phone) };
  });
  return { methods: m, error: null, rows, ignored: rows.filter((r) => r.optedOut && r.sent).length };
}

export function why(m: Methods, r: Row): string {
  if (!r.optedOut) return "Has not opted out.";
  if (r.found) return "Same hash, and == says True. Skipped.";
  if (r.equal) return "== would say True. The hashes differ, so the set never asks.";
  if (r.sameHash) return "Same hash, but == says False. They are two objects.";
  return m.hash === "text" ? "The hashes differ, and == would say False too." : "Two objects, each equal only to itself.";
}

export type Guess = "skipped" | "texted" | "error";
export interface State {
  methods: Methods;
  last: Run | null;
  guess: Guess | null;
  revealed: boolean;
  /** opt-outs ignored in the first run of each kind, for the summary */
  split: number | null;
  agreed: number | null;
  refused: boolean;
}
export type Action = { type: "set"; methods: Partial<Methods> } | { type: "run" } | { type: "guess"; guess: Guess } | { type: "reset" };

export function init(): State {
  return { methods: { repr: false, eq: "inherited", hash: "none" }, last: null, guess: null, revealed: false, split: null, agreed: null, refused: false };
}

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "guess": return st.guess || st.revealed ? st : { ...st, guess: a.guess };
    case "set": return { ...st, methods: { ...st.methods, ...a.methods }, last: null };
    case "run": {
      const last = run(st.methods);
      const { eq, hash } = st.methods;
      const next = { ...st, last };
      if (last.error) next.refused = true;
      if (eq === "digits" && hash === "text") { next.split = last.ignored; next.revealed = true; }
      if (eq === "digits" && hash === "digits") next.agreed = last.ignored;
      return next;
    }
  }
}

export function source(m: Methods): string[] {
  return [
    "class PhoneNumber:",
    "    def __init__(self, text):",
    "        self.text = text",
    '        self._digits = re.sub(r"[^0-9]", "", text)',
    ...(m.repr ? ["", "    def __repr__(self):", '        return f"PhoneNumber({self.text!r})"'] : []),
    ...(m.eq === "digits" ? ["", "    def __eq__(self, other):", "        return self._digits == other._digits"] : []),
    ...(m.hash !== "none" ? ["", "    def __hash__(self):", `        return hash(self.${m.hash === "text" ? "text" : "_digits"})`] : []),
  ];
}

export interface Challenge { id: string; text: string; met: (st: State) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: "refused", text: "Get Python to refuse the set.", met: (st) => st.refused },
  { id: "half", text: "Skip Cleo and still text Ana.", met: (st) => st.split === 1 },
  { id: "right", text: "Text only Ben, and see his number in the log.", met: (st) => !!st.last && !st.last.error && st.last.ignored === 0 && st.last.methods.repr },
];
