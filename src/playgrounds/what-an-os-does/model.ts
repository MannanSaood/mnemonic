// What an OS does playground: one batch of a log shipper, every step classified by who did the
// work and timed on a log scale.
//
// Purpose. After this, the reader can answer: "Which parts of my program need the kernel, and
// roughly what does each kind of trip cost?" Plain code costs nanoseconds per operation. A system
// call costs around a microsecond, a page fault about the same, a context switch a few, and a
// wait on a disk or the network hundreds of microseconds to milliseconds. So a program's time is
// set less by its lines of code than by how many trips into the kernel it makes and how many of
// them wait on a device.
//
// The program: a log shipper ships one batch of 10,000 lines (1 MiB) of app.log to a collector.
// Eight steps, each a list of operations. Costs are orders of magnitude for a current x86-64
// server with an NVMe SSD, not a benchmark:
// - plain user code: about 1 µs to parse and redact one line, 20 ns per vDSO clock read,
//   about 2 ms to compress 1 MiB with a fast compressor
// - read(): 8 µs per 64 KiB from the page cache; a cold 1 MiB read also waits about 600 µs on
//   the SSD (readahead turns it into a few large device reads)
// - first touch of a fresh 1 MiB buffer: 256 minor page faults of about 0.5 µs
// - write() of one 100-byte line: about 1.5 µs; one write() of the 1 MiB batch: about 160 µs
// - fsync(): about 1 ms waiting for the SSD's flush (drives with power-loss protection are faster)
// - send to the collector: 4 send() calls of 15 µs, then about 500 µs for the reply in the same
//   data centre
// - a context switch: about 3 µs. A step that blocks costs two (off the CPU and back on).
// - a CPU-bound neighbour on the same core: the scheduler gives each about 3 ms slices. The
//   shipper is preempted after 3 ms of CPU and waits 3 ms; when it wakes from a device wait it is
//   owed CPU and runs at once.
//
// Plain state + pure functions, so it can be tested without a browser.

export type Cls = "user" | "syscall" | "fault" | "switch" | "cpuwait" | "device";
export const CLASSES: Cls[] = ["user", "syscall", "fault", "switch", "cpuwait", "device"];
export const CLASS_LABEL: Record<Cls, string> = {
  user: "your code",
  syscall: "system calls",
  fault: "page faults",
  switch: "context switches",
  cpuwait: "waiting for the CPU",
  device: "waiting on disk or network",
};

export const LINES = 10_000;
export const SLICE = 3_000; // µs of CPU before a CPU-bound neighbour gets its turn
export const SWITCH = 3; // µs per context switch
export const PARSE_PER_LINE = 1; // µs
export const CLOCK_READ = 0.02; // µs, vDSO
export const COMPRESS = 2_000; // µs for 1 MiB
export const READ_CALLS = 16; // 64 KiB reads of 1 MiB
export const READ_CALL = 8; // µs each from the page cache
export const COLD_READ_WAIT = 600; // µs on the SSD
export const FAULTS = 256; // 4 KiB pages in 1 MiB
export const FAULT = 0.5; // µs
export const LINE_WRITE = 1.5; // µs per 100-byte write()
export const BATCH_WRITE = 160; // µs for one 1 MiB write()
export const FSYNC_CALL = 2; // µs of kernel work before the wait
export const FSYNC_WAIT = 1_000; // µs
export const SEND_CALLS = 4;
export const SEND_CALL = 15; // µs
export const NET_WAIT = 500; // µs

export interface Config {
  /** false: one write() per line. true: build the batch in memory and write it once. */
  batched: boolean;
  /** false: the log is read cold from the SSD. true: read again, so it is in the page cache. */
  cached: boolean;
  /** A CPU-bound process shares the core. */
  neighbour: boolean;
}

type Op =
  | { kind: "cpu"; cls: "user" | "syscall" | "fault"; us: number; calls?: number; faults?: number }
  | { kind: "wait"; us: number };

export interface StepDef { id: string; title: string; code: string; asksKernel: boolean; why: string }

export const STEPS: StepDef[] = [
  { id: "read", title: "Read 1 MiB of new lines from app.log", code: "readNewLines(app)", asksKernel: true, why: "read() is a system call. The kernel copies from the page cache, and on a cold read waits for the SSD first." },
  { id: "buffer", title: "Grow a 1 MiB batch buffer", code: "batch = append(batch, …)", asksKernel: true, why: "No system call, but the first touch of each new 4 KiB page faults into the kernel, which maps a zeroed page." },
  { id: "redact", title: "Parse and redact 10,000 lines", code: "redact(line)", asksKernel: false, why: "Plain code on data already in your memory. The kernel is not involved at all." },
  { id: "clock", title: "Stamp each line with the time", code: "time.Now()", asksKernel: false, why: "Reading the clock looks like a kernel service, but it runs in the vDSO: kernel-provided code in your process, no trap." },
  { id: "spool", title: "Append the lines to spool.log", code: "spool.Write(rec)", asksKernel: true, why: "write() is a system call: one trip into the kernel per call, whatever its size." },
  { id: "compress", title: "Compress the batch", code: "compress(batch)", asksKernel: false, why: "Pure computation on memory you own." },
  { id: "fsync", title: "fsync spool.log", code: "spool.Sync()", asksKernel: true, why: "fsync asks the kernel to push dirty pages to the SSD and wait for the flush. The process sleeps meanwhile." },
  { id: "send", title: "Send to the collector, wait for its reply", code: "c.Send(…)", asksKernel: true, why: "Sockets belong to the kernel. send() is a system call, and the reply arrives through a network interrupt." },
];

function opsFor(id: string, c: Config): Op[] {
  switch (id) {
    case "read": {
      const ops: Op[] = [{ kind: "cpu", cls: "syscall", us: READ_CALL, calls: 1 }];
      if (!c.cached) ops.push({ kind: "wait", us: COLD_READ_WAIT });
      ops.push({ kind: "cpu", cls: "syscall", us: READ_CALL * (READ_CALLS - 1), calls: READ_CALLS - 1 });
      return ops;
    }
    case "buffer": return [{ kind: "cpu", cls: "fault", us: FAULT * FAULTS, faults: FAULTS }];
    case "redact": return [{ kind: "cpu", cls: "user", us: PARSE_PER_LINE * LINES }];
    case "clock": return [{ kind: "cpu", cls: "user", us: CLOCK_READ * LINES }];
    case "spool": return c.batched
      ? [{ kind: "cpu", cls: "syscall", us: BATCH_WRITE, calls: 1 }]
      : [{ kind: "cpu", cls: "syscall", us: LINE_WRITE * LINES, calls: LINES }];
    case "compress": return [{ kind: "cpu", cls: "user", us: COMPRESS }];
    case "fsync": return [{ kind: "cpu", cls: "syscall", us: FSYNC_CALL, calls: 1 }, { kind: "wait", us: FSYNC_WAIT }];
    case "send": return [{ kind: "cpu", cls: "syscall", us: SEND_CALL * SEND_CALLS, calls: SEND_CALLS }, { kind: "wait", us: NET_WAIT }];
  }
  return [];
}

export type ByClass = Record<Cls, number>;
const zero = (): ByClass => ({ user: 0, syscall: 0, fault: 0, switch: 0, cpuwait: 0, device: 0 });

export interface StepResult {
  id: string;
  us: ByClass;
  total: number;
  calls: number;
  faults: number;
  switches: number;
  /** The class that took most of this step's time. */
  main: Cls;
}

export interface RunResult {
  config: Config;
  steps: StepResult[];
  us: ByClass;
  total: number;
  calls: number;
  faults: number;
  switches: number;
  /** Share of the batch's time that was not the shipper's own code. */
  osShare: number;
}

/** Runs one batch. Pure and deterministic. */
export function simulate(c: Config): RunResult {
  let budget = 0; // CPU used since the shipper last got the core
  const steps: StepResult[] = STEPS.map((def) => {
    const us = zero();
    let calls = 0, faults = 0, switches = 0;
    for (const op of opsFor(def.id, c)) {
      if (op.kind === "wait") {
        us.device += op.us;
        us.switch += 2 * SWITCH; // off the CPU while it waits, back on when the device answers
        switches += 2;
        budget = 0; // woken tasks are owed CPU and run at once
        continue;
      }
      calls += op.calls ?? 0;
      faults += op.faults ?? 0;
      let left = op.us;
      while (left > 1e-9) {
        if (c.neighbour && budget >= SLICE) {
          // The timer preempts the shipper; the neighbour runs a whole slice.
          us.switch += 2 * SWITCH;
          us.cpuwait += SLICE;
          switches += 2;
          budget = 0;
        }
        const run = c.neighbour ? Math.min(left, SLICE - budget) : left;
        us[op.cls] += run;
        budget += run;
        left -= run;
      }
    }
    const total = CLASSES.reduce((a, k) => a + us[k], 0);
    const main = CLASSES.reduce((a, k) => (us[k] > us[a] ? k : a), "user" as Cls);
    return { id: def.id, us, total, calls, faults, switches, main };
  });
  const us = zero();
  for (const s of steps) for (const k of CLASSES) us[k] += s.us[k];
  const total = CLASSES.reduce((a, k) => a + us[k], 0);
  return {
    config: { ...c },
    steps,
    us,
    total,
    calls: steps.reduce((a, s) => a + s.calls, 0),
    faults: steps.reduce((a, s) => a + s.faults, 0),
    switches: steps.reduce((a, s) => a + s.switches, 0),
    osShare: (total - us.user) / total,
  };
}

/* ---------------- the cost model: one operation of each kind ---------------- */

export interface UnitCost { what: string; us: number; cls: Cls | "none"; note: string }
export const UNIT_COSTS: UnitCost[] = [
  { what: "A plain instruction", us: 0.0003, cls: "user", note: "a fraction of a nanosecond; several retire per cycle" },
  { what: "A function call", us: 0.001, cls: "user", note: "about a nanosecond" },
  { what: "Clock read in the vDSO", us: 0.02, cls: "user", note: "tens of ns, no trap" },
  { what: "An empty system call", us: 0.1, cls: "syscall", note: "~100 ns; several times more with KPTI" },
  { what: "A minor page fault", us: 0.5, cls: "fault", note: "under a microsecond to map a zeroed page" },
  { what: "A context switch", us: 3, cls: "switch", note: "a few µs, more once cold caches count" },
  { what: "A 4 KiB read from an NVMe SSD", us: 100, cls: "device", note: "tens to a hundred µs" },
  { what: "A round trip in one data centre", us: 500, cls: "device", note: "hundreds of µs" },
  { what: "fsync on an SSD", us: 1_000, cls: "device", note: "about a ms; less with power-loss protection" },
  { what: "One scheduler time slice", us: 3_000, cls: "cpuwait", note: "a few ms" },
  { what: "A seek on a spinning disk", us: 8_000, cls: "device", note: "several ms" },
];

/** Position of a duration on the log scale used by every bar: 10 ns .. 100 ms. */
export const LOG_MIN = 0.01, LOG_MAX = 100_000;
export function logPos(us: number): number {
  if (us <= LOG_MIN) return 0;
  return Math.min(1, (Math.log10(us) - Math.log10(LOG_MIN)) / (Math.log10(LOG_MAX) - Math.log10(LOG_MIN)));
}

export function fmtUs(us: number): string {
  if (us < 0.001) return `${(us * 1000).toFixed(1)} ns`;
  if (us < 1) return `${Math.round(us * 1000)} ns`;
  if (us < 1000) return `${us < 10 ? us.toFixed(1) : Math.round(us)} µs`;
  return `${(us / 1000).toFixed(us < 10_000 ? 2 : 1)} ms`;
}

/* ---------------- state + step ---------------- */

export type Mark = "user" | "kernel";
export type Share = "small" | "third" | "most";
export const SHARE_ANSWER = (share: number): Share => (share < 0.15 ? "small" : share < 0.5 ? "third" : "most");

export interface State {
  config: Config;
  /** The reader's per-step guess: does this step need the kernel? */
  marks: Record<string, Mark | null>;
  guess: Share | null;
  last: RunResult | null;
  runs: RunResult[];
}

export type Action =
  | { type: "toggle"; key: keyof Config }
  | { type: "mark"; id: string; mark: Mark }
  | { type: "guess"; guess: Share }
  | { type: "run" }
  | { type: "reset" };

export const DEFAULT_CONFIG: Config = { batched: false, cached: false, neighbour: false };

export function init(): State {
  return {
    config: { ...DEFAULT_CONFIG },
    marks: Object.fromEntries(STEPS.map((s) => [s.id, null])),
    guess: null,
    last: null,
    runs: [],
  };
}

export const configKey = (c: Config) => `${+c.batched}${+c.cached}${+c.neighbour}`;
const isDefault = (c: Config) => configKey(c) === configKey(DEFAULT_CONFIG);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "toggle": return { ...s, config: { ...s.config, [a.key]: !s.config[a.key] }, last: null };
    case "mark": return s.runs.length ? s : { ...s, marks: { ...s.marks, [a.id]: a.mark } };
    case "guess": return s.runs.some((r) => isDefault(r.config)) ? s : { ...s, guess: a.guess };
    case "run": {
      const r = simulate(s.config);
      const runs = [...s.runs.filter((x) => configKey(x.config) !== configKey(r.config)), r].slice(-8);
      return { ...s, last: r, runs };
    }
  }
}

/** How many steps the reader classified correctly (null if they marked none). */
export function score(marks: Record<string, Mark | null>): { right: number; marked: number } | null {
  const marked = STEPS.filter((d) => marks[d.id] != null);
  if (!marked.length) return null;
  return { right: marked.filter((d) => (marks[d.id] === "kernel") === d.asksKernel).length, marked: marked.length };
}

/** The reader's own numbers for the closing sentence. */
export function summary(runs: RunResult[], last: RunResult) {
  const biggest = last.steps.reduce((a, b) => (b.total > a.total ? b : a));
  const first = runs[0];
  const fastest = runs.reduce((a, b) => (b.total < a.total ? b : a));
  const slowest = runs.reduce((a, b) => (b.total > a.total ? b : a));
  return {
    biggest,
    biggestTitle: STEPS.find((d) => d.id === biggest.id)!.title,
    kernelUs: last.us.syscall + last.us.fault + last.us.switch,
    waitUs: last.us.device + last.us.cpuwait,
    first,
    fastest,
    slowest,
  };
}
