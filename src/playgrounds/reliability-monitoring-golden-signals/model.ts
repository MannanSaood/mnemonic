// After this, the reader can answer: which of latency, traffic, errors and saturation shows a
// given fault, and which faults stay invisible with the pages I chose?
// Forty minutes of one checkout service. Every latency figure is computed from request samples,
// so the average really does hide the tail.

export const MINUTES = 40;
export const FAULT_AT = 5;
export const BASE_RPS = 200;
export const POOL = 40; // database connections
const SAMPLES = 1000; // requests sampled per minute to get the average and the p99

export type Signal = "latency" | "traffic" | "errors" | "saturation" | "probe";
export const SIGNALS: Signal[] = ["latency", "traffic", "errors", "saturation", "probe"];
export const SIGNAL_NAME: Record<Signal, string> = { latency: "Latency", traffic: "Traffic", errors: "Errors", saturation: "Saturation", probe: "Outside probe" };

export type FaultId = "deploy" | "slow" | "leak" | "edge" | "wrong";
export const FAULTS: { id: FaultId; label: string; what: string; why: string }[] = [
  { id: "deploy", label: "Bad deploy", what: "A release makes 20% of checkouts fail with an instant 500.", why: "Errors jump. The failures take 5 ms, so they pull the average latency down and the latency graph looks better than before." },
  { id: "slow", label: "Slow card provider", what: "2% of checkouts wait an extra second for the card provider.", why: "Every request still succeeds and the average moves by about 20 ms. Only the 99th percentile shows that 1 customer in 50 waits a second longer." },
  { id: "leak", label: "Connection leak", what: "A code path forgets to return one database connection every minute.", why: "Saturation climbs for 20 minutes while everything else is flat. It is the one signal that warns you before customers notice." },
  { id: "edge", label: "Broken route at the edge", what: "A DNS change sends 60% of customers to a dead address.", why: "The requests never arrive, so there is nothing to be slow or to fail. Traffic drops by 60%, and an outside probe fails, because it takes the same road as the customers." },
  { id: "wrong", label: "Wrong answer, 200 OK", what: "Half the checkouts return 200 with an empty order.", why: "Fast, successful and plentiful: all four signals look perfect. Only a check that reads the answer sees it, such as an outside probe that buys something and looks at the order." },
];

export type LatencyAs = "average" | "p99";
export interface Config { pages: Record<Signal, boolean>; latencyAs: LatencyAs }

export interface Minute { t: number; average: number; p99: number; traffic: number; errors: number; saturation: number; probe: number; hurt: number }

export const LIMIT = { average: 250, p99: 500, trafficLow: BASE_RPS / 2, errors: 1, saturation: 80, probe: 40 } as const;
const SLOW_MS = 1000;

/** Request latencies for one minute, before any fault: median 80 ms with a modest tail. */
const BASE_LATENCY = Array.from({ length: SAMPLES }, (_, i) => {
  const u = (i + 0.5) / SAMPLES;
  return 80 * Math.pow(u / (1 - u), 0.28); // log-logistic quantiles
});

export function simulate(fault: FaultId | null): Minute[] {
  return Array.from({ length: MINUTES }, (_, t) => {
    const on = fault !== null && t >= FAULT_AT;
    const wobble = 1 + 0.03 * Math.sin(t * 1.7);
    const wanted = BASE_RPS * wobble;
    const traffic = on && fault === "edge" ? wanted * 0.4 : wanted;
    const leaked = on && fault === "leak" ? t - FAULT_AT + 1 : 0;

    let failShare = 0;
    let lat = BASE_LATENCY.map((x) => x * wobble);
    // Little's law: connections in use = requests per second x seconds each one is held.
    const need = (l: number[]) => (traffic * l.reduce((a, b) => a + b, 0)) / l.length / 1000;
    if (on && fault === "slow") lat = lat.map((x, i) => (i % 50 === 25 ? x + 1000 : x));
    if (on && fault === "deploy") { failShare = 0.2; lat = lat.map((x, i) => (i % 5 === 0 ? 5 : x)); }
    if (leaked > 0 && need(lat) > POOL - leaked) {
      // Not enough connections: the requests that do not get one wait 2 s and fail.
      failShare = 1 - Math.max(0, POOL - leaked) / need(lat);
      const every = Math.round(failShare * 100);
      lat = lat.map((x, i) => (i % 100 < every ? 2000 : x));
    }
    const sorted = [...lat].sort((a, b) => a - b);
    const average = lat.reduce((a, b) => a + b, 0) / lat.length;
    const inUse = Math.min(POOL, leaked + need(lat.map((x) => Math.min(x, 1500))));
    const wrongShare = on && fault === "wrong" ? 0.5 : 0;
    const missing = wanted - traffic;
    const slowShare = lat.filter((x) => x >= SLOW_MS).length / lat.length;
    // Five probes a minute, each buying one item from outside and reading the order back.
    const badShare = missing / wanted + (traffic / wanted) * Math.max(failShare, wrongShare);
    return {
      t, average, p99: sorted[Math.ceil(0.99 * sorted.length) - 1], traffic,
      errors: failShare * 100, saturation: (inUse / POOL) * 100, probe: Math.round(badShare * 5) * 20,
      hurt: (missing + traffic * Math.max(failShare, wrongShare, slowShare)) * 60,
    };
  });
}

export function breached(m: Minute, s: Signal, latencyAs: LatencyAs): boolean {
  switch (s) {
    case "latency": return latencyAs === "average" ? m.average > LIMIT.average : m.p99 > LIMIT.p99;
    case "traffic": return m.traffic < LIMIT.trafficLow;
    case "errors": return m.errors > LIMIT.errors;
    case "saturation": return m.saturation > LIMIT.saturation;
    case "probe": return m.probe >= LIMIT.probe;
  }
}

const RUNS = new Map<FaultId | null, Minute[]>();
export function runOf(f: FaultId | null): Minute[] {
  let r = RUNS.get(f);
  if (!r) { r = simulate(f); RUNS.set(f, r); }
  return r;
}

/** Minutes after the fault began when this signal crossed its limit for two minutes in a row. */
export function firesAfter(f: FaultId, s: Signal, latencyAs: LatencyAs): number | null {
  const run = runOf(f);
  for (let t = 1; t < run.length; t++) if (breached(run[t], s, latencyAs) && breached(run[t - 1], s, latencyAs)) return t - FAULT_AT + 1;
  return null;
}

export interface Outcome { fault: FaultId; by: Signal | null; after: number | null; hurt: number }
/** What the chosen pages do for one fault: who fires first, and how many checkouts went wrong until then. */
export function outcome(f: FaultId, c: Config): Outcome {
  let by: Signal | null = null, after: number | null = null;
  for (const s of SIGNALS) {
    if (!c.pages[s]) continue;
    const m = firesAfter(f, s, c.latencyAs);
    if (m !== null && (after === null || m < after)) { by = s; after = m; }
  }
  const until = after === null ? MINUTES : FAULT_AT + after;
  const hurt = runOf(f).slice(FAULT_AT, until).reduce((a, m) => a + m.hurt, 0);
  return { fault: f, by, after, hurt };
}

export interface State { config: Config; fault: FaultId | null; injected: FaultId[]; prediction: string | null }
export type Action =
  | { type: "predict"; value: string }
  | { type: "inject"; fault: FaultId }
  | { type: "page"; signal: Signal }
  | { type: "latencyAs"; value: LatencyAs }
  | { type: "reset" };

export const init = (): State => ({
  config: { pages: { latency: true, traffic: false, errors: true, saturation: false, probe: false }, latencyAs: "average" },
  fault: null, injected: [], prediction: null,
});

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.injected.includes("deploy") ? s : { ...s, prediction: a.value };
    case "inject": return { ...s, fault: a.fault, injected: s.injected.includes(a.fault) ? s.injected : [...s.injected, a.fault] };
    case "page": return { ...s, config: { ...s.config, pages: { ...s.config.pages, [a.signal]: !s.config.pages[a.signal] } } };
    case "latencyAs": return { ...s, config: { ...s.config, latencyAs: a.value } };
    case "reset": return init();
  }
}
