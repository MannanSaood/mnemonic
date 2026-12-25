// Cycles and stalls: two jobs that both keep a CPU 100% busy, one working and one waiting.
//
// After this, the reader can answer: a CPU is at 100%. Is it working or waiting, and which change makes the
// job faster?
// Insight: busy includes waiting for memory. Instructions per cycle (IPC) tells the two apart. When a job
// waits, a tighter loop saves almost nothing and touching less memory saves almost everything. IPC itself is
// not the goal: useless instructions raise it.
//
// Model of one CPU that finishes up to 4 instructions per cycle. Per item: working time = instructions / 4
// cycles. Waiting time = cache lines fetched from RAM x the time one costs. That time is 20 ns for lines in
// random order (a RAM access takes longer, and several overlap) and 4 ns for lines in sequence, which the
// prefetcher runs ahead of. Memory time does not change with the CPU's clock. Pure functions, tested.

export const WIDTH = 4;
export const RANDOM_NS = 20;
export const SEQUENTIAL_NS = 4;
export const PER_LINE = 8;       // 8-byte values in one 64-byte line
export const TARGET_MS = 100;

export type JobId = "sweep" | "token";
export interface Job { id: JobId; name: string; what: string; item: string; items: number; instructions: number; lines: number }
export const JOBS: Record<JobId, Job> = {
  sweep: { id: "sweep", name: "Session sweep", what: "looks at the expiry time of 20 million sessions", item: "session", items: 20e6, instructions: 8, lines: 1 },
  token: { id: "token", name: "Token check", what: "verifies the signatures of 1 million tokens", item: "token", items: 1e6, instructions: 4000, lines: 2 },
};

export type Loop = "half" | "same" | "double";
export type Memory = "record" | "packed";
export type Clock = "3" | "4.5";
export interface Setup { loop: Loop; memory: Memory; clock: Clock }
export const START: Setup = { loop: "same", memory: "record", clock: "3" };
const LOOP: Record<Loop, number> = { half: 0.5, same: 1, double: 2 };

export interface Run { workNs: number; waitNs: number; itemNs: number; ms: number; instructions: number; cycles: number; ipc: number; waiting: number }
export function run(job: Job, s: Setup): Run {
  const ghz = Number(s.clock), instructions = job.instructions * LOOP[s.loop];
  const workNs = instructions / WIDTH / ghz;
  const waitNs = s.memory === "packed" ? (job.lines / PER_LINE) * SEQUENTIAL_NS : job.lines * RANDOM_NS;
  const itemNs = workNs + waitNs, cycles = itemNs * ghz;
  return { workNs, waitNs, itemNs, ms: (itemNs * job.items) / 1e6, instructions, cycles, ipc: instructions / cycles, waiting: waitNs / itemNs };
}
export const speedup = (job: Job, s: Setup) => run(job, START).ms / run(job, s).ms;

export type GoalId = "target" | "hollow" | "token";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "target", text: `The session sweep in under ${TARGET_MS} ms` },
  { id: "token", text: "The token check at least 1.5 times faster" },
  { id: "hollow", text: "A session sweep with a higher IPC that takes longer than at the start" },
];
export function met(s: Setup): GoalId[] {
  const now = run(JOBS.sweep, s), base = run(JOBS.sweep, START), out: GoalId[] = [];
  if (now.ms < TARGET_MS) out.push("target");
  if (speedup(JOBS.token, s) >= 1.5) out.push("token");
  if (now.ipc > base.ipc && now.ms > base.ms) out.push("hollow");
  return out;
}

export type Guess = "twice" | "third" | "barely";
export interface State { guess: Guess | null; setup: Setup; tried: boolean; goals: GoalId[] }
export type Action = { type: "guess"; value: Guess } | { type: "set"; patch: Partial<Setup> } | { type: "reset" };
export const init = (): State => ({ guess: null, setup: START, tried: false, goals: [] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.tried ? s : { ...s, guess: a.value };
    case "set": {
      const setup = { ...s.setup, ...a.patch };
      return { ...s, setup, tried: s.tried || setup.loop === "half", goals: [...new Set([...s.goals, ...met(setup)])] };
    }
    case "reset": return init();
  }
}
