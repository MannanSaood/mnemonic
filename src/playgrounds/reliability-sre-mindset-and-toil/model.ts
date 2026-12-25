// After this, the reader can answer: why keep half of the team's time free of toil, when users
// are asking for features now?
// A team of four has 640 hours a month. It looks after 40 services, 8% more each month. Every
// service brings the same small chores each month. The hours that are left go where the reader
// sends them: to new features, or to a project that removes one kind of chore.

export const HOURS = 640;
export const MONTHS = 12;
export const SERVICES = 40;
export const GROWTH = 1.08;

export const CHORES = {
  certs: { name: "Certificate renewals", project: "Renew by a daily job", perService: 3, cost: 320, leaves: 0.05 },
  access: { name: "Access tickets", project: "Self-service access", perService: 2, cost: 260, leaves: 0.1 },
  releases: { name: "Releases by hand", project: "One-button release", perService: 1.5, cost: 280, leaves: 0.1 },
  restarts: { name: "Restarts after a leak", project: "Fix the leak", perService: 1, cost: 120, leaves: 0 },
} as const;
export type Chore = keyof typeof CHORES;
export const KINDS = Object.keys(CHORES) as Chore[];
export type Work = Chore | "features";

export interface Month { n: number; services: number; toil: Record<Chore, number>; total: number; free: number; work: Work; finished: Chore[]; features: number }
export interface State { month: number; done: Record<Chore, number>; history: Month[]; features: number; work: Work; prediction: string | null; started: boolean }

const none = (): Record<Chore, number> => ({ certs: 0, access: 0, releases: 0, restarts: 0 });
export const isDone = (s: State, c: Chore) => s.done[c] >= CHORES[c].cost;
export const servicesAt = (month: number) => SERVICES * GROWTH ** month;

export function toilNow(s: State): Record<Chore, number> {
  const out = none();
  for (const c of KINDS) out[c] = servicesAt(s.month) * CHORES[c].perService * (isDone(s, c) ? CHORES[c].leaves : 1);
  return out;
}
export const total = (t: Record<Chore, number>) => KINDS.reduce((n, c) => n + t[c], 0);

function month(s: State): State {
  if (s.month >= MONTHS) return s;
  const toil = toilNow(s), sum = total(toil), free = Math.max(0, HOURS - sum);
  const done = { ...s.done }, finished: Chore[] = [];
  let left = free;
  if (s.work !== "features") {
    const used = Math.min(left, CHORES[s.work].cost - done[s.work]);
    done[s.work] += used; left -= used;
    if (used > 0 && done[s.work] >= CHORES[s.work].cost) finished.push(s.work);
  }
  const entry: Month = { n: s.month + 1, services: Math.round(servicesAt(s.month)), toil, total: sum, free, work: s.work, finished, features: left };
  return { ...s, month: s.month + 1, done, features: s.features + left, history: [...s.history, entry], work: finished.length ? "features" : s.work };
}

export type Action = { type: "predict"; value: string } | { type: "work"; work: Work } | { type: "next"; months: number } | { type: "again" } | { type: "reset" };
export const init = (): State => ({ month: 0, done: none(), history: [], features: 0, work: "features", prediction: null, started: false });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.started ? s : { ...s, prediction: a.value };
    case "work": return a.work !== "features" && isDone(s, a.work) ? s : { ...s, work: a.work };
    case "next": { let x: State = { ...s, started: true }; for (let i = 0; i < a.months; i++) { const before = x.work; x = month(x); if (x.work !== before) break; } return x; }
    case "again": return { ...init(), prediction: s.prediction, started: true };
    case "reset": return init();
  }
}

/** The same year with every free hour spent on features. */
export const NEVER = step(init(), { type: "next", months: MONTHS });
export const share = (hours: number) => Math.round((hours / HOURS) * 100);
