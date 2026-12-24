// After this, the reader can answer: why does a five-second database stall become a long outage
// when every layer retries, and where should the retries live instead?
// Part 1 simulates single requests: gateway -> orders -> pricing -> database. The database is a
// queue. A caller gives up on a call after one second, but the abandoned call keeps its place in
// the queue, so the database still does the work. Part 2 is a fixed crowd of clients that all
// lose their connection at the same moment.

export const LAYERS = ["Gateway", "Orders", "Pricing"] as const;
export const RATE = 100; // user requests per second
export const CAPACITY = 400; // database calls per second
export const CALL_TIMEOUT_S = 1;
export const PATIENCE_S = 5; // a user counts as served if the answer takes at most this long
export const SECONDS = 60;
export const FAULT_AT = 10;
export const BUDGET_RATIO = 0.1;
export const BUDGET_MAX = 10;
export const FAULTS = [2, 3, 5, 10] as const;
const DT = 0.05;

export interface Config { tries: number[]; budget: boolean; fault: number }
export interface Second { t: number; first: number; retries: number; ok: number }
export interface Run {
  config: Config;
  seconds: Second[];
  /** Most database calls in one second. */
  peak: number;
  /** Seconds after the fault ended until users are served again, or null if that never happens in this minute. */
  recovery: number | null;
  failedUsers: number;
}

/** The most database calls one user request can cause. */
export const worstCase = (tries: number[]) => tries.reduce((a, b) => a * b, 1);
/** Share of users who see an error when each call fails at random with probability p. */
export const blipFailure = (tries: number[], p = 0.01) => p ** worstCase(tries);

interface Req { born: number; tries: [number, number, number] }

const runs = new Map<string, Run>(); // each run is slow enough to be worth keeping
export function simulate(c: Config): Run {
  const key = `${c.tries}/${c.budget}/${c.fault}`;
  const known = runs.get(key) ?? compute(c);
  runs.set(key, known);
  return known;
}

function compute(config: Config): Run {
  const perTick = Math.round(RATE * DT), capTick = Math.round(CAPACITY * DT);
  const ticks = Math.round(SECONDS / DT), timeout = Math.round(CALL_TIMEOUT_S / DT);
  const faultFrom = Math.round(FAULT_AT / DT), faultTo = faultFrom + Math.round(config.fault / DT);
  const seconds: Second[] = Array.from({ length: SECONDS }, (_, t) => ({ t, first: 0, retries: 0, ok: 0 }));
  const queue: { req: Req; at: number; done: boolean }[] = [];
  const tokens = [BUDGET_MAX, BUDGET_MAX, BUDGET_MAX];
  const deposit = (from: number) => { for (let l = from; l < 3; l++) tokens[l] = Math.min(BUDGET_MAX, tokens[l] + BUDGET_RATIO); };
  let head = 0, oldest = 0; // next call to serve, next call to check for a timeout

  const call = (req: Req, k: number, retry: boolean) => {
    queue.push({ req, at: k, done: false });
    seconds[Math.floor(k * DT)][retry ? "retries" : "first"]++;
  };
  /** The layer nearest the database that still may retry does so. The layers below it start afresh. */
  const failed = (req: Req, k: number) => {
    for (let l = 2; l >= 0; l--) {
      if (req.tries[l] >= config.tries[l]) continue;
      if (config.budget) { if (tokens[l] < 1) continue; tokens[l] -= 1; }
      req.tries[l]++;
      for (let below = l + 1; below < 3; below++) req.tries[below] = 1;
      deposit(l + 1);
      return call(req, k, true);
    }
  };

  for (let k = 0; k < ticks; k++) {
    while (oldest < queue.length && queue[oldest].at <= k - timeout) {
      const c = queue[oldest++];
      if (!c.done) failed(c.req, k);
    }
    for (let i = 0; i < perTick; i++) { deposit(0); call({ born: k, tries: [1, 1, 1] }, k, false); }
    if (k >= faultFrom && k < faultTo) continue; // the database is stalled: it serves nothing
    for (let i = 0; i < capTick && head < queue.length; i++) {
      const c = queue[head++];
      if (c.at <= k - timeout) continue; // nobody is waiting for this one, but the work was done
      c.done = true;
      if ((k - c.req.born) * DT <= PATIENCE_S) seconds[Math.floor(c.req.born * DT)].ok++;
    }
  }

  const end = FAULT_AT + config.fault;
  // The last arrivals cannot have finished yet, so judge only seconds that had time to.
  const judged = seconds.slice(0, SECONDS - PATIENCE_S);
  const lastBad = judged.filter((s) => s.ok < RATE * 0.95).at(-1)?.t ?? -1;
  return {
    config, seconds,
    peak: Math.max(...seconds.map((s) => s.first + s.retries)),
    recovery: lastBad >= judged.length - 1 ? null : Math.max(0, lastBad + 1 - end),
    failedUsers: judged.reduce((a, s) => a + RATE - s.ok, 0),
  };
}

// ---- Part 2: a crowd that failed together --------------------------------------------------
export type Wait = "fixed" | "doubling" | "jitter";
export const WAIT_NAME: Record<Wait, string> = { fixed: "Every second", doubling: "Doubling", jitter: "Doubling + jitter" };
export const CLIENTS = 600;
export const BACK_AT_S = 5;
export const PER_SLOT = 100; // connections the database accepts in 100 ms
export const HERD_SLOTS = 160; // 16 seconds
export interface Herd { wait: Wait; arrivals: number[]; accepted: number[]; attempts: number; peakAfter: number; allIn: number | null }

/** Small seeded generator, so that every reader sees the same run. */
function rng(seed: number) {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function herd(wait: Wait): Herd {
  const rand = rng(7);
  const back = BACK_AT_S * 10;
  const arrivals = Array<number>(HERD_SLOTS).fill(0), accepted = Array<number>(HERD_SLOTS).fill(0);
  /** Slots until the next attempt: base 100 ms, doubling, at most 2 s. */
  const delay = (n: number) => {
    const most = Math.min(20, 2 ** n);
    return wait === "fixed" ? 10 : wait === "doubling" ? most : Math.max(1, Math.ceil(rand() * most));
  };
  const due: number[][] = Array.from({ length: HERD_SLOTS }, () => []);
  const plan = (slot: number, n: number) => { const next = slot + delay(n); if (next < HERD_SLOTS) due[next].push(n + 1); };
  for (let c = 0; c < CLIENTS; c++) plan(0, 0);
  let attempts = 0, inside = 0, allIn: number | null = null;
  for (let s = 0; s < HERD_SLOTS; s++) {
    arrivals[s] = due[s].length;
    attempts += due[s].length;
    for (const n of due[s]) {
      if (s >= back && accepted[s] < PER_SLOT) { accepted[s]++; inside++; } else plan(s, n);
    }
    if (inside === CLIENTS && allIn === null) allIn = (s + 1) / 10;
  }
  return { wait, arrivals, accepted, attempts, peakAfter: Math.max(...arrivals.slice(back)), allIn };
}

// ---- State ---------------------------------------------------------------------------------
export interface State { config: Config; started: boolean; prediction: string | null; seen: Config[]; wait: Wait }
export type Action =
  | { type: "predict"; value: string }
  | { type: "start" }
  | { type: "tries"; layer: number; n: number }
  | { type: "set"; patch: Partial<Pick<Config, "budget" | "fault">> }
  | { type: "wait"; wait: Wait }
  | { type: "reset" };

export const init = (): State => ({ config: { tries: [3, 3, 3], budget: false, fault: 5 }, started: false, prediction: null, seen: [], wait: "fixed" });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.started ? s : { ...s, prediction: a.value };
    case "start": return see({ ...s, started: true });
    case "tries": return see({ ...s, config: { ...s.config, tries: s.config.tries.map((n, i) => (i === a.layer ? Math.max(1, Math.min(3, a.n)) : n)) } });
    case "set": return see({ ...s, config: { ...s.config, ...a.patch } });
    case "wait": return { ...s, wait: a.wait };
    case "reset": return init();
  }
}
const see = (s: State): State => (s.started ? { ...s, seen: [...s.seen, s.config] } : s);

export const CHALLENGES = [
  { id: "stuck", text: "Find the shortest stall that three layers of 3 tries never recover from." },
  { id: "one", text: "Survive the 10 s stall with 3 tries in one layer and 1 in the others: users back within 3 s of the database." },
  { id: "budget", text: "Leave all three layers at 3 tries and still get users back within 3 s, after a stall of at least 5 s." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  return s.seen.some((c) => {
    const w = worstCase(c.tries);
    if (id === "stuck") return c.fault === 3 && w === 27 && simulate(c).recovery === null;
    const r = simulate(c).recovery;
    if (r === null || r > 3) return false;
    return id === "one" ? c.fault === 10 && w === 3 : c.fault >= 5 && w === 27;
  });
}
