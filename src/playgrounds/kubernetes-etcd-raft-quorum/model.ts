// After this, the reader can answer: what still works when etcd loses its majority, when do slow
// disks matter, and how does a chatty controller stop a whole cluster?
// A write waits for the slowest member of the fastest majority. Assumptions: the leader sits on
// one of the quick disks, 4 ms per sync on a good disk and 120 ms on a slow one, 2 KB per write,
// a quota of 2,000 MB, compaction every 5 minutes, and one hour of traffic.

export type Member = "up" | "slow" | "down";
export const NEXT: Record<Member, Member> = { up: "slow", slow: "down", down: "up" };
export const SYNC = { up: 4, slow: 120 } as const;
export const QUOTA_MB = 2000;
export const HOUR = 3600;
export const COMPACT_EVERY = 300;
export const RATE = { change: 1, check: 500 } as const;
export const KB_PER_WRITE = 2;

export interface Config { members: Member[]; writes: keyof typeof RATE; compaction: boolean }
export const majority = (n: number) => Math.floor(n / 2) + 1;
export const alive = (c: Config) => c.members.filter((m) => m !== "down").length;
export const hasQuorum = (c: Config) => alive(c) >= majority(c.members.length);

/** Time until a majority has the write on disk, or null without a majority. */
export function commitMs(c: Config): number | null {
  if (!hasQuorum(c)) return null;
  const times = c.members.filter((m) => m !== "down").map((m) => SYNC[m as "up" | "slow"]).sort((a, b) => a - b);
  return times[majority(c.members.length) - 1];
}
const mbPerSecond = (c: Config) => (RATE[c.writes] * KB_PER_WRITE) / 1000;
/** Largest size of the history within one hour. */
export const historyMb = (c: Config) => (!hasQuorum(c) ? 0 : Math.min(QUOTA_MB, mbPerSecond(c) * (c.compaction ? COMPACT_EVERY : HOUR)));
/** Minutes until the quota is reached, or null if it is not reached within the hour. */
export function fullAfter(c: Config): number | null {
  if (!hasQuorum(c) || c.compaction) return null;
  const minutes = QUOTA_MB / mbPerSecond(c) / 60;
  return minutes <= HOUR / 60 ? Math.round(minutes) : null;
}
export type Health = "ok" | "slow" | "full" | "frozen";
export const health = (c: Config): Health => (!hasQuorum(c) ? "frozen" : fullAfter(c) !== null ? "full" : commitMs(c)! > 10 ? "slow" : "ok");

export interface State { config: Config; prediction: string | null; touched: boolean; seen: Config[] }
export type Action = { type: "predict"; value: string } | { type: "member"; index: number; to?: Member } | { type: "size"; n: 3 | 5 } | { type: "writes"; writes: Config["writes"] } | { type: "compaction" } | { type: "reset" };
export const init = (): State => ({ config: { members: ["up", "up", "up"], writes: "change", compaction: true }, prediction: null, touched: false, seen: [] });
export function step(s: State, a: Action): State {
  const to = (patch: Partial<Config>): State => { const config = { ...s.config, ...patch }; return { ...s, config, touched: true, seen: [...s.seen, config] }; };
  switch (a.type) {
    case "predict": return s.touched ? s : { ...s, prediction: a.value };
    case "member": return to({ members: s.config.members.map((m, i) => (i === a.index ? a.to ?? NEXT[m] : m)) });
    case "size": return to({ members: Array.from({ length: a.n }, (_, i) => s.config.members[i] ?? "up") });
    case "writes": return to({ writes: a.writes });
    case "compaction": return to({ compaction: !s.config.compaction });
    case "reset": return init();
  }
}

export const CHALLENGES = [
  { id: "two", text: "Lose two members and still accept fast writes." },
  { id: "full", text: "Freeze the cluster while all members are up and quick." },
] as const;
export const challengeDone = (s: State, id: (typeof CHALLENGES)[number]["id"]) =>
  s.seen.some((c) => (id === "two" ? c.members.length - alive(c) === 2 && health(c) === "ok" : c.members.every((m) => m === "up") && health(c) === "full"));
