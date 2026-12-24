// Billing data in two designs: everything in one table, or each fact in one place.
//
// After this, the reader can answer: why can one harmless update leave the database with two
// answers to one question, and what does it cost to rule that out? (In one table, a customer's
// email and a plan's price are repeated in every subscription. An update that reaches some of the
// copies leaves a contradiction. With each fact in one row there is nothing to disagree. The price
// is a join when you read, or copies that the database itself keeps right.)
//
// Every request goes to both designs. "Contradiction": one question, two answers in the table.
// "Lost": a fact that nothing in the table says any more, because its last row was deleted.
// Rows written and read are counted by hand for this data. Indexes are left out.

export interface Row { id: number; customer: string; email: string; plan: string; price: number }
export interface Sub { id: number; customer: string; plan: string }
export type Careful = "row" | "all";
export type Copies = "none" | "kept";
export type Guess = "new" | "old" | "both";

export interface State {
  flat: Row[];
  customers: Record<string, string>;
  plans: Record<string, number>;
  subs: Sub[];
  /** How the code for the one table updates: the row it has at hand, or every copy. */
  careful: Careful;
  /** The split design can keep copies of email and price in subscriptions, updated by the database. */
  copies: Copies;
  flatWritten: number;
  splitWritten: number;
  requests: number;
  emails: number;
  nextId: number;
  said: string;
  guess: Guess | null;
  revealed: boolean;
}

const START: [string, string][] = [["Acme", "Team"], ["Acme", "Business"], ["Acme", "Team"], ["Birch", "Team"], ["Birch", "Starter"], ["Cedar", "Team"]];
const EMAIL: Record<string, string> = { Acme: "ap@acme", Birch: "ap@birch", Cedar: "ap@cedar" };
export const PRICE: Record<string, number> = { Starter: 19, Team: 49, Business: 99 };
const BOXES = ["billing", "finance", "invoices", "pay"];
export const NEWCOMER = "Dune";

export const init = (): State => ({
  flat: START.map(([customer, plan], i) => ({ id: i + 1, customer, email: EMAIL[customer], plan, price: PRICE[plan] })),
  customers: { ...EMAIL }, plans: { ...PRICE },
  subs: START.map(([customer, plan], i) => ({ id: i + 1, customer, plan })),
  careful: "row", copies: "none", flatWritten: 0, splitWritten: 0, requests: 0, emails: 0, nextId: 7,
  said: "Press an email or a price in the table to change it, as someone would on the page of that subscription.", guess: null, revealed: false,
});

export interface Fact { key: string; question: string; flat: string[]; split: string }
/** Every fact both designs should know, with the answers each one gives. */
export function facts(s: State): Fact[] {
  const distinct = (xs: string[]) => [...new Set(xs)];
  return [
    ...Object.entries(s.customers).map(([c, email]) => ({ key: `c-${c}`, question: `${c}'s email`, flat: distinct(s.flat.filter((r) => r.customer === c).map((r) => r.email)), split: email })),
    ...Object.entries(s.plans).map(([p, price]) => ({ key: `p-${p}`, question: `Price of ${p}`, flat: distinct(s.flat.filter((r) => r.plan === p).map((r) => `$${r.price}`)), split: `$${price}` })),
  ];
}
export const contradictions = (s: State) => facts(s).filter((f) => f.flat.length > 1).length;
export const lost = (s: State) => facts(s).filter((f) => f.flat.length === 0).length;
/** Rows read to list all subscriptions with email and price. */
export const listReads = (s: State) => ({
  flat: s.flat.length,
  split: s.subs.length + (s.copies === "kept" ? 0 : new Set(s.subs.map((x) => x.customer)).size + new Set(s.subs.map((x) => x.plan)).size),
});

export type Request = { type: "email"; id: number } | { type: "price"; id: number } | { type: "cancel"; id: number } | { type: "signup" };
export type Action = Request | { type: "week" } | { type: "guess"; guess: Guess } | { type: "careful"; careful: Careful } | { type: "copies"; copies: Copies } | { type: "reset" };

/** Five ordinary requests. */
export const WEEK: Request[] = [{ type: "email", id: 1 }, { type: "price", id: 4 }, { type: "signup" }, { type: "cancel", id: 5 }, { type: "email", id: 2 }];

const rows = (n: number) => `${n} row${n === 1 ? "" : "s"}`;
function change(s: State, id: number, what: "email" | "price"): State {
  const row = s.flat.find((r) => r.id === id);
  if (!row) return s;
  const same = (r: { customer: string; plan: string }) => (what === "email" ? r.customer === row.customer : r.plan === row.plan);
  const hit = (r: Row) => (s.careful === "all" ? same(r) : r.id === id);
  const email = `${BOXES[s.emails % BOXES.length]}@${row.customer.toLowerCase()}`, price = s.plans[row.plan] + 10;
  const flat = s.flat.map((r) => (hit(r) ? { ...r, ...(what === "email" ? { email } : { price }) } : r));
  const copies = s.flat.filter(same).length, wrote = s.flat.filter(hit).length;
  const splitWrote = 1 + (s.copies === "kept" ? copies : 0);
  const next: State = {
    ...s, flat, requests: s.requests + 1, emails: s.emails + (what === "email" ? 1 : 0),
    customers: what === "email" ? { ...s.customers, [row.customer]: email } : s.customers,
    plans: what === "price" ? { ...s.plans, [row.plan]: price } : s.plans,
    flatWritten: s.flatWritten + wrote, splitWritten: s.splitWritten + splitWrote,
    said: `${what === "email" ? `${row.customer}'s email is now ${email}` : `${row.plan} now costs $${price}`}. One table: ${wrote} of ${rows(copies)} changed. Split: ${rows(splitWrote)} changed.`,
  };
  return { ...next, revealed: next.revealed || facts(next).some((f) => f.key.startsWith("c-") && f.flat.length > 1) };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "email": case "price": return change(s, a.id, a.type);
    case "cancel": {
      if (!s.flat.some((r) => r.id === a.id)) return s;
      const next = { ...s, flat: s.flat.filter((r) => r.id !== a.id), subs: s.subs.filter((r) => r.id !== a.id), requests: s.requests + 1, flatWritten: s.flatWritten + 1, splitWritten: s.splitWritten + 1 };
      const gone = facts(next).filter((f) => !f.flat.length && facts(s).find((g) => g.key === f.key)!.flat.length).map((f) => f.question);
      return { ...next, said: `Subscription ${a.id} is cancelled.${gone.length ? ` It was the last row in the one table that knew: ${gone.join(", ")}.` : ""}` };
    }
    case "signup": {
      if (s.customers[NEWCOMER]) return s;
      const email = `ap@${NEWCOMER.toLowerCase()}`, id = s.nextId;
      return {
        ...s, requests: s.requests + 1, nextId: id + 1, flatWritten: s.flatWritten + 1, splitWritten: s.splitWritten + 2,
        // the sign-up page was opened before any price change, and sends the price it showed
        flat: [...s.flat, { id, customer: NEWCOMER, email, plan: "Team", price: PRICE.Team }],
        customers: { ...s.customers, [NEWCOMER]: email }, subs: [...s.subs, { id, customer: NEWCOMER, plan: "Team" }],
        said: `${NEWCOMER} signs up for Team from a page opened earlier, which showed $${PRICE.Team}. The one table stores that price. The split design stores only which plan it is.`,
      };
    }
    case "week": {
      const done = WEEK.reduce<State>(step, s);
      return { ...done, said: `Five requests: two email changes for Acme, a new Team price, a sign-up, and the end of subscription 5.` };
    }
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "careful": return { ...s, careful: a.careful };
    case "copies": return { ...s, copies: a.copies };
    case "reset": return init();
  }
}

const times = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export function summary(s: State): string | null {
  if (!s.requests) return null;
  const c = contradictions(s), l = lost(s), r = listReads(s);
  const bad = c || l ? `${times(c, "contradiction", "contradictions")} and ${times(l, "lost fact", "lost facts")}` : "no contradiction so far";
  return `After your ${times(s.requests, "request", "requests")}, the one table has ${bad}. The split design has none. It wrote ${rows(s.splitWritten)} where the one table wrote ${s.flatWritten}, and reads ${r.split} rows instead of ${r.flat} to list all subscriptions.`;
}
