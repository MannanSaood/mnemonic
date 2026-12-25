// After this, the reader can answer: when a number in a report is wrong, where do I look, and why
// did no job fail? (Look at the hand-overs between teams. Each job did what it was built to do.)
//
// Six orders of one day pass through five stages. On each of three mornings the report shows a wrong
// total. The reader opens stages, reads the rows that stage holds, and names the hand-over at fault.

export type Stage = 0 | 1 | 2 | 3 | 4;
export type Morning = "meaning" | "copy" | "join";
export interface Row { id: string; euros: number; note: string; odd?: boolean }

export const STAGES: { name: string; team: string; does: string; minutes: number }[] = [
  { name: "Made", team: "Checkout team", does: "The shop writes an order", minutes: 30 },
  { name: "Moved", team: "Platform team", does: "A job copies the day at 23:50", minutes: 20 },
  { name: "Stored", team: "Platform team", does: "The warehouse keeps the copy", minutes: 10 },
  { name: "Shaped", team: "Data team", does: "Orders are joined to payments", minutes: 10 },
  { name: "Used", team: "Finance", does: "The report adds up the rows", minutes: 5 },
];
/** Hand-over i lies between stage i and stage i + 1. */
export const HANDOVERS = ["Made → Moved", "Moved → Stored", "Stored → Shaped", "Shaped → Used"];
export const WRONG_GUESS = 60;
export const BANK = 210;

const PAID: Row[] = [
  { id: "A101", euros: 40, note: "paid" }, { id: "A102", euros: 25, note: "paid" }, { id: "A103", euros: 60, note: "paid" },
  { id: "A104", euros: 35, note: "paid" }, { id: "A106", euros: 50, note: "paid 23:55" },
];
const LATER: Row = { id: "A105", euros: 90, note: "pay in 30 days", odd: true };

export const MORNINGS: Record<Morning, { label: string; fault: number; cause: string; known: string }> = {
  meaning: { label: "Morning 1", fault: 0, cause: "Checkout began to let people pay in 30 days. An unpaid order is now a row in orders. The copy moved it faithfully, and the report still treats every row as money.", known: "The checkout team announced it in their own channel. Nobody there knew that finance reads the table." },
  copy: { label: "Morning 2", fault: 0, cause: "The copy runs at 23:50. Checkout moved the end of its day to midnight, so order A106 at 23:55 came too late for the copy.", known: "Checkout did not know that a copy existed. The copy job finished without an error." },
  join: { label: "Morning 3", fault: 2, cause: "Order A103 was paid in two parts, so it has two payment rows. The join in the data team's job returns the order twice.", known: "The stored tables are right. The data team had been told that an order has one payment." },
};
export const MORNING_IDS: Morning[] = ["meaning", "copy", "join"];

/** The rows a stage holds on that morning. */
export function rowsAt(m: Morning, stage: Stage): Row[] {
  if (m === "meaning") return [...PAID.slice(0, 4), LATER, PAID[4]];
  if (m === "copy") return stage === 0 ? PAID.map((r) => (r.id === "A106" ? { ...r, odd: true } : r)) : PAID.slice(0, 4);
  if (stage < 3) return PAID;
  return PAID.flatMap((r) => (r.id === "A103" ? [{ ...r, note: "payment 1 of 2" }, { ...r, note: "payment 2 of 2", odd: true }] : [r]));
}
export const total = (rows: Row[]) => rows.reduce((n, r) => n + r.euros, 0);

export interface Solved { looks: number; minutes: number; misses: number }
export interface State {
  morning: Morning; seen: Stage[]; open: Stage | null; misses: number[]; found: boolean;
  guess: string | null; solved: Partial<Record<Morning, Solved>>;
}
export type Action =
  | { type: "guess"; value: string } | { type: "morning"; value: Morning } | { type: "look"; stage: Stage }
  | { type: "blame"; handover: number } | { type: "reset" };

export const init = (): State => ({ morning: "meaning", seen: [], open: null, misses: [], found: false, guess: null, solved: {} });
export const minutes = (s: State) => s.seen.reduce<number>((n, x) => n + STAGES[x].minutes, 0) + s.misses.length * WRONG_GUESS;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return Object.keys(s.solved).length ? s : { ...s, guess: a.value };
    case "morning": return { ...s, morning: a.value, seen: [], open: null, misses: [], found: false };
    case "look": return { ...s, open: a.stage, seen: s.seen.includes(a.stage) || s.found ? s.seen : [...s.seen, a.stage] };
    case "blame": {
      if (s.found || s.misses.includes(a.handover)) return s;
      if (a.handover !== MORNINGS[s.morning].fault) return { ...s, misses: [...s.misses, a.handover] };
      return { ...s, found: true, solved: { ...s.solved, [s.morning]: { looks: s.seen.length, minutes: minutes(s), misses: s.misses.length } } };
    }
    case "reset": return init();
  }
}
export function summary(s: State): string | null {
  const done = Object.values(s.solved);
  if (!done.length) return null;
  const looks = done.reduce((n, d) => n + d.looks, 0), min = done.reduce((n, d) => n + d.minutes, 0);
  return `You explained ${done.length} of 3 wrong mornings with ${looks} ${looks === 1 ? "look" : "looks"} and ${min} minutes. Failed jobs on those mornings: 0.`;
}
