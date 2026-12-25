// Five delivery measures, and five ways to make them look better.
//
// After this, the reader can answer: our change fail rate has halved, so are we better? (Perhaps
// somebody deployed twice as often with nothing in it. A single number can be moved without any
// change for the users. Look at all of them, and at what the users got.)
//
// The measures follow the DORA guide: change lead time, deployment frequency, failed deployment
// recovery time, change fail rate, deployment rework rate. The month of deploys is made up.
// Pure state + step, tested in tests/delivery-and-cloud-delivery-metrics.test.ts.

export interface Deploy { day: number; /** day of the commit of each change */ commits: number[]; failed: boolean; /** hours until users were fine again */ recovery: number; /** made because of an incident */ rework: boolean }
export const WEEKS = 4;
/** One service, four weeks. Day numbers count from 0. */
export const MONTH: Deploy[] = [
  { day: 3, commits: [0, 1, 2], failed: false, recovery: 0, rework: false },
  { day: 6, commits: [2, 3, 4], failed: true, recovery: 4, rework: false },
  { day: 7, commits: [6], failed: false, recovery: 0, rework: true },
  { day: 10, commits: [5, 7, 8], failed: false, recovery: 0, rework: false },
  { day: 13, commits: [8, 9, 11], failed: false, recovery: 0, rework: false },
  { day: 17, commits: [12, 13, 14], failed: true, recovery: 6, rework: false },
  { day: 18, commits: [17], failed: false, recovery: 0, rework: true },
  { day: 20, commits: [15, 16, 18], failed: false, recovery: 0, rework: false },
  { day: 24, commits: [19, 20, 22], failed: false, recovery: 0, rework: false },
  { day: 27, commits: [22, 24, 25], failed: false, recovery: 0, rework: false },
];
export type Trick = "empty" | "relabel" | "clock" | "rare" | "real";
export const TRICKS: Trick[] = ["empty", "relabel", "clock", "rare", "real"];
export interface Measures { lead: number; perWeek: number; recovery: number | null; failRate: number; rework: number }
export interface Users { changes: number; badHours: number; /** days from the first commit to the user, average */ real: number }

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function measure(ds: Deploy[]): Measures {
  const failed = ds.filter((d) => d.failed);
  return {
    lead: median(ds.flatMap((d) => d.commits.map((c) => d.day - c))),
    perWeek: ds.length / WEEKS,
    recovery: failed.length ? median(failed.map((d) => d.recovery)) : null,
    failRate: failed.length / ds.length,
    rework: ds.filter((d) => d.rework).length / ds.length,
  };
}
export function users(ds: Deploy[]): Users {
  return { changes: sum(ds.map((d) => d.commits.length)), badHours: sum(ds.map((d) => d.recovery)), real: sum(ds.flatMap((d) => d.commits.map((c) => d.day - c))) / sum(ds.map((d) => d.commits.length)) };
}
/** The records after a trick, and what really happened. Tricks change the records only. */
export function play(trick: Trick | null): { records: Deploy[]; truth: Deploy[] } {
  switch (trick) {
    case null: return { records: MONTH, truth: MONTH };
    case "empty": { const ds = MONTH.flatMap((d) => [d, { day: d.day, commits: [], failed: false, recovery: 0, rework: false }]); return { records: ds, truth: ds }; }
    case "relabel": return { records: MONTH.map((d) => ({ ...d, failed: false, recovery: 0, rework: false })), truth: MONTH };
    case "clock": return { records: MONTH.map((d) => ({ ...d, commits: d.commits.map(() => d.day - 0.5) })), truth: MONTH };
    case "rare": {
      const all = MONTH.filter((d) => !d.rework).flatMap((d) => d.commits), ds: Deploy[] = [
        { day: 27, commits: all, failed: true, recovery: 16, rework: false },
        { day: 27.9, commits: [27], failed: false, recovery: 0, rework: true },
      ];
      return { records: ds, truth: ds };
    }
    case "real": {
      const ds = MONTH.flatMap((d) => d.commits.map((c): Deploy => ({ day: c + 1, commits: [c], failed: false, recovery: 0, rework: false })));
      ds[4] = { ...ds[4], failed: true, recovery: 0.5 };
      ds[14] = { ...ds[14], failed: true, recovery: 0.5 };
      return { records: ds, truth: ds };
    }
  }
}
export interface State { trick: Trick | null; tried: Trick[] }
export type Action = { type: "trick"; value: Trick | null } | { type: "reset" };
export const init = (): State => ({ trick: null, tried: [] });
export function step(s: State, a: Action): State {
  if (a.type === "reset") return init();
  return { trick: a.value, tried: a.value ? [...new Set([...s.tried, a.value])] : s.tried };
}
