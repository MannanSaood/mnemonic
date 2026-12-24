// Executors playground: eight uploads on a thread pool, some of which fail.
//
// Purpose. After this, the reader can answer: "An upload failed in a worker thread. Who found out?"
// A worker stores the exception in the future and carries on. It is raised again when somebody asks
// that future for its result, so the way you collect results decides what your code knows.
//
// The rules follow CPython's concurrent.futures: work items run in submit order on the next free
// worker; map() yields in input order, and when one result raises, the iterator ends and cancels
// what has not started; leaving the with block waits for everything that runs. The outcomes were
// compared with CPython 3.13. One detail is a race there: whether the worker that ends at the moment
// map() raises still takes its next item. In this model it does.
//
// Plain state + a pure step function, so it can be tested without a browser.

/** Upload time in ms per invoice. Invented, but fixed, so that runs can be compared. */
export const TIMES = [120, 200, 90, 160, 240, 110, 180, 140];
export const WORKERS = { min: 1, max: 4, start: 3 };

/** submit: the futures are thrown away. map: a loop over pool.map. each: as_completed with a try around result(). */
export type Collect = "submit" | "map" | "each";
export const COLLECTS: Collect[] = ["submit", "map", "each"];

export interface Config { collect: Collect; workers: number; fails: number[] }

/** What really happened to an invoice. */
export type Fate = "stored" | "failed" | "cancelled";
/** What the calling code has been told about it. */
export type Known = "stored" | "failed" | "nothing";

export interface Task { id: number; worker: number | null; start: number; end: number; fate: Fate; known: Known; heardAt: number | null }

export interface Outcome {
  tasks: Task[];
  /** when the with block is left */
  end: number;
  /** the exception that leaves archive(), by invoice id */
  raised: number | null;
  /** the last log line, or null if it is never reached */
  log: string | null;
  stored: number; failed: number; cancelled: number;
  /** failures that the calling code was never told about */
  unheard: number[];
}

export function outcome(c: Config): Outcome {
  const failing = (id: number) => c.fails.includes(id);
  const free = Array.from({ length: c.workers }, () => 0);
  const tasks: Task[] = TIMES.map((ms, i) => {
    const worker = free.indexOf(Math.min(...free));
    const start = free[worker];
    free[worker] = start + ms;
    return { id: i + 1, worker, start, end: start + ms, fate: failing(i + 1) ? "failed" : "stored", known: "nothing", heardAt: null };
  });

  let raised: number | null = null;
  if (c.collect === "each") for (const t of tasks) { t.known = t.fate as Known; t.heardAt = t.end; }
  if (c.collect === "map") {
    let now = 0;
    for (const t of tasks) {
      now = Math.max(now, t.end); // results come in input order, so an early one may wait for a slow one
      t.known = t.fate as Known;
      t.heardAt = now;
      if (t.fate === "failed") { raised = t.id; break; }
    }
    // > and not >=: the worker that has just finished wins the race for its next item.
    if (raised !== null) for (const t of tasks) if (t.start > now) { t.fate = "cancelled"; t.worker = null; }
  }

  const count = (f: Fate) => tasks.filter((t) => t.fate === f).length;
  const stored = count("stored"), failed = count("failed"), n = TIMES.length;
  return {
    tasks, raised, stored, failed, cancelled: count("cancelled"),
    end: Math.max(...tasks.filter((t) => t.worker !== null).map((t) => t.end)),
    log: raised !== null ? null : c.collect === "each" ? `archived ${stored} of ${n} invoices` : `archived ${n} invoices`,
    unheard: tasks.filter((t) => t.fate === "failed" && t.known !== "failed").map((t) => t.id),
  };
}

export const SOURCE: Record<Collect, string[]> = {
  submit: [
    "with ThreadPoolExecutor(WORKERS) as pool:",
    "    for invoice in invoices:",
    "        pool.submit(upload, invoice)",
    'log.info("archived %d invoices", len(invoices))',
  ],
  map: [
    "with ThreadPoolExecutor(WORKERS) as pool:",
    "    for _ in pool.map(upload, invoices):",
    "        pass",
    'log.info("archived %d invoices", len(invoices))',
  ],
  each: [
    "with ThreadPoolExecutor(WORKERS) as pool:",
    "    futures = {pool.submit(upload, i): i for i in invoices}",
    "    for future in as_completed(futures):",
    "        try:",
    "            future.result()",
    "        except StorageError:",
    "            failed.append(futures[future])",
    'log.info("archived %d of %d invoices", ...)',
  ],
};
export const source = (c: Config) => SOURCE[c.collect].map((l) => l.replace("WORKERS", String(c.workers)));

/* ---------------- state ---------------- */

export interface Run { config: Config; outcome: Outcome }
export type Guess = "raises" | "seven" | "eight";

export interface Challenge { id: string; text: string; met: (runs: Run[]) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: "lie", text: 'Lose two or more invoices and still get the log line "archived 8 invoices".', met: (rs) => rs.some((r) => r.config.collect === "submit" && r.outcome.failed >= 2) },
  { id: "second", text: "Use pool.map and find a failure that map does not tell you about.", met: (rs) => rs.some((r) => r.config.collect === "map" && r.outcome.unheard.length > 0) },
  { id: "never", text: "Use pool.map so that some invoices are not even tried.", met: (rs) => rs.some((r) => r.config.collect === "map" && r.outcome.cancelled > 0) },
  { id: "all", text: "Break two or more invoices and hear about each of them.", met: (rs) => rs.some((r) => r.outcome.failed >= 2 && r.outcome.unheard.length === 0) },
];

export interface State { config: Config; guess: Guess | null; last: Run | null; runs: Run[] }
export type Action =
  | { type: "collect"; collect: Collect }
  | { type: "workers"; workers: number }
  | { type: "toggle"; id: number }
  | { type: "guess"; guess: Guess }
  | { type: "run" }
  | { type: "reset" };

export function init(): State {
  return { config: { collect: "submit", workers: WORKERS.start, fails: [3] }, guess: null, last: null, runs: [] };
}

/** The question is about a failure and submit(). */
export const revealed = (st: State) => st.runs.some((r) => r.config.collect === "submit" && r.outcome.failed > 0);

export function step(st: State, a: Action): State {
  const set = (c: Partial<Config>): State => ({ ...st, last: null, config: { ...st.config, ...c } });
  switch (a.type) {
    case "reset": return init();
    case "collect": return set({ collect: a.collect });
    case "workers": return set({ workers: Math.max(WORKERS.min, Math.min(WORKERS.max, Math.round(a.workers))) });
    case "toggle": {
      if (a.id < 1 || a.id > TIMES.length) return st;
      const f = st.config.fails;
      return set({ fails: f.includes(a.id) ? f.filter((x) => x !== a.id) : [...f, a.id].sort((x, y) => x - y) });
    }
    case "guess": return st.guess || revealed(st) ? st : { ...st, guess: a.guess };
    case "run": {
      const r: Run = { config: st.config, outcome: outcome(st.config) };
      return { ...st, last: r, runs: [...st.runs, r] };
    }
  }
}
