// Purpose. After this, the reader can answer: "Packets are lost and the machine is 40% busy. Why?"
// Because the work that an interrupt leaves for later runs on the CPU that took the interrupt. One CPU
// is full of it, and the average over all CPUs hides that. Send the interrupts elsewhere and the work
// goes with them.
//
// The model: 4 CPUs with one pinned worker each, which needs 20% of its CPU. A network card with 4
// receive queues, each with an interrupt that the reader sends to a CPU. A packet costs 4 µs of
// softirq work. When a CPU cannot do both, the kernel hands the packet work to ksoftirqd. That is a
// thread, so it shares the CPU with the worker, and what does not fit is lost at the card.
//
// Plain data + pure functions, so it can be tested without a browser.

export const CPUS = 4, QUEUES = 4, PACKET_US = 4, WORKER = 0.2;
export const RATES = [60_000, 120_000, 240_000, 480_000] as const;
export type Rate = (typeof RATES)[number];
export type Senders = "many" | "one";
export type Guess = "buffer" | "cpu" | "wire";

export interface Outcome { rate: number; lost: number; busy: number; fullest: number; used: number }
export interface State {
  rate: Rate;
  senders: Senders;
  /** The CPU that takes the interrupt of each queue. */
  target: number[];
  guess: Guess | null;
  /** The reader has moved an interrupt or changed the load. */
  touched: boolean;
  worst: Outcome | null;
}
export const init = (): State => ({ rate: 240_000, senders: "many", target: [0, 0, 0, 0], guess: null, touched: false, worst: null });

/** Packets a second that land in a queue. All packets of one connection hash to the same queue. */
export const queueRate = (s: State, q: number) => (s.senders === "many" ? s.rate / QUEUES : q === 0 ? s.rate : 0);

export interface Cpu { packets: number; handled: number; lost: number; soft: number; worker: number; idle: number; interrupts: number; ksoftirqd: boolean; slowdown: number }
export function cpu(s: State, id: number): Cpu {
  const packets = s.target.reduce((n, t, q) => (t === id ? n + queueRate(s, q) : n), 0);
  const want = (packets * PACKET_US) / 1e6;
  // It fits, or ksoftirqd and the worker share the CPU. The worker needs less than half, so it gets it all.
  const ksoftirqd = want + WORKER > 1, soft = Math.min(want, 1 - WORKER);
  const handled = Math.round((soft * 1e6) / PACKET_US), idle = Math.max(0, 1 - soft - WORKER);
  return {
    packets, handled, lost: packets - handled, soft, worker: WORKER, idle, ksoftirqd,
    // The card interrupts only when the previous packets are all done.
    interrupts: ksoftirqd ? 0 : Math.round(packets * (1 - want)),
    slowdown: 1 / (1 - soft),
  };
}
export const cpus = (s: State) => Array.from({ length: CPUS }, (_, i) => cpu(s, i));
export function outcome(s: State): Outcome {
  const c = cpus(s);
  return {
    rate: s.rate, lost: c.reduce((n, x) => n + x.lost, 0), busy: c.reduce((n, x) => n + 1 - x.idle, 0) / CPUS,
    fullest: Math.max(...c.map((x) => 1 - x.idle)), used: c.filter((x) => x.packets > 0).length,
  };
}

export type Action =
  | { type: "guess"; value: Guess }
  | { type: "rate"; value: Rate }
  | { type: "senders"; value: Senders }
  | { type: "move"; queue: number; cpu: number }
  | { type: "spread" }
  | { type: "together" }
  | { type: "reset" };

export function step(s: State, a: Action): State {
  if (a.type === "reset") return init();
  if (a.type === "guess") return { ...s, guess: a.value };
  const t: State = { ...s, touched: true };
  switch (a.type) {
    case "rate": t.rate = a.value; break;
    case "senders": t.senders = a.value; break;
    case "move": t.target = s.target.map((c, q) => (q === a.queue ? a.cpu : c)); break;
    case "spread": t.target = s.target.map((_, q) => q % CPUS); break;
    case "together": t.target = s.target.map(() => 0); break;
  }
  // The worst case at the current load, to compare with.
  const old = s.worst && s.worst.rate === t.rate && t.senders === s.senders ? s.worst : null;
  const seen = [old, t.rate === s.rate && t.senders === s.senders ? outcome(s) : null, outcome(t)].filter((o): o is Outcome => o !== null);
  t.worst = seen.reduce((x, o) => (o.lost > x.lost ? o : x));
  return t;
}
export const pct = (x: number) => `${Math.round(x * 100)}%`;
