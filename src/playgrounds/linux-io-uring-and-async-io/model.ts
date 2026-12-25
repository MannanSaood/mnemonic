// Purpose: after this, the reader can answer "What does io_uring save me, and when does it not
// matter?"
// Insight: the two shared rings let one system call hand over many requests and collect many
// results. That saves the cost of asking. The disk is as fast as before, and a pool of threads can
// keep it just as busy.
//
// The model: arithmetic with round numbers, not measurements. A system call costs 0.3 µs, a thread
// that sleeps and wakes 5 µs, a ring entry 0.1 µs, the kernel's own work 1 µs per read. The disk
// needs 80 µs for a small read, works on 64 at a time and moves 3 GB a second. The program may use
// 4 CPUs with threads, and one with a ring. The second half is a ring with 8 slots, by hand.

export const READS = 256;
export const CPUS = 4;
export const COST = { call: 0.3, switch: 5, entry: 0.1, work: 1, disk: 80, parallel: 64, perKb: 1 / 3, copyKb: 0.1 };
export const DEPTHS = [1, 8, 64] as const;
export type Way = "one" | "pool" | "ring";
export const WAYS: Way[] = ["one", "pool", "ring"];
export type Load = "small" | "large" | "cached";
export const LOADS: Record<Load, { label: string; kb: number; disk: boolean }> = {
  small: { label: "4 KB, on disk", kb: 4, disk: true },
  large: { label: "1 MB, on disk", kb: 1024, disk: true },
  cached: { label: "4 KB, in the page cache", kb: 4, disk: false },
};
export interface Cost { calls: number; asking: number; time: number }

/** What 256 reads cost. Times in µs. `asking` is CPU time spent on calls, threads and ring entries. */
export function cost(way: Way, load: Load, depth: number): Cost {
  const { kb, disk } = LOADS[load], n = READS, d = way === "one" ? 1 : depth;
  const work = COST.work * (disk ? 1 : 0.5) + kb * COST.copyKb;
  const calls = way === "ring" ? Math.ceil(n / d) : n;
  const asking = way === "ring" ? calls * COST.call + n * COST.entry : n * (COST.call + (way === "pool" ? COST.switch : 0));
  const cpus = way === "pool" ? Math.min(d, CPUS) : 1;
  const cpu = (asking + n * work) / cpus;
  if (!disk) return { calls, asking, time: cpu };
  // Either the waits add up, or the disk's speed is the limit, whichever takes longer.
  const waits = (n / Math.min(d, COST.parallel)) * (COST.disk + kb * COST.perKb);
  return { calls, asking, time: Math.max(waits + cpu, n * kb * COST.perKb + COST.disk) };
}

export const SLOTS = 8;
export interface Ring { next: number; sq: number[]; disk: number[]; cq: number[]; got: number[]; calls: number }
export type Guess = "much" | "little" | "slower";
export interface State { load: Load; depth: number; prediction: Guess | null; ran: boolean; ring: Ring }
export type Action =
  | { type: "predict"; value: Guess }
  | { type: "run" }
  | { type: "load"; value: Load }
  | { type: "depth"; value: number }
  | { type: "queue" }
  | { type: "enter" }
  | { type: "finish"; id: number }
  | { type: "collect" }
  | { type: "reset" };

const empty = (): Ring => ({ next: 1, sq: [], disk: [], cq: [], got: [], calls: 0 });
export const init = (): State => ({ load: "small", depth: 64, prediction: null, ran: false, ring: empty() });
/** Room in the model: a request holds its slot until its result is collected. */
export const full = (r: Ring) => r.sq.length + r.disk.length + r.cq.length >= SLOTS;

export function step(s: State, a: Action): State {
  const r = s.ring;
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.ran ? s : { ...s, prediction: a.value };
    case "run": return { ...s, ran: true };
    case "load": return { ...s, load: a.value };
    case "depth": return { ...s, depth: a.value };
    case "queue": return full(r) ? s : { ...s, ring: { ...r, next: r.next + 1, sq: [...r.sq, r.next] } };
    case "enter": return r.sq.length === 0 ? s : { ...s, ring: { ...r, sq: [], disk: [...r.disk, ...r.sq], calls: r.calls + 1 } };
    case "finish": return !r.disk.includes(a.id) ? s : { ...s, ring: { ...r, disk: r.disk.filter((x) => x !== a.id), cq: [...r.cq, a.id] } };
    case "collect": return r.cq.length === 0 ? s : { ...s, ring: { ...r, cq: [], got: [...r.got, ...r.cq] } };
  }
}
/** Did the results come back in another order than the requests went out? */
export const reordered = (r: Ring) => [...r.got, ...r.cq].some((x, i, all) => i > 0 && x < all[i - 1]);
export const show = (us: number) => (us >= 10000 ? `${Math.round(us / 1000)} ms` : us >= 1000 ? `${(us / 1000).toFixed(1)} ms` : `${us < 10 ? us.toFixed(1) : Math.round(us)} µs`);
