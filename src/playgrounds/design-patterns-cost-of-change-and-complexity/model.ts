// Purpose: after this, the reader can answer: "This might change one day. Should I prepare for it now?"
// The insight: preparing costs the same whether the change comes or not, and saves something only if it
// comes. So it pays when chance > cost now / days saved. For stored data and published formats those odds
// are low. For code that only you call, waiting is nearly free and the odds are often above 100%.
//
// Six things may be asked of a billing service. The reader decides which to prepare for, and years are
// played with a seeded draw. A year is the same for every plan, so the plans can be compared.

export type PartId = "currency" | "ids" | "rounding" | "plugins" | "rules" | "database";
export interface Part {
  id: PartId;
  name: string;
  request: string;
  /** days to prepare today, with a year of reading past it */
  now: number;
  /** days for the request if prepared, and if not */
  prepared: number;
  late: number;
  why: string;
  chance: number;
}

export const PARTS: Part[] = [
  { id: "currency", name: "Store a currency next to every amount", request: "Bill in euros", now: 1, prepared: 1, late: 13, chance: 50,
    why: "Late, it means a migration, a value for every old row, and every report." },
  { id: "plugins", name: "A plug-in system for payment providers", request: "Add a second card provider", now: 4, prepared: 2, late: 5, chance: 50,
    why: "Late, you cut the interface with two real providers in front of you." },
  { id: "ids", name: "Public invoice ids that are not row numbers", request: "Customers must not see how many invoices we send", now: 1, prepared: 1, late: 9, chance: 30,
    why: "Late, the old ids are in other people's systems and both must work." },
  { id: "rounding", name: "One rounding function, not three copies", request: "Round tax per line", now: 0.5, prepared: 0.5, late: 3, chance: 70,
    why: "Late, someone has to find the third copy." },
  { id: "rules", name: "A rules engine for discounts", request: "A summer discount", now: 10, prepared: 1, late: 4, chance: 30,
    why: "Late, it is a few if statements." },
  { id: "database", name: "Support for a second database", request: "Run on a customer's own database", now: 9, prepared: 3, late: 18, chance: 10,
    why: "Late, it is a hard month. Most products never do it." },
];
export const IDS = PARTS.map((p) => p.id);
export const partOf = (id: PartId) => PARTS.find((p) => p.id === id)!;

export type Predict = "currency" | "plugins" | "both";
export const PREDICT_ANSWER: Predict = "currency";
export const MANY = 200;

export interface State {
  built: PartId[];
  chance: Record<PartId, number>;
  years: number;
  predict: Predict | null;
}
export const init = (): State => ({
  built: [], years: 0, predict: null,
  chance: Object.fromEntries(PARTS.map((p) => [p.id, p.chance])) as Record<PartId, number>,
});

export type Action =
  | { type: "toggle"; id: PartId }
  | { type: "plan"; plan: "none" | "all" }
  | { type: "chance"; id: PartId; value: number }
  | { type: "play"; years: number }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "toggle": return { ...s, built: s.built.includes(a.id) ? s.built.filter((x) => x !== a.id) : [...s.built, a.id] };
    case "plan": return { ...s, built: a.plan === "all" ? [...IDS] : [] };
    case "chance": return { ...s, chance: { ...s.chance, [a.id]: Math.min(100, Math.max(0, a.value)) } };
    case "play": return { ...s, years: a.years === 1 ? s.years + 1 : a.years };
    case "predict": return s.years ? s : { ...s, predict: a.value };
    case "reset": return init();
  }
}

/** A fixed number in 0..100 for each year and part, so a year never changes when the plan does. */
export function luck(year: number, part: number): number {
  let t = (year * 1009 + part * 9176 + 40503) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 100;
}
/** Which requests arrive in this year (1, 2, 3, ...). */
export const arrivals = (year: number, chance: State["chance"]): PartId[] => IDS.filter((id, i) => luck(year, i) < chance[id]);

/** Days spent on one part in one year. */
export const costOf = (p: Part, built: boolean, asked: boolean) => (built ? p.now : 0) + (asked ? (built ? p.prepared : p.late) : 0);
export const yearCost = (built: PartId[], asked: PartId[]) =>
  PARTS.reduce((sum, p) => sum + costOf(p, built.includes(p.id), asked.includes(p.id)), 0);

export const saving = (p: Part) => p.late - p.prepared;
/** Percent chance above which preparing is cheaper. Above 100 it never is. */
export const breakEven = (p: Part) => (p.now / saving(p)) * 100;
export const worthIt = (s: State, id: PartId) => s.chance[id] > breakEven(partOf(id));
export const pays = (s: State) => IDS.filter((id) => worthIt(s, id));

const average = (s: State, built: PartId[]) => {
  let sum = 0;
  for (let y = 1; y <= s.years; y++) sum += yearCost(built, arrivals(y, s.chance));
  return s.years ? sum / s.years : 0;
};
export interface Board { mine: number; none: number; all: number }
export const board = (s: State): Board => ({ mine: average(s, s.built), none: average(s, []), all: average(s, IDS) });

/** The reader's choice that costs the most, on average, compared with the opposite choice. */
export function worstChoice(s: State): { id: PartId; days: number } | null {
  const wrong = PARTS.map((p) => {
    const gain = (s.chance[p.id] / 100) * saving(p) - p.now;
    return { id: p.id, days: s.built.includes(p.id) ? -gain : gain };
  }).filter((x) => x.days > 0).sort((a, b) => b.days - a.days);
  return wrong[0] ?? null;
}
export const days = (n: number) => `${Number(n.toFixed(1))} ${Number(n.toFixed(1)) === 1 ? "day" : "days"}`;
