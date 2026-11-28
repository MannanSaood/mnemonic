// USE board: investigate a slow API on a simulated host, one check at a time.
//
// After this, the reader can answer: "Why does walking every resource and asking errors,
// utilisation and saturation find a bottleneck that staring at the CPU dashboard never finds?"
// Core insight: the dashboards you already have light up one resource. The bottleneck is often
// elsewhere (a disk queue, a full connection pool, a lock), at a modest CPU number. A short,
// fixed checklist over every resource costs a known number of checks and always reaches it,
// and high utilisation alone is not a verdict: saturation or errors confirm it.
//
// The model is a set of hand-made incidents. Each gives every resource three readings (errors,
// utilisation, saturation) with the Linux tool or app metric that produced it, and a status:
// "ok", "busy" (high but harmless, a red herring) or "bad". Checks cost minutes. The reader
// predicts the culprit, checks cells in any order and blames a resource; a wrong blame is a fix
// that does not help and costs time. Two scripted investigators run on the same incident for
// comparison: the streetlight path (CPU dashboards, then a bigger machine) and the USE
// checklist (every resource in order, errors first, stop at the first saturated or failing one).

export type ResourceId = "cpu" | "memory" | "disk" | "network" | "pool" | "lock";
export type Metric = "E" | "U" | "S";
export type Status = "ok" | "busy" | "bad";

export const RESOURCES: { id: ResourceId; name: string; kind: "hardware" | "software" }[] = [
  { id: "cpu", name: "CPU", kind: "hardware" },
  { id: "memory", name: "Memory", kind: "hardware" },
  { id: "disk", name: "Disk", kind: "hardware" },
  { id: "network", name: "Network", kind: "hardware" },
  { id: "pool", name: "DB pool", kind: "software" },
  { id: "lock", name: "Cache lock", kind: "software" },
];
export const METRICS: Metric[] = ["E", "U", "S"];
export const METRIC_NAME: Record<Metric, string> = { E: "Errors", U: "Utilisation", S: "Saturation" };

/** Minutes each kind of check takes. Error counters are the quickest to read (Gregg checks them first). */
export const COST: Record<Metric, number> = { E: 1, U: 2, S: 2 };
/** A fix aimed at the wrong resource: ship it, wait for the graphs, roll it back. */
export const WRONG_FIX_MIN = 15;
/** The streetlight path's big move: move to a machine with twice the CPUs and wait for traffic. */
export const RESIZE_MIN = 20;

/** Which tool answers each question by default. An incident can override the reading's text, not the tool. */
export const TOOLS: Record<ResourceId, Record<Metric, string>> = {
  cpu: { E: "dmesg: machine check", U: "mpstat -P ALL 1", S: "vmstat 1: r · /proc/pressure/cpu" },
  memory: { E: "dmesg: oom-kill", U: "free -m: available", S: "vmstat 1: si so · /proc/pressure/memory" },
  disk: { E: "dmesg: I/O error", U: "iostat -xz 1: %util", S: "iostat -xz 1: aqu-sz · /proc/pressure/io" },
  network: { E: "ip -s link: errors", U: "sar -n DEV 1", S: "nstat: TcpRetransSegs" },
  pool: { E: "app: pool timeouts", U: "app: in use / max", S: "app: waiting, wait time" },
  lock: { E: "app: lock errors", U: "app: time held", S: "mutex profile: wait time" },
};

export interface Reading { text: string; status: Status }
export interface Incident {
  id: string;
  title: string;
  symptom: string;
  culprit: ResourceId;
  readings: Record<ResourceId, Record<Metric, Reading>>;
  /** Why the culprit causes the symptom, in one or two sentences. */
  why: string;
}

const ok = (text: string): Reading => ({ text, status: "ok" });
const busy = (text: string): Reading => ({ text, status: "busy" });
const bad = (text: string): Reading => ({ text, status: "bad" });

/** A quiet host; each incident overrides what differs. */
const calm = (): Record<ResourceId, Record<Metric, Reading>> => ({
  cpu: { E: ok("0 events"), U: ok("38%, busiest CPU 46%"), S: ok("r 2 on 8 CPUs · some 0.3%") },
  memory: { E: ok("0 OOM kills"), U: ok("61% used · 12 GB available"), S: ok("si 0 so 0 · some 0.0%") },
  disk: { E: ok("0 errors"), U: ok("%util 9%"), S: ok("aqu-sz 0.1 · w_await 0.9 ms") },
  network: { E: ok("0 rx/tx errors"), U: ok("280 Mb/s of 10 Gb/s"), S: ok("retrans 0.01% · 0 drops") },
  pool: { E: ok("0 timeouts"), U: ok("9 of 20 in use"), S: ok("0 waiting") },
  lock: { E: ok("0"), U: ok("held 3% of the time"), S: ok("mean wait 0.02 ms") },
});

type Patch = Partial<Record<ResourceId, Partial<Record<Metric, Reading>>>>;
const host = (patch: Patch) => {
  const r = calm();
  for (const id of Object.keys(patch) as ResourceId[]) r[id] = { ...r[id], ...patch[id] };
  return r;
};

export const INCIDENTS: Incident[] = [
  {
    id: "pool",
    title: "The audit insert",
    symptom: "p99 of POST /orders went from 120 ms to 900 ms after the 20:40 deploy, which added an audit insert to every order. The CPU dashboard says 60%.",
    culprit: "pool",
    readings: host({
      cpu: { U: busy("60%, busiest CPU 71%"), S: ok("r 3 on 8 CPUs · some 0.4%") },
      memory: { U: busy("88% used, mostly page cache · 11 GB available") },
      disk: { U: ok("%util 14%"), S: ok("aqu-sz 0.2 · w_await 1.1 ms") },
      pool: { E: bad("312 timeouts in 10 min"), U: bad("20 of 20 in use"), S: bad("140 waiting · mean wait 480 ms") },
    }),
    why: "Each order now holds a connection for about 55 ms instead of 25 ms. At 400 orders a second Little's law needs 22 connections and the pool has 20, so requests queue for a connection. Waiting threads use no CPU, which is why the CPU graph looks calm.",
  },
  {
    id: "disk",
    title: "Debug logging left on",
    symptom: "p99 of GET /orders doubled to 300 ms after a config change at 14:10. The CPU dashboard shows 65% busy.",
    culprit: "disk",
    readings: host({
      cpu: { U: busy("65%: 35% user+sys, 30% iowait"), S: ok("r 2 on 8 CPUs · some 0.5%") },
      disk: { U: bad("%util 99%"), S: bad("aqu-sz 18 · w_await 42 ms · io some 38%") },
      network: { U: busy("6.1 Gb/s of 10 Gb/s") },
    }),
    why: "The change turned on debug logging, written synchronously on every request. The disk is busy 99% of the time with 18 requests queued, so each write waits about 40 ms. The 30% iowait on the CPU graph is idle time spent waiting for that disk, not CPU work.",
  },
  {
    id: "lock",
    title: "One lock for the price cache",
    symptom: "p99 of GET /quote went from 80 ms to 400 ms after a deploy that added an in-process price cache. The CPU dashboard says 40%.",
    culprit: "lock",
    readings: host({
      cpu: { U: ok("40%, busiest CPU 52%") },
      network: { U: busy("6.8 Gb/s of 10 Gb/s"), S: ok("retrans 0.02% · 0 drops") },
      memory: { U: busy("84% used, mostly page cache · 14 GB available") },
      lock: { U: bad("held 97% of the time"), S: bad("60 waiting · mean wait 31 ms") },
    }),
    why: "Every quote takes the same mutex to read the cache, and the refresh holds it while it reloads. Requests queue on the lock one at a time. The hardware is mostly idle because a thread blocked on a lock does not use CPU, and locks rarely count errors, so only saturation shows it.",
  },
  {
    id: "memory",
    title: "A bigger in-process cache",
    symptom: "p99 tripled on every endpoint after the cache size was raised at 09:30. The CPU dashboard shows 75%, much of it system time.",
    culprit: "memory",
    readings: host({
      cpu: { U: busy("75%: 31% sys"), S: busy("r 6 on 8 CPUs · some 4%") },
      memory: { E: ok("0 OOM kills so far"), U: bad("97% used · 300 MB available"), S: bad("so 42 MB/s · memory some 24%") },
      disk: { U: busy("%util 61%, swap traffic"), S: busy("aqu-sz 1.4 · r_await 6 ms") },
    }),
    why: "The cache no longer fits in RAM, so the kernel reclaims pages and swaps them out, and requests stall on page faults. The extra system CPU time and the disk traffic are side effects of the memory saturation, not separate problems.",
  },
  {
    id: "network",
    title: "A bad cable",
    symptom: "p99 of calls to the payment provider rose from 200 ms to 1.4 s, on one host only. The CPU dashboard says 30%.",
    culprit: "network",
    readings: host({
      cpu: { U: ok("30%, busiest CPU 41%") },
      memory: { U: busy("86% used, mostly page cache · 12 GB available") },
      network: { E: bad("rx errors +4,100/min (CRC)"), U: ok("1.2 Gb/s of 10 Gb/s"), S: bad("retrans 4.2%") },
    }),
    why: "The NIC is receiving corrupted frames and dropping them. TCP retransmits each lost segment after a timeout of at least 200 ms on Linux, which lands straight in the tail. The error counter shows it in a one-minute check.",
  },
  {
    id: "cpu",
    title: "A regex that backtracks",
    symptom: "p99 of POST /signup doubled after a deploy that added input validation. The CPU dashboard says 97%.",
    culprit: "cpu",
    readings: host({
      cpu: { U: bad("97%, every CPU above 94%"), S: bad("r 22 on 8 CPUs · cpu some 64%") },
      pool: { U: busy("16 of 20 in use") },
    }),
    why: "The new validation regex backtracks on long inputs and burns CPU. Twenty-two threads are runnable on eight CPUs, so requests wait for a turn. When the problem is under the streetlight, the streetlight finds it, and the checklist gets there just as fast.",
  },
];

export type CellId = `${ResourceId}.${Metric}`;
export const cell = (r: ResourceId, m: Metric): CellId => `${r}.${m}`;
export const parseCell = (c: CellId) => c.split(".") as [ResourceId, Metric];

/** A step in a scripted path, for display: a check, or an action that costs time. */
export interface PathStep { kind: "check" | "fix"; cell?: CellId; text: string; status: Status; minutes: number }
export interface PathResult { steps: PathStep[]; checks: number; minutes: number; found: boolean; blamed: ResourceId | null }

/** The USE checklist: every resource in order; errors, then utilisation, then saturation. */
export const USE_ORDER: CellId[] = RESOURCES.flatMap((r) => METRICS.map((m) => cell(r.id, m)));

/** Walk the checklist and stop after the first resource with a bad reading. */
export function usePath(inc: Incident): PathResult {
  const steps: PathStep[] = [];
  let minutes = 0;
  for (const r of RESOURCES) {
    let flagged = false;
    for (const m of METRICS) {
      const rd = inc.readings[r.id][m];
      minutes += COST[m];
      steps.push({ kind: "check", cell: cell(r.id, m), text: `${r.name} ${m}: ${rd.text}`, status: rd.status, minutes: COST[m] });
      if (rd.status === "bad") flagged = true;
    }
    if (flagged) return { steps, checks: steps.length, minutes, found: r.id === inc.culprit, blamed: r.id };
  }
  return { steps, checks: steps.length, minutes, found: false, blamed: null };
}

/** The streetlight path: read the CPU dashboards; if they look bad, blame CPU; if not, resize anyway. */
export function streetlightPath(inc: Incident): PathResult {
  const steps: PathStep[] = [];
  let minutes = 0;
  const look = (m: Metric) => {
    const rd = inc.readings.cpu[m];
    minutes += COST[m];
    steps.push({ kind: "check", cell: cell("cpu", m), text: `CPU ${m}: ${rd.text}`, status: rd.status, minutes: COST[m] });
    return rd;
  };
  const u = look("U"), s = look("S");
  if (u.status === "bad" || s.status === "bad") {
    return { steps, checks: 2, minutes, found: inc.culprit === "cpu", blamed: "cpu" };
  }
  minutes += RESIZE_MIN;
  steps.push({ kind: "fix", text: "Move to 16 CPUs and wait: p99 unchanged", status: "bad", minutes: RESIZE_MIN });
  minutes += COST.U;
  steps.push({ kind: "check", cell: cell("cpu", "U"), text: "CPU U: lower, and p99 still high", status: "busy", minutes: COST.U });
  return { steps, checks: 3, minutes, found: false, blamed: null };
}

// ------------------------------------------------------------------- reader's investigation

export interface Finished {
  incident: string;
  culprit: ResourceId;
  guess: ResourceId | null;
  checks: number;
  minutes: number;
  wrongFixes: number;
}

export interface State {
  incident: number;
  guess: ResourceId | null;
  checked: CellId[];
  blamed: ResourceId[];
  minutes: number;
  solved: boolean;
  /** Highlight the next cell in USE order. */
  guide: boolean;
  history: Finished[];
  done: string[];
  /** The latest thing the reader did, for the status line. */
  last: { kind: "check"; cell: CellId } | { kind: "fix"; resource: ResourceId } | null;
}

export type Action =
  | { type: "guess"; value: ResourceId }
  | { type: "check"; cell: CellId }
  | { type: "blame"; resource: ResourceId }
  | { type: "incident"; index: number }
  | { type: "guide"; on: boolean }
  | { type: "reset" };

export const CHALLENGES = [
  { id: "clean", text: "Solve an incident with no wrong fix." },
  { id: "herring", text: "Solve an incident where the CPU graph looks busy but CPU is not the cause." },
  { id: "software", text: "Find a bottleneck in a software resource: the pool or the lock." },
  { id: "beat", text: "Solve an incident in fewer minutes than the USE checklist, without a wrong fix." },
] as const;

export const init = (): State => ({
  incident: 0, guess: null, checked: [], blamed: [], minutes: 0, solved: false, guide: false, history: [], done: [], last: null,
});

export const incidentOf = (s: State) => INCIDENTS[s.incident];

/** The next cell the USE checklist would read that the reader has not checked yet. */
export const nextUseCell = (s: State): CellId | null => USE_ORDER.find((c) => !s.checked.includes(c)) ?? null;

function earned(s: State, f: Finished): string[] {
  const inc = INCIDENTS.find((i) => i.id === f.incident)!;
  const got: string[] = [];
  if (f.wrongFixes === 0) got.push("clean");
  if (inc.culprit !== "cpu" && inc.readings.cpu.U.status === "busy") got.push("herring");
  if (inc.culprit === "pool" || inc.culprit === "lock") got.push("software");
  if (f.wrongFixes === 0 && f.minutes < usePath(inc).minutes) got.push("beat");
  return CHALLENGES.map((c) => c.id as string).filter((id) => s.done.includes(id) || got.includes(id));
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset":
      return init();
    case "guess":
      if (s.solved || (s.guess !== null && s.checked.length + s.blamed.length > 0)) return s;
      return { ...s, guess: a.value };
    case "guide":
      return { ...s, guide: a.on };
    case "incident": {
      const index = ((a.index % INCIDENTS.length) + INCIDENTS.length) % INCIDENTS.length;
      return { ...s, incident: index, guess: null, checked: [], blamed: [], minutes: 0, solved: false, last: null };
    }
    case "check": {
      if (s.guess === null || s.solved || s.checked.includes(a.cell)) return s;
      const [, m] = parseCell(a.cell);
      return { ...s, checked: [...s.checked, a.cell], minutes: s.minutes + COST[m], last: { kind: "check", cell: a.cell } };
    }
    case "blame": {
      if (s.guess === null || s.solved || s.blamed.includes(a.resource)) return s;
      const inc = incidentOf(s);
      if (a.resource !== inc.culprit) {
        return { ...s, blamed: [...s.blamed, a.resource], minutes: s.minutes + WRONG_FIX_MIN, last: { kind: "fix", resource: a.resource } };
      }
      const f: Finished = {
        incident: inc.id, culprit: inc.culprit, guess: s.guess, checks: s.checked.length, minutes: s.minutes, wrongFixes: s.blamed.length,
      };
      const next = { ...s, solved: true, last: { kind: "fix" as const, resource: a.resource }, history: [f, ...s.history.filter((h) => h.incident !== inc.id)] };
      return { ...next, done: earned(next, f) };
    }
  }
}

export const nameOf = (r: ResourceId) => RESOURCES.find((x) => x.id === r)!.name;

/** The closing sentence: the reader's numbers against both scripted paths. */
export function summary(s: State): string | null {
  if (!s.solved) return null;
  const inc = incidentOf(s);
  const use = usePath(inc), street = streetlightPath(inc);
  const fixes = s.blamed.length;
  const you = `You found the ${nameOf(inc.culprit)} in ${s.checked.length} check${s.checked.length === 1 ? "" : "s"} and ${s.minutes} minutes` +
    (fixes ? `, after ${fixes} wrong fix${fixes === 1 ? "" : "es"}` : "") + ".";
  const usePart = `The USE checklist takes ${use.checks} checks and ${use.minutes} minutes, every time.`;
  const streetPart = street.found
    ? `The CPU dashboards found it too, in ${street.minutes} minutes: this time the problem was under the streetlight.`
    : `The CPU dashboards spent ${street.minutes} minutes and never looked at the ${nameOf(inc.culprit)}.`;
  return `${you} ${usePart} ${streetPart}`;
}
