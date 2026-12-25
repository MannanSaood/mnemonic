// After this, the reader can answer: why do several cheap checks beat one expensive test at the
// end, and what helps against a flaw that nobody knows about at release time?
// Eight invented flaws, six measures and seven days. Which measure can see which kind of flaw is
// the real point. The days are made up.

export const BUDGET = 7;
export type Measure = "design" | "analysis" | "deps" | "fuzz" | "pentest" | "inventory";
export const MEASURES: Record<Measure, { name: string; days: number; when: string }> = {
  design: { name: "Design review", days: 2, when: "before the code" },
  analysis: { name: "Code analysis", days: 1, when: "on every change" },
  deps: { name: "Dependency scan", days: 0.5, when: "on every change" },
  fuzz: { name: "Fuzzing", days: 3, when: "every night" },
  pentest: { name: "Penetration test", days: 5, when: "before the release" },
  inventory: { name: "Inventory of what runs", days: 1, when: "after the release" },
};
export const ORDER = Object.keys(MEASURES) as Measure[];

export interface Flaw { id: string; name: string; seenBy: Measure[]; later?: boolean }
export const FLAWS: Flaw[] = [
  { id: "owner", name: "Export does not check who owns the invoice", seenBy: ["design", "pentest"] },
  { id: "reset", name: "Password reset links never expire", seenBy: ["design"] },
  { id: "sql", name: "Search text is pasted into a query", seenBy: ["analysis", "pentest"] },
  { id: "key", name: "An API key is in the source code", seenBy: ["analysis"] },
  { id: "lib", name: "A PDF library has a published flaw", seenBy: ["deps"] },
  { id: "parser", name: "A broken image crashes the upload", seenBy: ["fuzz"] },
  { id: "admin", name: "The admin page is open to the internet", seenBy: ["pentest"] },
  { id: "future", name: "A flaw in the image library, published in 3 weeks", seenBy: [], later: true },
];

export type Picks = Measure[];
export const days = (p: Picks) => p.reduce((n, m) => n + MEASURES[m].days, 0);
/** The first measure in the order of the process that finds the flaw. */
export const caughtBy = (f: Flaw, p: Picks): Measure | null => ORDER.find((m) => p.includes(m) && f.seenBy.includes(m)) ?? null;
export const caught = (p: Picks) => FLAWS.filter((f) => caughtBy(f, p)).length;
export const reaction = (p: Picks) => (p.includes("inventory") ? "1 hour" : "9 days");

export interface State { picks: Picks; released: boolean; prediction: string | null; seen: Picks[] }
export type Action = { type: "predict"; value: string } | { type: "toggle"; measure: Measure } | { type: "release" } | { type: "reset" };
export const init = (): State => ({ picks: ["pentest"], released: false, prediction: null, seen: [] });
export const fits = (p: Picks, m: Measure) => p.includes(m) || days(p) + MEASURES[m].days <= BUDGET;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.released ? s : { ...s, prediction: a.value };
    case "toggle": {
      if (!fits(s.picks, a.measure)) return s;
      const picks = ORDER.filter((m) => (m === a.measure ? !s.picks.includes(m) : s.picks.includes(m)));
      return { ...s, picks, seen: s.released ? [...s.seen, picks] : s.seen };
    }
    case "release": return { ...s, released: true, seen: [...s.seen, s.picks] };
    case "reset": return init();
  }
}

export const CHALLENGES = [
  { id: "six", text: "Catch six flaws before the release within seven days." },
  { id: "ready", text: "Catch five and also know within an hour where the image library runs." },
] as const;
export const challengeDone = (s: State, id: (typeof CHALLENGES)[number]["id"]) =>
  s.seen.some((p) => (id === "six" ? caught(p) >= 6 : caught(p) >= 5 && p.includes("inventory")));
