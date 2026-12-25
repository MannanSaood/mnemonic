// Queue-depth playground: 64 reads, a model drive, and one buffer or many.
//
// Purpose. After this, the reader can answer: "How many reads should be under way, and what must
// each of them have?" As many as the drive can work on at once, and each its own buffer.
//
// The drive is simulated request by request. An SSD works on 8 at once and needs 60 to 100
// microseconds for each. A hard disk works on one and needs 6 to 10 milliseconds. Both are model
// values. The model leaves out that a hard disk can put waiting requests into a better order.

export const BLOCKS = 64;
export type Disk = "ssd" | "hdd";
export type Buffers = "one" | "own";
export type Notice = "interrupt" | "poll";
export const DEPTHS = [1, 2, 4, 8, 16, 32] as const;
export type Depth = (typeof DEPTHS)[number];
export interface Setup { disk: Disk; depth: Depth; buffers: Buffers; notice: Notice }
export const CHANNELS: Record<Disk, number> = { ssd: 8, hdd: 1 };
export const INTERRUPT = 4; // microseconds of CPU for each completion
const spread = (i: number) => (i * 37) % 41;
export const cost = (d: Disk, i: number) => (d === "ssd" ? 60 + spread(i) : 6000 + 100 * spread(i));

export interface Job { block: number; sent: number; begun: number; ended: number; channel: number }
export interface Result { jobs: Job[]; total: number; perSecond: number; busy: number; used: number; waitAvg: number; order: number[]; wrong: number }

export function run(s: Setup): Result {
  const free = new Array<number>(CHANNELS[s.disk]).fill(0), jobs: Job[] = [], underWay: Job[] = [], order: number[] = [];
  let now = 0;
  const send = (block: number) => {
    const channel = free.indexOf(Math.min(...free)), begun = Math.max(now, free[channel]), ended = begun + cost(s.disk, block);
    free[channel] = ended;
    const job = { block, sent: now, begun, ended, channel };
    jobs.push(job); underWay.push(job);
  };
  let next = 0;
  while (next < BLOCKS || underWay.length) {
    while (next < BLOCKS && underWay.length < s.depth) send(next++);
    const done = underWay.reduce((a, b) => (b.ended < a.ended ? b : a));
    underWay.splice(underWay.indexOf(done), 1);
    now = done.ended;
    order.push(done.block);
  }
  // With one buffer, the program takes the k-th completion for block k. The buffer holds what arrived last.
  const wrong = s.buffers === "own" ? 0 : order.filter((b, k) => b !== k).length;
  const work = jobs.reduce((n, j) => n + j.ended - j.begun, 0);
  return {
    jobs, order, wrong, total: now, perSecond: Math.round((BLOCKS * 1e6) / now), used: work / (now * CHANNELS[s.disk]),
    busy: s.notice === "poll" ? 1 : Math.min(1, (BLOCKS * INTERRUPT) / now), waitAvg: jobs.reduce((n, j) => n + j.ended - j.sent, 0) / BLOCKS,
  };
}

export type GoalId = "one" | "mixed" | "fast" | "flat" | "arm";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "one", text: "Load the blocks one at a time from the SSD." },
  { id: "mixed", text: "Get wrong blocks." },
  { id: "fast", text: "Be at least six times faster than one at a time, with all blocks right." },
  { id: "flat", text: "Find a depth that is twice as high and hardly faster." },
  { id: "arm", text: "Try two depths on the hard disk." },
];
export interface Row { disk: Disk; depth: Depth; total: number; wrong: number; waitAvg: number }
export interface State extends Setup { ran: Result | null; rows: Row[]; goals: Record<GoalId, boolean> }
export type Action = { type: "set"; setup: Partial<Setup> } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ disk: "ssd", depth: 1, buffers: "one", notice: "interrupt", ran: null, rows: [], goals: { one: false, mixed: false, fast: false, flat: false, arm: false } });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "set": return { ...s, ...a.setup, ran: null };
    case "reset": return init();
    case "run": {
      const ran = run(s), goals = { ...s.goals };
      const row: Row = { disk: s.disk, depth: s.depth, total: ran.total, wrong: ran.wrong, waitAvg: ran.waitAvg };
      const rows = [...s.rows.filter((r) => r.disk !== s.disk || r.depth !== s.depth), row].sort((x, y) => (x.disk === y.disk ? x.depth - y.depth : x.disk === "ssd" ? -1 : 1));
      const ssd = rows.filter((r) => r.disk === "ssd"), first = run({ ...s, disk: "ssd", depth: 1 }).total;
      if (s.disk === "ssd" && s.depth === 1) goals.one = true;
      if (ran.wrong) goals.mixed = true;
      if (s.disk === "ssd" && !ran.wrong && first / ran.total >= 6) goals.fast = true;
      if (ssd.some((r) => ssd.some((q) => q.depth === 2 * r.depth && r.total / q.total < 1.1))) goals.flat = true;
      if (rows.filter((r) => r.disk === "hdd").length >= 2) goals.arm = true;
      return { ...s, ran, rows, goals };
    }
  }
}
