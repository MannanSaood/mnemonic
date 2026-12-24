// Access playground: a billing portal, four people, and one question asked for every invoice.
//
// After this, the reader can answer: a user is logged in and has the right role. What else must
// the server check before it shows them this record? (Whether they may read this one. "Logged
// in" and roles say who someone is and what kind of thing they do, never which record. Attributes
// and relationships can say which, and each goes wrong in its own way: attributes when a copy is
// out of date or a rule has no word for the case, relationships when nobody adds or removes a row.)
//
// The reader picks the rule in the handler, requests invoices as each person by clicking a cell,
// then lets ordinary business events happen and sees which answers become wrong.
// The policies are evaluated for real over simulated data. Plain state + a pure step function.

export type Rule = "login" | "role" | "attribute" | "relationship";
export const RULES: Rule[] = ["login", "role", "attribute", "relationship"];
export const RULE_NAME: Record<Rule, string> = { login: "Logged in", role: "Role", attribute: "Attributes", relationship: "Relationships" };
export const RULE_CODE: Record<Rule, string> = {
  login: "user is logged in",
  role: 'role of user may "read invoices"',
  attribute: "user.company == invoice.company, or support and session.region == invoice.region",
  relationship: "a row links user to the invoice's company, or their region to the invoice",
};

export type PersonId = "ana" | "ben" | "cara" | "dan" | "eli";
export interface Person { id: PersonId; role: "customer" | "support" | "accountant" | "warehouse"; company: string; about: string }
export const PEOPLE: Person[] = [
  { id: "ana", role: "customer", company: "acme", about: "customer at Acme" },
  { id: "ben", role: "customer", company: "birch", about: "customer at Birch" },
  { id: "cara", role: "support", company: "us", about: "your support, one region" },
  { id: "dan", role: "accountant", company: "ledgerly", about: "outside accountant for Acme" },
  { id: "eli", role: "warehouse", company: "us", about: "your warehouse staff" },
];
/** Which roles may read invoices at all. */
export const ROLE_READS: Record<Person["role"], boolean> = { customer: true, support: true, accountant: true, warehouse: false };

export interface Invoice { id: number; company: string; region: "eu" | "us" }
const START: Invoice[] = [
  { id: 1042, company: "acme", region: "eu" },
  { id: 1043, company: "birch", region: "eu" },
  { id: 1044, company: "cedar", region: "us" },
];

export type Event = "contract" | "move" | "import";
export const EVENTS: { id: Event; title: string; note: string }[] = [
  { id: "contract", title: "Dan's contract ends", note: "Acme stops working with him. Nobody opens a ticket." },
  { id: "move", title: "Cara moves to the US team", note: "HR updates the staff directory. She stays logged in." },
  { id: "import", title: "A nightly job imports invoice 1045", note: "It belongs to Acme. The job writes only the invoices table." },
];

export type Row = string; // "ana member acme", "acme owns 1042", ...

export interface State {
  rule: Rule;
  invoices: Invoice[];
  happened: Event[];
  /** The staff directory, always right. */
  directory: { caraRegion: "eu" | "us" };
  /** What cara's session copied at login. */
  session: { caraRegion: "eu" | "us" };
  /** Relationship rows. */
  rows: Row[];
  requests: Request[];
}

export interface Request {
  n: number;
  who: PersonId;
  invoice: number;
  rule: Rule;
  allowed: boolean;
  should: boolean;
  why: string;
}

export type Action =
  | { type: "rule"; value: Rule }
  | { type: "request"; who: PersonId; invoice: number }
  | { type: "event"; event: Event }
  | { type: "fix"; event: Event }
  | { type: "reset" };

export const init = (): State => ({
  rule: "login",
  invoices: START,
  happened: [],
  directory: { caraRegion: "eu" },
  session: { caraRegion: "eu" },
  rows: ["ana member acme", "ben member birch", "dan accountant acme", "cara supports eu", "acme owns 1042", "birch owns 1043", "cedar owns 1044"],
  requests: [],
});

const personOf = (id: PersonId) => PEOPLE.find((p) => p.id === id)!;

/** What the business wants, given what has happened. This is the answer key. */
export function should(s: State, who: PersonId, inv: Invoice): boolean {
  switch (who) {
    case "ana": return inv.company === "acme";
    case "ben": return inv.company === "birch";
    case "cara": return inv.region === s.directory.caraRegion;
    case "dan": return inv.company === "acme" && !s.happened.includes("contract");
    case "eli": return false;
  }
}

/** What the handler's rule answers. */
export function decide(s: State, who: PersonId, inv: Invoice, rule: Rule = s.rule): { allowed: boolean; why: string } {
  const p = personOf(who);
  switch (rule) {
    case "login": return { allowed: true, why: `${who} is logged in, and nothing else is asked` };
    case "role": return ROLE_READS[p.role]
      ? { allowed: true, why: `the role ${p.role} may read invoices, and the rule never looks at which one` }
      : { allowed: false, why: `the role ${p.role} may not read invoices` };
    case "attribute": {
      if (p.role === "support") {
        const r = s.session.caraRegion;
        const stale = r !== s.directory.caraRegion ? ` (her session still says ${r}; the directory says ${s.directory.caraRegion})` : "";
        return { allowed: r === inv.region, why: `region ${r} ${r === inv.region ? "matches" : "does not match"} the invoice's ${inv.region}${stale}` };
      }
      return p.company === inv.company
        ? { allowed: true, why: `both carry the company ${inv.company}` }
        : { allowed: false, why: `${who}'s company is ${p.company}, the invoice's is ${inv.company}` };
    }
    case "relationship": {
      const has = (r: Row) => s.rows.includes(r);
      if (p.role === "support") {
        const region = has(`${who} supports ${inv.region}`);
        return { allowed: region, why: region ? `the row "${who} supports ${inv.region}" exists` : `no row links ${who} to the ${inv.region} region` };
      }
      if (!has(`${inv.company} owns ${inv.id}`)) return { allowed: false, why: `no row says who owns invoice ${inv.id}` };
      const link = [`${who} member ${inv.company}`, `${who} accountant ${inv.company}`].find(has);
      return link ? { allowed: true, why: `the rows "${link}" and "${inv.company} owns ${inv.id}" exist` } : { allowed: false, why: `no row links ${who} to ${inv.company}` };
    }
  }
}

export interface Cell { who: PersonId; invoice: number; allowed: boolean; should: boolean; verdict: "right" | "leak" | "lockout" }
export function matrix(s: State, rule: Rule = s.rule): Cell[] {
  return PEOPLE.flatMap((p) => s.invoices.map((inv): Cell => {
    const a = decide(s, p.id, inv, rule).allowed, b = should(s, p.id, inv);
    return { who: p.id, invoice: inv.id, allowed: a, should: b, verdict: a === b ? "right" : a ? "leak" : "lockout" };
  }));
}
export const count = (cells: Cell[], v: Cell["verdict"]) => cells.filter((c) => c.verdict === v).length;

/** The repair each event needs, by hand, and whether it is still outstanding. */
export const FIX: Record<Event, { title: string; pending: (s: State) => boolean; rule: Rule }> = {
  contract: { title: "Delete Dan's row", pending: (s) => s.happened.includes("contract") && s.rows.includes("dan accountant acme"), rule: "relationship" },
  move: { title: "Read Cara's region from the directory", pending: (s) => s.session.caraRegion !== s.directory.caraRegion, rule: "attribute" },
  import: { title: "Add the missing owner row", pending: (s) => s.happened.includes("import") && !s.rows.includes("acme owns 1045"), rule: "relationship" },
};

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "rule": return { ...s, rule: a.value };
    case "request": {
      const inv = s.invoices.find((i) => i.id === a.invoice);
      if (!inv) return s;
      const d = decide(s, a.who, inv);
      return { ...s, requests: [...s.requests, { n: s.requests.length + 1, who: a.who, invoice: a.invoice, rule: s.rule, allowed: d.allowed, should: should(s, a.who, inv), why: d.why }] };
    }
    case "event": {
      if (s.happened.includes(a.event)) return s;
      const t = { ...s, happened: [...s.happened, a.event] };
      if (a.event === "import") return { ...t, invoices: [...s.invoices, { id: 1045, company: "acme", region: "eu" }] };
      // Moving teams is an action in the staff app, which also rewrites the support row.
      if (a.event === "move") return { ...t, directory: { caraRegion: "us" }, rows: s.rows.map((r) => (r === "cara supports eu" ? "cara supports us" : r)) };
      return t;
    }
    case "fix": {
      if (!FIX[a.event].pending(s)) return s;
      if (a.event === "contract") return { ...s, rows: s.rows.filter((r) => r !== "dan accountant acme") };
      if (a.event === "move") return { ...s, session: { ...s.directory } };
      return { ...s, rows: [...s.rows, "acme owns 1045"] };
    }
    case "reset": return init();
  }
}

export function goals(s: State) {
  const has = (f: (r: Request) => boolean) => s.requests.some(f);
  return {
    role: has((r) => r.rule === "role" && r.who === "ben" && r.allowed && !r.should),
    lockout: has((r) => r.rule === "attribute" && r.who === "dan" && !r.allowed && r.should),
    stale: has((r) => r.rule === "attribute" && r.who === "cara" && r.allowed && !r.should),
    row: has((r) => r.rule === "relationship" && r.who === "dan" && r.allowed && !r.should),
    clean: s.rule === "relationship" && s.happened.length === EVENTS.length && matrix(s).every((c) => c.verdict === "right"),
  };
}
