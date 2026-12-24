// Profile picker playground: four incidents in one quote service. Each request is a row of
// segments: running, waiting for a lock, a channel, the network or a CPU. Every profile is a
// filter over that row. The reader opens profiles, sees which part of the request each one
// recorded, and then ships a fix.
//
// Purpose. After this, the reader can answer: "The request takes 420 ms and the CPU profile
// explains 14 of them. Which view do I open next?" A CPU profile holds running time only. The
// rest is waiting, and each kind of waiting has its own view.
//
// What each view records was checked against a real program on go1.25.1 and the runtime/pprof
// documentation. The latencies are made up. Plain state + pure functions.

export type Kind = "run" | "lock" | "chan" | "net" | "cpuq";
export type View = "cpu" | "block" | "mutex" | "trace";
export const VIEWS: View[] = ["cpu", "block", "mutex", "trace"];
/** A stretch of one request. `holder` is the code that kept the lock. */
export interface Seg { kind: Kind; ms: number; fn: string; holder?: string }
export interface Fix { label: string; to: number[]; why: string }
export interface Incident { id: string; name: string; symptom: string; cpu: number; segs: Seg[]; fixes: Fix[] }

/** A request at or under this is healthy again. */
export const TARGET = 120;

export const INCIDENTS: Incident[] = [
  {
    id: "lock", name: "Quotes", symptom: "Since the last release some quotes take 420 ms. They used to take 40.", cpu: 4,
    segs: [
      { kind: "run", ms: 8, fn: "json.Unmarshal" },
      { kind: "lock", ms: 380, fn: "Rates.Get", holder: "Rates.refresh" },
      { kind: "net", ms: 26, fn: "db.LoadCart" },
      { kind: "run", ms: 6, fn: "json.Marshal" },
    ],
    fixes: [
      { label: "Switch to a faster JSON library", to: [3, 380, 26, 2], why: "JSON was at the top of the CPU profile, and it was 14 ms of the request." },
      { label: "Fetch the rates before taking the lock", to: [8, 1, 26, 6], why: "Rates.refresh held the lock during a network call, and every quote queued behind it." },
      { label: "Run twice as many pods", to: [8, 380, 26, 6], why: "Each pod has its own lock and its own refresh, so quotes queue in every pod." },
    ],
  },
  {
    id: "cpu", name: "Discounts", symptom: "All discount requests take 190 ms, and the pods are at their CPU limit.", cpu: 96,
    segs: [
      { kind: "run", ms: 8, fn: "json.Unmarshal" },
      { kind: "cpuq", ms: 24, fn: "runnable" },
      { kind: "run", ms: 150, fn: "regexp.Compile" },
      { kind: "net", ms: 8, fn: "db.LoadRules" },
    ],
    fixes: [
      { label: "Start more goroutines per request", to: [8, 24, 150, 8], why: "The CPUs are full. More goroutines only wait for them." },
      { label: "Compile each rule's pattern once, at startup", to: [8, 2, 4, 8], why: "The same patterns were compiled on every request. The wait for a CPU went away with the work." },
      { label: "Cache the rules from the database", to: [8, 24, 150, 1], why: "That saves 7 ms of waiting. The time went into running." },
    ],
  },
  {
    id: "net", name: "Order history", symptom: "The history page takes 370 ms for customers with many orders.", cpu: 5,
    segs: [
      { kind: "run", ms: 6, fn: "json.Unmarshal" },
      { kind: "net", ms: 352, fn: "db.LoadItems, 44 calls" },
      { kind: "run", ms: 12, fn: "json.Marshal" },
    ],
    fixes: [
      { label: "Replace the mutexes with atomics", to: [6, 352, 12], why: "No request was waiting for a lock." },
      { label: "Raise GOMAXPROCS", to: [6, 352, 12], why: "The CPUs were idle. The request was waiting for the database." },
      { label: "Load all items with one query", to: [6, 14, 12], why: "There were 44 round trips of 8 ms, one after another." },
    ],
  },
  {
    id: "chan", name: "Invoices", symptom: "At month end an invoice takes 510 ms. Each render on its own takes 80.", cpu: 11,
    segs: [
      { kind: "run", ms: 8, fn: "json.Unmarshal" },
      { kind: "chan", ms: 480, fn: "pool.Submit" },
      { kind: "net", ms: 16, fn: "db.LoadInvoice" },
      { kind: "run", ms: 6, fn: "json.Marshal" },
    ],
    fixes: [
      { label: "Give the job channel a larger buffer", to: [8, 480, 16, 6], why: "The request waits for its own invoice. A longer queue does not move faster." },
      { label: "Run 12 render workers in place of 2", to: [8, 80, 16, 6], why: "Requests queued for 2 workers that spend their time on uploads, so there was CPU to spare." },
      { label: "Render with less CPU", to: [8, 474, 16, 6], why: "CPU use was 11%. Rendering was held up by the number of workers." },
    ],
  },
];

export const total = (segs: { ms: number }[]) => segs.reduce((n, s) => n + s.ms, 0);
export const running = (segs: Seg[]) => total(segs.filter((s) => s.kind === "run"));

const SEES: Record<View, Kind[]> = { cpu: ["run"], block: ["lock", "chan"], mutex: ["lock"], trace: ["run", "lock", "chan", "net", "cpuq"] };
export const sees = (v: View, k: Kind) => SEES[v].includes(k);

export interface Row { label: string; ms: number; share: number }
export interface Report { rows: Row[]; covered: number; total: number }

const TRACE_NAME: Record<Kind, string> = { run: "running", lock: "waiting for a lock in", chan: "waiting on a channel in", net: "waiting for the network in", cpuq: "ready, waiting for a CPU" };

/** What a view lists for this request, largest first. Shares are of what the view recorded. */
export function report(inc: Incident, v: View): Report {
  const by = new Map<string, number>();
  for (const s of inc.segs) {
    if (!sees(v, s.kind)) continue;
    const label = v === "mutex" ? `${s.holder}, Unlock` : v === "block" ? `${s.fn}, ${s.kind === "lock" ? "Lock" : "receive"}`
      : v === "cpu" ? s.fn : s.kind === "run" || s.kind === "cpuq" ? TRACE_NAME[s.kind] : `${TRACE_NAME[s.kind]} ${s.fn}`;
    by.set(label, (by.get(label) ?? 0) + s.ms);
  }
  const covered = [...by.values()].reduce((a, b) => a + b, 0);
  const rows = [...by].map(([label, ms]) => ({ label, ms, share: ms / covered })).sort((a, b) => b.ms - a.ms);
  return { rows, covered, total: total(inc.segs) };
}

export const after = (f: Fix) => f.to.reduce((a, b) => a + b, 0);
export const good = (f: Fix) => after(f) <= TARGET;

export type Guess = "all" | "half" | "few";
export const ANSWER: Guess = "few";

export interface Work { opened: View[]; view: View | null; fix: number | null; tries: number }
export interface State { at: number; work: Work[]; guess: Guess | null }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "incident"; at: number }
  | { type: "open"; view: View }
  | { type: "fix"; fix: number }
  | { type: "reset" };

export const init = (): State => ({ at: 0, work: INCIDENTS.map(() => ({ opened: [], view: null, fix: null, tries: 0 })), guess: null });
export const revealed = (s: State) => s.work[0].opened.includes("cpu");
export const solved = (s: State, i: number) => { const f = s.work[i].fix; return f !== null && good(INCIDENTS[i].fixes[f]); };

export function step(s: State, a: Action): State {
  const change = (patch: Partial<Work>): State => ({ ...s, work: s.work.map((w, i) => (i === s.at ? { ...w, ...patch } : w)) });
  const w = s.work[s.at];
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "incident": return { ...s, at: a.at };
    case "open": return change({ view: a.view, opened: w.opened.includes(a.view) ? w.opened : [...w.opened, a.view] });
    case "fix": return w.opened.length === 0 || solved(s, s.at) ? s : change({ fix: a.fix, tries: w.tries + 1 });
    case "reset": return init();
  }
}

/** For the closing sentence: over the solved incidents, how much of the time the CPU profile held. */
export function summary(s: State) {
  const done = INCIDENTS.filter((_, i) => solved(s, i));
  const idx = INCIDENTS.map((_, i) => i).filter((i) => solved(s, i));
  return {
    solved: done.length,
    before: done.reduce((n, i) => n + total(i.segs), 0),
    onCpu: done.reduce((n, i) => n + running(i.segs), 0),
    after: idx.reduce((n, i) => n + after(INCIDENTS[i].fixes[s.work[i].fix!]), 0),
    views: idx.reduce((n, i) => n + s.work[i].opened.length, 0),
    wrong: idx.reduce((n, i) => n + s.work[i].tries - 1, 0),
  };
}
