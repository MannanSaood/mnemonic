// Counters, tracing and profiling: one simulated minute of a checkout service (100 requests a
// second). At 14:30:30 a deploy makes one request in 100 lose its first card-provider call to a
// 1 s timeout, then retry. Every tool below reads the same requests and keeps a different part.
//
// After this, the reader can answer: which tool answers "how many", which "where does the CPU
// go", and which "what happened to this one request, in what order", and what does each cost?
//
// The per-event costs are round figures chosen for this model, not benchmarks. What carries over
// to a real service is how each cost grows: counters with requests, samples with CPU time, spans
// with requests x steps, and per-call events with every call. Pure functions, tested.

export const RPS = 100;
export const SECONDS = 60;
export const DEPLOY_AT = 30;
export const SLOW_MS = 500;
export const SAMPLE_HZ = 99;
export const RULES = 2000;        // tax rules evaluated per request
export const ORDER = 4817;        // the order the customer complained about
export const KEEP_ONE_IN = 100;   // head sampling when it is on

export const COST = {
  counter: { us: 0.1, bytes: 16 },    // per increment; per stored point
  sample: { us: 10, bytes: 80 },      // per stack sample; per distinct folded stack
  span: { us: 3, bytes: 400 },        // per span
  call: { us: 5, bytes: 120 },        // per logged rule evaluation
};

export type StepName = "auth" | "loadCart" | "taxRules" | "chargeCard" | "saveOrder";
export interface Span { name: StepName; start: number; ms: number; cpu: number; note?: string }
export interface Request { id: number; at: number; spans: Span[]; ms: number; cpu: number; slow: boolean }

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function build(): Request[] {
  const r = rng(7);
  const out: Request[] = [];
  for (let id = 1; id <= RPS * SECONDS; id++) {
    const at = (id - 1) / RPS;
    const slow = at >= DEPLOY_AT && id % 100 === ORDER % 100;
    const j = () => 0.8 + r() * 0.4;
    const spans: Span[] = [];
    let t = 0;
    const add = (name: StepName, cpu: number, wait: number, note?: string) => {
      spans.push({ name, start: t, ms: cpu + wait, cpu, note });
      t += cpu + wait;
    };
    add("auth", 0.4 * j(), 1.6 * j());
    add("loadCart", 0.5 * j(), 8 * j());
    add("taxRules", 6.2 * j(), 0);
    if (slow) add("chargeCard", 0.3, 999.7, "timed out at 1 s");
    add("chargeCard", 0.5 * j(), 90 * j(), slow ? "retry, ok" : undefined);
    add("saveOrder", 0.4 * j(), 5 * j());
    out.push({ id, at, spans, ms: t, cpu: spans.reduce((a, s) => a + s.cpu, 0), slow: t > SLOW_MS });
  }
  return out;
}

export const REQUESTS = build();
export const CPU_MS = REQUESTS.reduce((a, r) => a + r.cpu, 0);

/* ---- what each tool keeps ---- */

/** Counters: requests and slow requests per second. Everything else about them is gone. */
export function counters() {
  const total = Array<number>(SECONDS).fill(0), slow = Array<number>(SECONDS).fill(0);
  for (const r of REQUESTS) {
    total[Math.floor(r.at)]++;
    if (r.slow) slow[Math.floor(r.at)]++;
  }
  const sum = (a: number[], from: number, to: number) => a.slice(from, to).reduce((x, y) => x + y, 0);
  return { total, slow, slowBefore: sum(slow, 0, DEPLOY_AT), slowAfter: sum(slow, DEPLOY_AT, SECONDS), requests: REQUESTS.length };
}

/** CPU profile: lay all CPU time end to end, look every 1/99 s of it, count which step was running. */
export function profile() {
  const counts: Record<StepName, number> = { auth: 0, loadCart: 0, taxRules: 0, chargeCard: 0, saveOrder: 0 };
  const every = 1000 / SAMPLE_HZ;
  let clock = 0, next = every, samples = 0;
  for (const r of REQUESTS) for (const s of r.spans) {
    clock += s.cpu;
    while (next <= clock) { counts[s.name]++; samples++; next += every; }
  }
  return { counts, samples };
}

/** Head sampling: the decision depends on the id alone, before anyone knows the request is slow. */
export function kept(id: number, sampling: "all" | "1in100") {
  return sampling === "all" || id % KEEP_ONE_IN === 0;
}

export function findTrace(id: number, sampling: "all" | "1in100"): Request | null {
  const r = REQUESTS[id - 1];
  return r && kept(id, sampling) ? r : null;
}

/* ---- cost ---- */

export type Tool = "counters" | "profile" | "traces" | "calls";
export interface Bill { events: number; bytes: number; cpuMs: number; share: number }

/** `traffic` multiplies the minute. A profile's cost follows CPU time, a counter's storage does not grow at all. */
export function bill(tool: Tool, sampling: "all" | "1in100", traffic: number): Bill {
  const base = CPU_MS * traffic;
  const spans = REQUESTS.reduce((a, r) => a + (kept(r.id, sampling) ? r.spans.length + 1 : 0), 0);
  let events: number, bytes: number, us: number;
  if (tool === "counters") {
    events = (REQUESTS.length * 2) * traffic;            // requests_total and one latency bucket
    bytes = 2 * SECONDS * COST.counter.bytes;            // two series, one point a second, at any traffic
    us = events * COST.counter.us;
  } else if (tool === "profile") {
    events = profile().samples * traffic;
    bytes = 5 * COST.sample.bytes;                       // five distinct stacks, each with a count
    us = events * COST.sample.us;
  } else if (tool === "traces") {
    events = spans * traffic; bytes = events * COST.span.bytes; us = events * COST.span.us;
  } else {
    events = REQUESTS.length * RULES * traffic; bytes = events * COST.call.bytes; us = events * COST.call.us;
  }
  return { events, bytes, cpuMs: us / 1000, share: us / 1000 / base };
}

/* ---- the reader's investigation ---- */

export type Question = "many" | "cpu" | "order";
export const QUESTIONS: { id: Question; text: string }[] = [
  { id: "many", text: "How many checkouts are slow, and since when?" },
  { id: "cpu", text: "Which code uses the CPU?" },
  { id: "order", text: `Why did order ${ORDER} take over a second?` },
];

export type Guess = "timeout" | "tax" | "timeline";
export interface State {
  guess: Guess | null; question: Question; tool: Tool; sampling: "all" | "1in100"; traffic: 1 | 10;
  runs: { question: Question; tool: Tool; sampling: "all" | "1in100"; ok: boolean }[];
}
export type Action =
  | { type: "guess"; value: Guess } | { type: "question"; value: Question } | { type: "sampling"; value: "all" | "1in100" }
  | { type: "traffic"; value: 1 | 10 } | { type: "use"; tool: Tool } | { type: "reset" };

export const init = (): State => ({ guess: null, question: "many", tool: "counters", sampling: "all", traffic: 1, runs: [] });

/** Does what this tool kept contain the answer? */
export function answers(q: Question, tool: Tool, sampling: "all" | "1in100"): { ok: boolean; why: string } {
  const c = counters(), p = profile();
  const pct = (n: number) => Math.round((100 * n) / p.samples);
  if (tool === "calls") return { ok: false, why: "Two thousand lines per request about tax rules, and none about the card provider. More data about the wrong thing." };
  if (q === "many") {
    if (tool === "counters") return { ok: true, why: `${c.slowBefore} slow checkouts in the first 30 s, ${c.slowAfter} in the next 30 s, starting at the deploy. That is ${Math.round((100 * c.slowAfter) / (c.requests / 2))}% of requests.` };
    if (tool === "profile") return { ok: false, why: "Samples are not requests. The profile cannot say how many requests ran, or how long any took." };
    return sampling === "all"
      ? { ok: true, why: `Counting every kept trace gives ${c.slowAfter} slow ones since the deploy. It works, at far more storage than one counter.` }
      : { ok: false, why: `1 in ${KEEP_ONE_IN} traces is kept, and none of those ${REQUESTS.length / KEEP_ONE_IN} is a slow one. With only ${c.slowAfter} slow requests in the minute, that happens about 3 times in 4.` };
  }
  if (q === "cpu") {
    if (tool === "counters") return { ok: false, why: "The counters know how many requests ran. They hold no function names." };
    if (tool === "profile") return { ok: true, why: `taxRules was running in ${pct(p.counts.taxRules)}% of ${p.samples.toLocaleString("en")} samples. The card call is ${pct(p.counts.chargeCard)}%, because waiting uses no CPU.` };
    return { ok: false, why: "Spans record elapsed time. The widest span is the card call, which is nearly all waiting, so spans point at the wrong code for a CPU question." };
  }
  if (tool === "counters") return { ok: false, why: `The order is one of the ${c.slowAfter} in the slow bucket. The counter kept the number and dropped the order.` };
  if (tool === "profile") return { ok: false, why: "The order spent about 1.1 s waiting and about 8 ms on the CPU. A sample has no order number, and no time order." };
  return findTrace(ORDER, sampling)
    ? { ok: true, why: "The first chargeCard hit its 1 s timeout, then a retry succeeded. You can see which call, in what order." }
    : { ok: false, why: `Order ${ORDER} was not in the 1% that was kept. The choice was made at its start, before it was slow.` };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "question": return { ...s, question: a.value };
    case "traffic": return { ...s, traffic: a.value };
    case "sampling": {
      const next = { ...s, sampling: a.value };
      return s.runs.length && s.tool === "traces" ? step(next, { type: "use", tool: "traces" }) : next;
    }
    case "use": {
      const ok = answers(s.question, a.tool, s.sampling).ok;
      const run = { question: s.question, tool: a.tool, sampling: s.sampling, ok };
      const same = (r: typeof run) => r.question === run.question && r.tool === run.tool && r.sampling === run.sampling;
      return { ...s, tool: a.tool, runs: [...s.runs.filter((r) => !same(r)), run] };
    }
    case "reset": return init();
  }
}

/** The evidence on screen belongs to the current question only once the reader has used the tool on it. */
export const used = (s: State) => s.runs.some((r) => r.question === s.question && r.tool === s.tool && r.sampling === s.sampling);
export const revealed = (s: State) => s.runs.some((r) => r.tool === "profile");

/** The cheapest working tool the reader has found for each question. */
export function found(s: State): Partial<Record<Question, Tool>> {
  const out: Partial<Record<Question, Tool>> = {};
  for (const q of QUESTIONS) {
    const ok = s.runs.filter((r) => r.question === q.id && r.ok).sort((a, b) => bill(a.tool, a.sampling, 1).bytes - bill(b.tool, b.sampling, 1).bytes);
    if (ok[0]) out[q.id] = ok[0].tool;
  }
  return out;
}

export function fmtBytes(b: number) {
  if (b >= 1e9) return `${(b / 1e9).toFixed(1)} GB`;
  if (b >= 1e6) return `${(b / 1e6).toFixed(0)} MB`;
  if (b >= 1e3) return `${(b / 1e3).toFixed(1)} kB`;
  return `${b} B`;
}
export const fmtShare = (x: number) => (x < 0.0001 ? "under 0.01%" : x < 0.1 ? `${(x * 100).toFixed(2)}%` : `${Math.round(x * 100)}%`);
