// Disk I/O latency: four volumes on one night shift, and a disk of your own.
//
// After this, the reader can answer: a disk graph says 100% busy, or 40%. Is anybody hurting, and
// which numbers tell me?
//
// One second of requests on a simulated disk. A request starts when a slot is free and then takes a
// fixed service time. From that we read what iostat would show: busy (share of time with at least
// one request in flight), await (mean time from arrival to done) and the mean number in flight.
// Whether anyone waits is a property of the caller, so it is an input. Pure functions, tested.

export interface Disk { slots: number; service: number }           // requests at once; ms each
export interface Load { rate: number; bursts: number }             // per second; 0 bursts = evenly spread
export type Waiter = "customer" | "nobody";
export interface Result {
  config: Disk & Load; busy: number; await: number; worst: number; depth: number;
  /** In flight at each sample: being served, and waiting for a slot. */
  strip: { served: number; waiting: number }[];
}
export const WINDOW = 1000;
export const STEP = 5;
export const SLOW = 4;    // "slow" means await above this many service times

export function simulate(disk: Disk, load: Load): Result {
  const { slots, service } = disk, { rate, bursts } = load;
  const free = Array<number>(slots).fill(0);
  const reqs: { at: number; start: number; end: number }[] = [];
  const perBurst = bursts ? rate / bursts : 0;
  for (let i = 0; i < rate; i++) {
    const at = bursts ? Math.floor(i / perBurst) * (WINDOW / bursts) : (i * WINDOW) / rate;
    let k = 0;
    for (let j = 1; j < slots; j++) if (free[j] < free[k]) k = j;
    const start = Math.max(at, free[k]);
    free[k] = start + service;
    reqs.push({ at, start, end: start + service });
  }
  // Busy is the union of the in-flight intervals. Requests are in arrival order.
  let busyMs = 0, until = 0;
  for (const r of reqs) {
    const from = Math.max(r.at, until), to = Math.min(r.end, WINDOW);
    if (to > from) { busyMs += to - from; until = to; }
  }
  const waits = reqs.map((r) => r.end - r.at);
  const sum = waits.reduce((a, b) => a + b, 0);
  const strip = [];
  for (let t = STEP / 2; t < WINDOW; t += STEP) {
    let served = 0, waiting = 0;
    for (const r of reqs) if (r.at <= t && t < r.end) { if (r.start <= t) served++; else waiting++; }
    strip.push({ served, waiting });
  }
  return { config: { ...disk, ...load }, busy: busyMs / WINDOW, await: sum / rate, worst: Math.max(...waits), depth: sum / WINDOW, strip };
}

export const SERIAL: Disk = { slots: 1, service: 5 };
export const PARALLEL: Disk = { slots: 16, service: 2 };

export type VolumeId = "search" | "orders" | "logs" | "reports";
export interface Volume { id: VolumeId; name: string; disk: Disk; load: Load; waiter: Waiter; kind: string; caller: string; why: string }
export const VOLUMES: Volume[] = [
  { id: "search", name: "Search", disk: PARALLEL, load: { rate: 3000, bursts: 0 }, waiter: "customer", kind: "NVMe SSD, 16 at once, 2 ms each",
    caller: "Customers wait for these reads.", why: "Busy all the time, and every request still takes 2 ms. This disk could serve more than twice the load." },
  { id: "orders", name: "Orders", disk: SERIAL, load: { rate: 80, bursts: 2 }, waiter: "customer", kind: "cloud volume, one at a time, 5 ms each",
    caller: "Each checkout waits for its order to be synced to disk.", why: "Forty writes arrive together, twice a second, and queue. The idle time in between keeps the busy number low." },
  { id: "logs", name: "Logs", disk: SERIAL, load: { rate: 180, bursts: 1 }, waiter: "nobody", kind: "cloud volume, one at a time, 5 ms each",
    caller: "The kernel writes these in the background. The app's write() calls returned long ago.", why: "A long queue of background writes. No request of a customer is in it." },
  { id: "reports", name: "Reports", disk: SERIAL, load: { rate: 196, bursts: 4 }, waiter: "customer", kind: "cloud volume, one at a time, 5 ms each",
    caller: "Customers wait for these reads.", why: "It is busy and people wait. Here the busy number happens to be right." },
];
export const RESULTS = Object.fromEntries(VOLUMES.map((v) => [v.id, simulate(v.disk, v.load)])) as Record<VolumeId, Result>;

/** Is somebody losing time to this disk? */
export const hurts = (r: Result, w: Waiter) => w === "customer" && r.await > SLOW * r.config.service;
export const ALARM = 0.8;
export type Call = "page" | "sleep";
export const right = (v: Volume): Call => (hurts(RESULTS[v.id], v.waiter) ? "page" : "sleep");
export const alarm = (v: Volume): Call => (RESULTS[v.id].busy > ALARM ? "page" : "sleep");

export type Level = "low" | "mid" | "high";
export interface Lab { disk: "one" | "many"; level: Level; arrive: "even" | "burst"; waiter: Waiter }
const RATES: Record<Lab["disk"], Record<Level, number>> = { one: { low: 40, mid: 80, high: 180 }, many: { low: 1000, mid: 3000, high: 7000 } };
export const labRate = (l: Lab) => RATES[l.disk][l.level];
export const runLab = (l: Lab) => simulate(l.disk === "one" ? SERIAL : PARALLEL, { rate: labRate(l), bursts: l.arrive === "even" ? 0 : 4 });

export type GoalId = "busyFine" | "idleHurts" | "queueFine";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "busyFine", text: "At least 99% busy, and no request waits for a slot" },
  { id: "idleHurts", text: "At most 40% busy, and customers wait 10 times the service time" },
  { id: "queueFine", text: "A long queue that hurts nobody" },
];
export function met(l: Lab): GoalId[] {
  const r = runLab(l), slow = r.await >= 10 * r.config.service, out: GoalId[] = [];
  if (r.busy >= 0.99 && r.await < 1.01 * r.config.service) out.push("busyFine");
  if (r.busy <= 0.401 && slow && l.waiter === "customer") out.push("idleHurts");
  if (r.await > SLOW * r.config.service && l.waiter === "nobody") out.push("queueFine");
  return out;
}

export type Guess = "5" | "8" | "100";
export interface State { guess: Guess | null; open: VolumeId | null; opened: VolumeId[]; calls: Partial<Record<VolumeId, Call>>; lab: Lab; goals: GoalId[] }
export type Action =
  | { type: "guess"; value: Guess } | { type: "open"; id: VolumeId } | { type: "call"; id: VolumeId; value: Call }
  | { type: "lab"; patch: Partial<Lab> } | { type: "reset" };
export const init = (): State => ({ guess: null, open: null, opened: [], calls: {}, lab: { disk: "one", level: "mid", arrive: "even", waiter: "customer" }, goals: [] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "open": return { ...s, open: a.id, opened: s.opened.includes(a.id) ? s.opened : [...s.opened, a.id] };
    case "call": return s.opened.includes(a.id) ? { ...s, calls: { ...s.calls, [a.id]: a.value } } : s;
    case "lab": {
      const lab = { ...s.lab, ...a.patch };
      return { ...s, lab, goals: [...new Set([...s.goals, ...met(lab)])] };
    }
    case "reset": return init();
  }
}
export const revealed = (s: State) => s.opened.includes("orders");
export const correct = (s: State) => VOLUMES.filter((v) => s.calls[v.id] === right(v)).length;
export const alarmCorrect = () => VOLUMES.filter((v) => alarm(v) === right(v)).length;
