// News feed playground: the same posts and page opens run through three feed designs at once.
//
// After this, the reader can answer: "Who breaks fan-out on write, who breaks fan-out on read, and
// what does mixing them by follower count fix?"
// Core insight: the work is paid when somebody posts or when somebody opens the feed. An account
// with very many followers makes one post cost millions of writes and holds up everyone behind it.
// A reader who follows many accounts makes one open cost thousands of lookups. Push the posts of
// ordinary accounts and look up the few large ones, and neither happens.
//
// Assumed, not measured: workers write 50,000 feed entries a second in the order posts arrive, and
// one lookup takes 0.1 ms. A post takes the clock forward by one second. Pure and deterministic.

export const WRITES_PER_S = 50_000;
export const MS_PER_LOOKUP = 0.1;
export const SLOW_WAIT_S = 5;
export const SLOW_OPEN_MS = 100;

export type Account = "ravi" | "studio" | "official";
export const ACCOUNTS: Record<Account, { name: string; followers: number }> = {
  ravi: { name: "Ravi", followers: 200 },
  studio: { name: "Studio", followers: 5_000 },
  official: { name: "Official", followers: 2_000_000 },
};
export type Reader = "dana" | "omar";
/** How many accounts of each size a reader follows. */
export const READERS: Record<Reader, { name: string; follows: { followers: number; count: number }[] }> = {
  dana: { name: "Dana", follows: [{ followers: 200, count: 40 }, { followers: 5_000, count: 9 }, { followers: 2_000_000, count: 1 }] },
  omar: { name: "Omar", follows: [{ followers: 200, count: 1_700 }, { followers: 5_000, count: 297 }, { followers: 2_000_000, count: 3 }] },
};
export const followCount = (r: Reader) => READERS[r].follows.reduce((n, f) => n + f.count, 0);

export type Design = "write" | "read" | "mixed";
export const DESIGNS: Design[] = ["write", "read", "mixed"];
/** Mixed: accounts with fewer followers than this are pushed. */
export const LIMITS = [100, 1_000, 10_000, 10_000_000] as const;

export const pushes = (d: Design, followers: number, limit: number) =>
  d === "write" || (d === "mixed" && followers < limit);

/** Lookups to open a feed: one for the prepared list, if there is one, and one per account that is not pushed. */
export function lookups(d: Design, r: Reader, limit: number): number {
  const pulled = READERS[r].follows.filter((f) => !pushes(d, f.followers, limit)).reduce((n, f) => n + f.count, 0);
  return (d === "read" ? 0 : 1) + pulled;
}

export interface Event { text: string; slow: boolean }
export interface Lane {
  writes: number;
  lookups: number;
  /** the longest any post took to reach its last follower, in seconds */
  worstWait: number;
  worstOpen: number;
  /** when the workers will have finished everything queued */
  busyUntil: number;
  last: Event | null;
}
const lane = (): Lane => ({ writes: 0, lookups: 0, worstWait: 0, worstOpen: 0, busyUntil: 0, last: null });

export interface State {
  t: number;
  limit: number;
  lanes: Record<Design, Lane>;
  /** every post and open so far, so that a new limit can be judged on the same traffic */
  log: ({ t: number; by: Account } | { t: number; who: Reader })[];
  prediction: string | null;
  /** a small account's post had to wait behind a large one */
  revealed: boolean;
}
export type Action =
  | { type: "post"; by: Account }
  | { type: "open"; who: Reader }
  | { type: "wait"; seconds: number }
  | { type: "limit"; limit: number }
  | { type: "predict"; value: string }
  | { type: "reset" };

export const init = (): State => ({
  t: 0, limit: 10_000, lanes: { write: lane(), read: lane(), mixed: lane() }, log: [], prediction: null, revealed: false,
});

export const pending = (s: State, d: Design) => Math.max(0, s.lanes[d].busyUntil - s.t);
export const secs = (x: number) => (x < 0.1 ? "under 0.1 s" : `${x < 10 ? x.toFixed(1) : Math.round(x)} s`);
export const millis = (x: number) => (x < 1 ? "under 1 ms" : `${Math.round(x)} ms`);

function post(s: State, d: Design, by: Account): { lane: Lane; wait: number } {
  const l = s.lanes[d], a = ACCOUNTS[by];
  if (!pushes(d, a.followers, s.limit)) {
    return { wait: 0, lane: { ...l, last: { text: `${a.name}'s post is stored once. Readers will look it up.`, slow: false } } };
  }
  const queue = Math.max(0, l.busyUntil - s.t), wait = queue + a.followers / WRITES_PER_S;
  const text = `${a.name}'s post reaches its last follower after ${secs(wait)}${queue > 1 ? `, ${secs(queue)} of it queueing` : ""}.`;
  return {
    wait,
    lane: { ...l, writes: l.writes + a.followers, busyUntil: s.t + wait, worstWait: Math.max(l.worstWait, wait), last: { text, slow: wait > SLOW_WAIT_S } },
  };
}

function open(s: State, d: Design, who: Reader): Lane {
  const l = s.lanes[d], n = lookups(d, who, s.limit), ms = n * MS_PER_LOOKUP;
  return {
    ...l, lookups: l.lookups + n, worstOpen: Math.max(l.worstOpen, ms),
    last: { text: `${READERS[who].name}'s feed takes ${n.toLocaleString("en-US")} lookup${n === 1 ? "" : "s"}, ${millis(ms)}.`, slow: ms > SLOW_OPEN_MS },
  };
}

const each = (f: (d: Design) => Lane): Record<Design, Lane> => ({ write: f("write"), read: f("read"), mixed: f("mixed") });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "wait": return { ...s, t: s.t + a.seconds };
    case "limit": { // a different design: run it on the same traffic
      let mixed = lane();
      for (const e of s.log) {
        const then = { ...s, limit: a.limit, t: e.t, lanes: { ...s.lanes, mixed } };
        mixed = "by" in e ? post(then, "mixed", e.by).lane : open(then, "mixed", e.who);
      }
      return { ...s, limit: a.limit, lanes: { ...s.lanes, mixed } };
    }
    case "open": return { ...s, log: [...s.log, { t: s.t, who: a.who }], lanes: each((d) => open(s, d, a.who)) };
    case "post": {
      const small = ACCOUNTS[a.by].followers < 100_000;
      return {
        ...s, t: s.t + 1, log: [...s.log, { t: s.t, by: a.by }], lanes: each((d) => post(s, d, a.by).lane),
        revealed: s.revealed || (small && post(s, "write", a.by).wait > SLOW_WAIT_S),
      };
    }
  }
}
