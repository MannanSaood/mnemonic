// After this, the reader can answer: a grounded answer is wrong, so did the search or the answer
// fail, and why does the wrong repair change nothing?
// The 12 cases were written by hand: where the search ranks the right passage, and whether a loose
// prompt lets the model ignore it. The results of every setting are computed from that.

export interface Case { q: string; /** place of the right passage in the search results; 0: no document has it */ place: number; /** the loose prompt ignores the passage */ ignored: boolean; right: string; wrong: string }
export const CASES: Case[] = [
  { q: "How many days of holiday do I have?", place: 5, ignored: false, right: "25 days", wrong: "28 days" },
  { q: "When is payday?", place: 1, ignored: false, right: "The 25th", wrong: "The last day" },
  { q: "Can I carry holiday over to next year?", place: 2, ignored: true, right: "5 days, until March", wrong: "Yes, all of it" },
  { q: "Who approves a day at home?", place: 1, ignored: false, right: "Your team lead", wrong: "HR" },
  { q: "How long is the notice period?", place: 6, ignored: false, right: "3 months", wrong: "4 weeks" },
  { q: "Is a dentist visit working time?", place: 1, ignored: false, right: "No", wrong: "Yes" },
  { q: "What is the travel allowance per day?", place: 3, ignored: false, right: "EUR 28", wrong: "EUR 40" },
  { q: "Do I get a phone?", place: 2, ignored: false, right: "From day one", wrong: "After a year" },
  { q: "How do I report sick leave?", place: 1, ignored: true, right: "In the portal, before 9", wrong: "By email" },
  { q: "Is overtime paid?", place: 2, ignored: false, right: "As free time", wrong: "Yes, 125%" },
  { q: "May I work from abroad?", place: 0, ignored: false, right: "Up to 20 days", wrong: "Yes, any time" },
  { q: "Who pays for a course?", place: 7, ignored: false, right: "The company, on request", wrong: "You do" },
];
export const FEW = 3, MANY = 8;
export interface Setup { strict: boolean; many: boolean; doc: boolean }
export type Verdict = "right" | "wrong" | "unknown";
export type Fault = "none" | "search" | "answer" | "documents";
export interface Outcome { found: boolean; verdict: Verdict; fault: Fault }
/** A missing passage leads to an invention, or to "I do not know" with the strict prompt. */
export function outcome(c: Case, s: Setup): Outcome {
  const place = c.place === 0 ? (s.doc ? 1 : 0) : c.place, limit = s.many ? MANY : FEW;
  const found = place > 0 && place <= limit;
  if (!found) return { found, verdict: s.strict ? "unknown" : "wrong", fault: place === 0 ? "documents" : "search" };
  return c.ignored && !s.strict ? { found, verdict: "wrong", fault: "answer" } : { found, verdict: "right", fault: "none" };
}
export interface Sums { right: number; wrong: number; unknown: number; found: number }
export function sums(s: Setup): Sums {
  const all = CASES.map((c) => outcome(c, s)), n = (v: Verdict) => all.filter((o) => o.verdict === v).length;
  return { right: n("right"), wrong: n("wrong"), unknown: n("unknown"), found: all.filter((o) => o.found).length };
}

export interface State extends Setup { inside: boolean; tried: boolean; prediction: string | null; changes: number }
export type Action = { type: "predict"; value: string } | { type: "set"; name: keyof Setup; on: boolean } | { type: "inside" } | { type: "reset" };
export const init = (): State => ({ strict: false, many: false, doc: false, inside: false, tried: false, prediction: null, changes: 0 });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.tried ? s : { ...s, prediction: a.value };
    case "set": return s[a.name] === a.on ? s : { ...s, [a.name]: a.on, tried: true, inside: s.inside, changes: s.changes + 1 };
    case "inside": return { ...s, inside: !s.inside };
    case "reset": return init();
  }
}
