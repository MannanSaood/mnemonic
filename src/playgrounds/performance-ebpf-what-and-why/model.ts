// eBPF, what and why: one question about a busy host, answered in two places.
//
// After this, the reader can answer: why can an eBPF tool watch 400,000 events a second when a
// tool that copies each one out cannot, and what does "checked before it runs" promise?
//
// One second on a host. Design A copies a record of every event through a ring buffer to a tool
// in user space, which can read only so many. Design B adds to a counter in the kernel and copies
// the counters out once. Costs per event are round figures picked for this model, not benchmarks.
// The second part loads four small programs with the check on, or with none. Pure, tested.

export const COST = { copyUs: 1, readUs: 4, countUs: 0.1, recordBytes: 32, entryBytes: 24 };
export const RATES = [200, 20_000, 400_000, 2_000_000] as const;
export type Rate = (typeof RATES)[number];
/** Who makes the calls, as shares of all events. The rest is spread over eight small processes. */
export const CALLERS = [{ name: "log-agent", share: 0.55 }, { name: "postgres", share: 0.25 }, { name: "api", share: 0.15 }, { name: "8 others", share: 0.05 }];
export const PROCESSES = 11;

export interface Outcome { crossed: number; lost: number; bytes: number; kernelCpu: number; toolCpu: number; counts: { name: string; n: number }[] }

export function copyOut(rate: number): Outcome {
  const canRead = 1e6 / COST.readUs;
  const crossed = Math.min(rate, canRead), seen = crossed / rate;
  return {
    crossed, lost: rate - crossed, bytes: crossed * COST.recordBytes,
    kernelCpu: (rate * COST.copyUs) / 1e6, toolCpu: (crossed * COST.readUs) / 1e6,
    counts: CALLERS.map((c) => ({ name: c.name, n: Math.round(rate * c.share * seen) })),
  };
}
export function countInKernel(rate: number): Outcome {
  return {
    crossed: PROCESSES, lost: 0, bytes: PROCESSES * COST.entryBytes,
    kernelCpu: (rate * COST.countUs) / 1e6, toolCpu: (PROCESSES * COST.readUs) / 1e6,
    counts: CALLERS.map((c) => ({ name: c.name, n: Math.round(rate * c.share) })),
  };
}

export type ProgId = "good" | "null" | "loop" | "wrong";
export interface Prog { id: ProgId; name: string; line: string; passes: boolean; check: string; unchecked: { text: string; ok: boolean } }
export const PROGS: Prog[] = [
  { id: "good", name: "Counts reads", line: "if (n) *n += 1;", passes: true, check: "Every path ends, and the pointer is tested before it is used. Loaded.",
    unchecked: { text: "Runs fine. Nothing told you beforehand that it would.", ok: true } },
  { id: "null", name: "Forgets a check", line: "*n += 1;  // n may be NULL", passes: false, check: "Rejected: R0 invalid mem access 'map_value_or_null'. A lookup can find nothing, and this program would then write to address 0.",
    unchecked: { text: "The first process without a counter makes the kernel write to address 0. That is a kernel oops, and it can take the whole host down.", ok: false } },
  { id: "loop", name: "Waits for a flag", line: "while (!ready) {}", passes: false, check: "Rejected. The verifier cannot show that this loop ever ends.",
    unchecked: { text: "It runs inside the kernel, in the middle of somebody's read. That CPU never comes back.", ok: false } },
  { id: "wrong", name: "Counts the wrong call", line: "// attached to write, not read", passes: true, check: "Loaded. It is safe, and it answers a question you did not ask.",
    unchecked: { text: "Runs, and answers a question you did not ask.", ok: true } },
];
export const prog = (id: ProgId) => PROGS.find((p) => p.id === id)!;

export type Guess = "busy" | "loses" | "waits";
export interface Load { id: ProgId; checked: boolean }
export interface State { guess: Guess | null; rate: Rate; ran: Rate[]; load: Load | null; loads: Load[] }
export type Action =
  | { type: "guess"; value: Guess } | { type: "rate"; value: Rate } | { type: "load"; id: ProgId; checked: boolean } | { type: "reset" };
export const init = (): State => ({ guess: null, rate: 200, ran: [200], load: null, loads: [] });

export const revealed = (s: State) => s.ran.some((r) => copyOut(r).lost > 0);
export const crashed = (l: Load | null) => !!l && !l.checked && !prog(l.id).unchecked.ok;
export const crashes = (s: State) => s.loads.filter(crashed).length;
export const rejected = (s: State) => s.loads.filter((l) => l.checked && !prog(l.id).passes).length;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "rate": return { ...s, rate: a.value, ran: s.ran.includes(a.value) ? s.ran : [...s.ran, a.value] };
    case "load": {
      const load = { id: a.id, checked: a.checked };
      const known = s.loads.some((l) => l.id === a.id && l.checked === a.checked);
      return { ...s, load, loads: known ? s.loads : [...s.loads, load] };
    }
    case "reset": return init();
  }
}

export function fmtBytes(b: number) {
  return b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : b >= 1e3 ? `${(b / 1e3).toFixed(1)} kB` : `${b} B`;
}
export const fmtCpu = (x: number) => (x < 0.001 ? "under 0.1%" : x < 0.1 ? `${(x * 100).toFixed(1)}%` : `${Math.round(x * 100)}%`);
