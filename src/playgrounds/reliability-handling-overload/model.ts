// After this, the reader can answer: why does a server that accepts everything past its capacity
// answer nobody in time, and what do early, cheap, prioritised rejections change?
// One payments server, fluid approximation: every request costs one unit of CPU, the server has
// 100 units a second, and clients hang up after 2 s without telling the server.

export const CAPACITY = 100; // requests' worth of CPU per second
export const TIMEOUT_S = 2;
export const SECONDS = 40;
export const FLOOD_AT = 5;
export const CLASSES = ["Payments", "Dashboards", "Exports"] as const;
export const BASE = [40, 20] as const; // payments and dashboards per second
export const NORMAL_EXPORTS = 20;
export const MAX_EXPORTS = 240;
export const QUEUE_LIMIT = 50; // half a second of work
/** With priorities, each class may only join while the queue is shorter than its own limit. */
export const CLASS_LIMIT = [50, 30, 15] as const;
export const K = 2; // adaptive throttling multiplier from the SRE book
const THROTTLE_WINDOW_S = 10; // the book uses two minutes; shortened to fit a 40 s run
const TICKS = 20; // per second

export type Policy = "all" | "full" | "priority";
export type RejectCost = "cheap" | "dear";
export const REJECT_UNITS: Record<RejectCost, number> = { cheap: 0.02, dear: 0.5 };
export const POLICY_NAME: Record<Policy, string> = { all: "Accept everything", full: "Reject when full", priority: "Reject by priority" };

export interface Config { policy: Policy; exports: number; reject: RejectCost; throttle: boolean }
export interface Second {
  t: number;
  offered: number;
  /** Requests answered in time, by class. */
  good: number[];
  /** CPU units spent on answers nobody was waiting for. */
  late: number;
  /** CPU units spent saying no. */
  rejecting: number;
  idle: number;
  rejected: number;
  heldBack: number;
  /** Time the request at the head of the queue has waited, in seconds. */
  wait: number;
}
export interface Run { config: Config; seconds: Second[]; end: { goodput: number; payments: number; offered: number; wait: number; late: number; rejecting: number } }

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function simulate(config: Config): Run {
  const dt = 1 / TICKS;
  const r = REJECT_UNITS[config.reject];
  const queue: { at: number; cls: number; n: number }[] = [];
  let queued = 0, debt = 0;
  const hist: { req: number[]; acc: number[] }[] = [];
  const seconds: Second[] = [];
  for (let t = 0; t < SECONDS; t++) {
    const s: Second = { t, offered: 0, good: [0, 0, 0], late: 0, rejecting: 0, idle: 0, rejected: 0, heldBack: 0, wait: 0 };
    const recent = hist.slice(-THROTTLE_WINDOW_S);
    const h = { req: [0, 0, 0], acc: [0, 0, 0] };
    for (let k = 0; k < TICKS; k++) {
      const now = t + k * dt;
      const rates = [...BASE, t >= FLOOD_AT ? config.exports : NORMAL_EXPORTS];
      const atStart = queued;
      rates.forEach((rate, cls) => {
        let n = rate * dt;
        s.offered += n;
        h.req[cls] += n;
        if (config.throttle) {
          const req = sum(recent.map((x) => x.req[cls])), acc = sum(recent.map((x) => x.acc[cls]));
          const held = n * Math.max(0, (req - K * acc) / (req + 1));
          s.heldBack += held;
          n -= held;
        }
        const limit = config.policy === "all" ? Infinity : config.policy === "full" ? QUEUE_LIMIT : CLASS_LIMIT[cls];
        // Without priorities, whoever arrives in this tick shares the free space in proportion.
        const room = config.policy === "full" ? (Math.max(0, limit - atStart) * rate) / sum(rates) : Math.max(0, limit - queued);
        const take = Math.min(n, room);
        if (take > 0) { queue.push({ at: now, cls, n: take }); queued += take; h.acc[cls] += take; }
        s.rejected += n - take;
        debt += (n - take) * r;
      });
      let cpu = CAPACITY * dt;
      // Refusals are written as requests arrive, before queued work. Past one second of refusals
      // the kernel's own connection queue overflows and drops the rest for free.
      debt = Math.min(debt, CAPACITY);
      const no = Math.min(cpu, debt);
      debt -= no; cpu -= no; s.rejecting += no;
      while (cpu > 1e-9 && queue.length) {
        const head = queue[0];
        const n = Math.min(cpu, head.n);
        const waited = now - head.at;
        if (waited <= TIMEOUT_S) s.good[head.cls] += n; else s.late += n;
        head.n -= n; cpu -= n; queued -= n;
        s.wait = Math.max(s.wait, waited);
        if (head.n < 1e-9) queue.shift();
      }
      if (queue.length) s.wait = Math.max(s.wait, now - queue[0].at);
      s.idle += cpu;
    }
    hist.push(h);
    seconds.push(s);
  }
  const last = seconds.slice(-10);
  const avg = (f: (s: Second) => number) => sum(last.map(f)) / last.length;
  return {
    config, seconds,
    end: { goodput: avg((s) => sum(s.good)), payments: avg((s) => s.good[0]), offered: avg((s) => s.offered), wait: avg((s) => s.wait), late: avg((s) => s.late), rejecting: avg((s) => s.rejecting) },
  };
}

export const SWEEP = Array.from({ length: 13 }, (_, i) => i * 20); // exports per second
/** Goodput after the queue has settled, for each amount of export traffic. */
export const sweep = (c: Config) => SWEEP.map((x) => { const e = simulate({ ...c, exports: x }).end; return { exports: x, offered: BASE[0] + BASE[1] + x, goodput: e.goodput, payments: e.payments }; });

export interface State { config: Config; started: boolean; at: number; prediction: string | null; seen: { policy: Policy; reject: RejectCost; throttle: boolean; exports: number }[] }
export type Action =
  | { type: "predict"; value: string }
  | { type: "start" }
  | { type: "set"; patch: Partial<Config> }
  | { type: "at"; t: number }
  | { type: "reset" };

export const init = (): State => ({ config: { policy: "all", exports: 140, reject: "cheap", throttle: false }, started: false, at: SECONDS - 1, prediction: null, seen: [] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.started ? s : { ...s, prediction: a.value };
    case "start": return see({ ...s, started: true });
    case "set": {
      const next = { ...s, config: { ...s.config, ...a.patch } };
      return s.started ? see(next) : next;
    }
    case "at": return { ...s, at: Math.max(0, Math.min(SECONDS - 1, a.t)) };
    case "reset": return init();
  }
}
const see = (s: State): State => ({ ...s, seen: [...s.seen, s.config] });

export const CHALLENGES = [
  { id: "collapse", text: "Make the server work flat out and answer nobody in time." },
  { id: "protect", text: "Send at least 200 exports a second and keep every payment." },
  { id: "rejections", text: "Reject by priority and still lose every payment, by making each rejection expensive." },
  { id: "throttle", text: "Rescue that server without touching the server: let the clients hold back." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  return s.seen.some((c) => {
    const e = simulate(c).end;
    if (id === "collapse") return c.policy === "all" && e.goodput < 1;
    if (id === "protect") return c.exports >= 200 && e.payments > 39.5;
    if (id === "rejections") return c.policy === "priority" && c.reject === "dear" && !c.throttle && e.payments < 1;
    return c.exports >= 200 && c.reject === "dear" && c.throttle && e.payments > 38;
  });
}
