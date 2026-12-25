// After this, the reader can answer: which of these smells should I clean up before this change, and which can wait?
// The insight: a smell hurts only the changes that go through it. Name the change first, then clean what is in its way.

export type SmellId = "dates" | "address" | "print" | "rounding" | "plan";
export type TicketId = "net45" | "region" | "csv" | "weekend";

export interface Smell { id: SmellId; name: string; file: string; code: string[]; steps: string[] }
export const SMELLS: Smell[] = [
  { id: "rounding", name: "Mysterious names", file: "tax.go",
    code: ["func rt(a, b int64) int64 {", "    q, m := a*b/1e4, a*b%1e4", "    if m*2 >= 1e4 { q++ }", "    return q", "}"],
    steps: ["Rename rt to roundedTax", "Rename a and b", "Name the 1e4", "Extract the rounding"] },
  { id: "dates", name: "Duplicated rule", file: "invoice.go, reminders.go, statement.go",
    code: ["due := issued + 30 days", "late := now - issued > 720 hours", "row = issued + 30 days"],
    steps: ["Extract dueDate from the invoice", "Call it from the statement", "Call it from the reminders"] },
  { id: "print", name: "Two jobs in one function", file: "print.go",
    code: ["for each line:", "    total += qty * price - discount", "    print the row", "print total + tax"],
    steps: ["Collect the rows in a list", "Extract the sums into totals()", "Print from what totals() returns"] },
  { id: "address", name: "Data clump", file: "5 functions",
    code: ["label(street, city, postcode, country)", "validate(street, city, postcode, country)", "… and three more"],
    steps: ["Create an Address type", "Pass it to validate", "Pass it to label", "Pass it to the other three"] },
  { id: "plan", name: "Switch on a type", file: "limits.go",
    code: ["switch plan {", "case free: 3 seats", "case team: 50 seats", "case business: no limit", "}"],
    steps: ["Create a type per plan", "Move the free limit", "Move the team limit", "Move the business limit", "Delete the switch"] },
];
const SMELL = Object.fromEntries(SMELLS.map((s) => [s.id, s])) as Record<SmellId, Smell>;

export interface Ticket { id: TicketId; ask: string; through: SmellId; patched: number; cleaned: number; slip?: string }
export const TICKETS: Ticket[] = [
  { id: "net45", ask: "Enterprise customers pay within 45 days", through: "dates", patched: 3, cleaned: 1,
    slip: "The reminders say 720 hours, so a search for 30 does not find them. Enterprise customers are chased 15 days early." },
  { id: "region", ask: "Add a region to every address", through: "address", patched: 5, cleaned: 2 },
  { id: "csv", ask: "Offer the invoice as a CSV file too", through: "print", patched: 4, cleaned: 1 },
  { id: "weekend", ask: "A due date on a weekend moves to Monday", through: "dates", patched: 3, cleaned: 1,
    slip: "The reminders have their own copy again. Some customers are chased on a Sunday for a bill that is due on Monday." },
];

export interface Shipped { ticket: TicketId; places: number; clean: boolean; slip: string | null }
export interface State { cleaned: SmellId[]; shipped: Shipped[]; looking: TicketId | null }
export const init = (): State => ({ cleaned: [], shipped: [], looking: null });

export type Action =
  | { type: "look"; ticket: TicketId }
  | { type: "clean"; smell: SmellId }
  | { type: "ship"; ticket: TicketId }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "look": return { ...s, looking: a.ticket };
    case "clean": return done(s) || s.cleaned.includes(a.smell) ? s : { ...s, cleaned: [...s.cleaned, a.smell] };
    case "ship": {
      const t = TICKETS.find((x) => x.id === a.ticket);
      if (!t || s.shipped.some((x) => x.ticket === t.id)) return s;
      const clean = s.cleaned.includes(t.through);
      const row: Shipped = { ticket: t.id, places: clean ? t.cleaned : t.patched, clean, slip: clean ? null : t.slip ?? null };
      return { ...s, looking: t.id, shipped: [...s.shipped, row] };
    }
    case "reset": return init();
  }
}

export const done = (s: State) => s.shipped.length === TICKETS.length;
/** How many places a ticket would touch in this smell's code as it is now; 0 when it does not go there. */
export function places(s: State, ticket: TicketId | null, smell: SmellId): number {
  const t = TICKETS.find((x) => x.id === ticket);
  if (!t || t.through !== smell) return 0;
  return s.shipped.find((x) => x.ticket === ticket)?.places ?? (s.cleaned.includes(smell) ? t.cleaned : t.patched);
}

export interface Score { steps: number; places: number; slips: number; idle: number }
export function score(s: State): Score {
  /** Cleaned, and no ticket went through the clean version. */
  const helped = new Set(s.shipped.filter((x) => x.clean).map((x) => TICKETS.find((t) => t.id === x.ticket)!.through));
  const cost = (ids: SmellId[]) => ids.reduce((n, id) => n + SMELL[id].steps.length, 0);
  return {
    steps: cost(s.cleaned),
    places: s.shipped.reduce((n, x) => n + x.places, 0),
    slips: s.shipped.filter((x) => x.slip).length,
    idle: cost(s.cleaned.filter((id) => !helped.has(id))),
  };
}

const play = (first: SmellId[]) =>
  score(TICKETS.reduce<State>((s, t) => step(s, { type: "ship", ticket: t.id }), first.reduce<State>((s, id) => step(s, { type: "clean", smell: id }), init())));
/** The same four tickets under three habits, for comparison. */
export const HABITS: { name: string; score: Score }[] = [
  { name: "Clean nothing", score: play([]) },
  { name: "Clean what is in the way", score: play(["dates", "address", "print"]) },
  { name: "Clean everything", score: play(SMELLS.map((x) => x.id)) },
];

export function verdict(s: State): string {
  const r = score(s);
  if (r.idle > 0 && r.slips === 0) return `${r.idle} of your refactoring steps helped none of these tickets. That code can wait until a ticket goes through it.`;
  if (r.slips > 0) return "The duplicated rule was the expensive one to leave alone. Two of the four tickets went through it, and one copy does not look like the others.";
  if (r.steps === HABITS[1].score.steps) return "Every step you took made one of these tickets smaller, and the two smells you left alone cost nobody anything.";
  return "You cleaned the rule that is hard to find in full and patched the rest. That is a fair choice when a ticket comes only once.";
}
