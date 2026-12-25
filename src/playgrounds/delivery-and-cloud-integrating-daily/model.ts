// Integration: six people, ten days, and work that only breaks when it is put together.
//
// After this, the reader can answer: every branch has a green build, so why does the merge week go
// wrong? (Each build tests one branch against an old main line. Nobody has tested the branches
// together. Work that clashes stays hidden until both sides are on the main line, and more work is
// built on top of it each day.)
//
// Simplified: everybody merges at the end of every k-th day, five clashes are fixed in advance, and
// repairing one takes an hour plus an hour for each person and day of work built on top.
// The second part is a red main line that people run into during the day.
// Pure state + step, tested in tests/delivery-and-cloud-integrating-daily.test.ts.

export const PEOPLE = ["Ada", "Ben", "Chi", "Dee", "Eli", "Fay"] as const;
export const DAYS = 10;
export const EVERY = [1, 2, 5, 10] as const;
export interface Clash { a: number; dayA: number; b: number; dayB: number; what: string }
/** Pairs of changes that are fine alone and broken together. */
export const CLASHES: Clash[] = [
  { a: 0, dayA: 0, b: 2, dayB: 1, what: "Ada renames a field of the invoice, Chi reads the old name in new code" },
  { a: 1, dayA: 2, b: 3, dayB: 2, what: "Ben sends amounts in cents, Dee adds them to amounts in euros" },
  { a: 4, dayA: 3, b: 5, dayB: 4, what: "Eli makes the customer id required, Fay writes a job that leaves it out" },
  { a: 2, dayA: 5, b: 1, dayB: 6, what: "Chi removes a helper, Ben calls it in a new place" },
  { a: 3, dayA: 7, b: 0, dayB: 7, what: "Dee and Ada both add migration number 41" },
];

export type Reply = "revert" | "fix" | "wait";
/** Minutes until the main line is green again. */
export const REPAIR: Record<Reply, number> = { revert: 10, fix: 90, wait: 1080 };
export const REPLY_NAME: Record<Reply, string> = { revert: "revert it", fix: "fix it on the main line", wait: "leave it until tomorrow" };
/** Minutes after the main line turned red at which each of the other five needs it. */
export const NEEDS = [5, 40, 75, 130, 200];
/** Minutes left in the working day when it turns red. The next day starts after a night of 900 minutes. */
export const LEFT = 240;

export interface State { every: number; day: number; reveal: boolean; reply: Reply | null; runs: Record<number, number> }
export type Action = { type: "every"; value: number } | { type: "day" } | { type: "all" } | { type: "reveal" } | { type: "reply"; value: Reply } | { type: "reset" };
export const init = (): State => ({ every: 10, day: 0, reveal: false, reply: null, runs: {} });

/** The day (0-based) at whose end work of this day reaches the main line. */
export const mergedOn = (day: number, every: number) => Math.min(DAYS, Math.ceil((day + 1) / every) * every) - 1;
export interface Fate extends Clash { born: number; found: number; hidden: number; hours: number }
export function fates(every: number): Fate[] {
  return CLASHES.map((c) => {
    const born = Math.max(c.dayA, c.dayB), found = Math.max(mergedOn(c.dayA, every), mergedOn(c.dayB, every));
    return { ...c, born, found, hidden: found - born, hours: 1 + 2 * (found - born) };
  });
}
export const repairHours = (every: number) => fates(every).reduce((a, f) => a + f.hours, 0);
/** What is known, and what is not, after `day` days have passed. */
export function board(s: State) {
  const all = fates(s.every);
  return {
    builds: s.day * PEOPLE.length,
    found: all.filter((f) => f.found < s.day),
    hidden: all.filter((f) => f.born < s.day && f.found >= s.day),
  };
}
/** Working minutes that the other five lose while the main line is red. */
export function lostMinutes(r: Reply): number {
  const end = Math.min(REPAIR[r], LEFT) + Math.max(0, REPAIR[r] - LEFT - 900);
  return NEEDS.reduce((a, t) => a + Math.max(0, end - t), 0);
}
export const stopped = (r: Reply) => NEEDS.filter((t) => t < REPAIR[r]).length;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "every": return { ...s, every: a.value, day: 0, reveal: false };
    case "reveal": return { ...s, reveal: !s.reveal };
    case "reply": return { ...s, reply: a.value };
    case "all": case "day": {
      const day = a.type === "all" ? DAYS : Math.min(DAYS, s.day + 1);
      return { ...s, day, runs: day === DAYS ? { ...s.runs, [s.every]: repairHours(s.every) } : s.runs };
    }
  }
}
