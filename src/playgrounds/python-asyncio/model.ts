// asyncio playground: four webhook deliveries and a lease heartbeat share one event loop.
//
// Purpose. After this, the reader can answer: "One coroutine makes a blocking call. Who is
// late, and why?" The loop is one thread. It changes task only when the running task awaits
// something that is not ready. A blocking call never does, so every other task stands still,
// including tasks whose answer has already arrived.
//
// The reader picks, per delivery, how the HTTP call is made: awaited, blocking, or blocking in a
// worker thread. The simulation is a real FIFO loop in 1 ms ticks: a ready queue, a set of
// waiting tasks, one running task. Every number shown comes out of that loop.
//
// The 2 ms of Python around each call, the 100 ms heartbeat and the 300 ms lease are round
// assumptions, stated in the view.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type How = "await" | "block" | "thread";
export const HOWS: How[] = ["await", "block", "thread"];
export const NAMES = ["A", "B", "C", "D"] as const;
export type Name = (typeof NAMES)[number];
export type Hows = Record<Name, How>;
/** How long each endpoint takes to answer. B's is set by the reader. */
export const ANSWER_MS: Record<Exclude<Name, "B">, number> = { A: 120, C: 180, D: 90 };
export const CPU_MS = 2;
export const BEAT_EVERY = 100;
export const LEASE_MS = 300;
export const SLOW = { min: 50, max: 800, step: 50, start: 400 };

export type Cell = "run" | "block" | "wait" | "thread" | "ready" | "idle";
export interface Span { from: number; to: number; cell: Cell }
export interface Config { hows: Hows; slow: number }

export interface Outcome { name: Name; answered: number; done: number; alone: number; late: number }
export interface Result {
  end: number;
  lanes: { label: string; spans: Span[] }[];
  tasks: Outcome[];
  /** longest time between two lease renewals */
  worstGap: number;
  /** when the lease ran out, or null */
  leaseLost: number | null;
}

interface Seg { cell: "run" | "block" | "wait" | "thread"; ms: number }
interface Ent { segs: Seg[]; i: number; left: number; status: "ready" | "running" | "waiting" | "done"; cells: Cell[]; done: number; answered: number }

const answerOf = (c: Config, n: Name) => (n === "B" ? c.slow : ANSWER_MS[n]);

function segments(how: How, ms: number): Seg[] {
  const call: Seg = { cell: how === "block" ? "block" : how === "thread" ? "thread" : "wait", ms };
  return [{ cell: "run", ms: CPU_MS }, call, { cell: "run", ms: CPU_MS }];
}

/** Run the loop until all four deliveries are done. Pure and deterministic. */
export function simulate(c: Config): Result {
  const mk = (segs: Seg[]): Ent => ({ segs, i: 0, left: segs[0].ms, status: "ready", cells: [], done: 0, answered: 0 });
  const beat = mk([{ cell: "run", ms: 1 }, { cell: "wait", ms: BEAT_EVERY }]);
  const tasks = NAMES.map((n) => mk(segments(c.hows[n], answerOf(c, n))));
  const all = [beat, ...tasks];
  const queue: Ent[] = [...all];
  const renewals: number[] = [];
  let running: Ent | null = null;
  let end = 0;
  const holdsLoop = (s: Seg) => s.cell === "run" || s.cell === "block";

  for (let t = 0; t < 10_000 && tasks.some((e) => e.status !== "done"); t++) {
    if (!running && queue.length) { running = queue.shift()!; running.status = "running"; }
    for (const e of all) e.cells.push(e.status === "running" || e.status === "waiting" ? e.segs[e.i].cell : e.status === "ready" ? "ready" : "idle");
    const woke: Ent[] = [];
    for (const e of all) {
      if (e.status !== "running" && e.status !== "waiting") continue;
      if (--e.left > 0) continue;
      const was = e.segs[e.i];
      if (was.cell !== "run") e.answered = t + 1;
      if (e === beat && was.cell === "run") renewals.push(t + 1);
      e.i++;
      if (e === beat && e.i === e.segs.length) e.i = 0;
      const next = e.segs[e.i];
      if (!next) { e.status = "done"; e.done = t + 1; running = null; continue; }
      e.left = next.ms;
      if (!holdsLoop(next)) { e.status = "waiting"; running = null; }
      else if (!holdsLoop(was)) { e.status = "ready"; woke.push(e); }
    }
    queue.push(...woke);
    end = t + 1;
  }

  let worstGap = 0;
  let leaseLost: number | null = null;
  [...renewals, end].forEach((at, i, xs) => {
    const prev = i ? xs[i - 1] : 0;
    worstGap = Math.max(worstGap, at - prev);
    if (leaseLost === null && at - prev > LEASE_MS) leaseLost = prev + LEASE_MS;
  });
  const lanes = all.map((e, k) => {
    const spans: Span[] = [];
    e.cells.forEach((cell, t) => {
      const last = spans[spans.length - 1];
      if (last && last.cell === cell) last.to = t + 1; else spans.push({ from: t, to: t + 1, cell });
    });
    return { label: k ? NAMES[k - 1] : "lease", spans };
  });
  return {
    end, lanes, worstGap, leaseLost,
    tasks: NAMES.map((name, k) => {
      const alone = 2 * CPU_MS + answerOf(c, name);
      return { name, answered: tasks[k].answered, done: tasks[k].done, alone, late: tasks[k].done - alone };
    }),
  };
}

/** A few ms of queueing is normal. Later than this counts as late. */
export const LATE_MS = 20;
export const lateNames = (r: Result): Name[] => r.tasks.filter((t) => t.late > LATE_MS).map((t) => t.name);

/** What the loop is doing at one moment. */
export function at(r: Result, t: number): { running: string | null; blocked: boolean; ready: string[]; waiting: string[] } {
  const cell = (l: Result["lanes"][number]) => l.spans.find((s) => t >= s.from && t < s.to)?.cell ?? "idle";
  const cells = r.lanes.map((l) => ({ label: l.label, cell: cell(l) }));
  const run = cells.find((x) => x.cell === "run" || x.cell === "block");
  return {
    running: run?.label ?? null, blocked: run?.cell === "block",
    ready: cells.filter((x) => x.cell === "ready").map((x) => x.label),
    waiting: cells.filter((x) => x.cell === "wait" || x.cell === "thread").map((x) => x.label),
  };
}

/* ---------------- challenges ---------------- */

export interface Run { key: string; config: Config; end: number; late: Name[]; lateMs: number; worstGap: number; leaseLost: number | null }
const summarise = (c: Config): Run => {
  const r = simulate(c);
  return { key: `${NAMES.map((n) => c.hows[n]).join("|")}|${c.slow}`, config: { hows: { ...c.hows }, slow: c.slow }, end: r.end, late: lateNames(r), lateMs: Math.max(...r.tasks.map((t) => t.late)), worstGap: r.worstGap, leaseLost: r.leaseLost };
};
export const countOf = (c: Config, h: How) => NAMES.filter((n) => c.hows[n] === h).length;

export interface Challenge { id: string; text: string; met: (runs: Run[]) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: "lease", text: "Lose the lease by making just one delivery blocking.", met: (rs) => rs.some((r) => countOf(r.config, "block") === 1 && r.leaseLost !== null) },
  { id: "keep", text: "Keep the blocking library for B, with B at 400 ms or slower, and make nobody late.", met: (rs) => rs.some((r) => r.config.hows.B === "thread" && r.config.slow >= 400 && r.late.length === 0) },
  { id: "serial", text: "Make all four deliveries run one after another, inside async code.", met: (rs) => rs.some((r) => countOf(r.config, "block") === 4) },
];

/* ---------------- state ---------------- */

export type Guess = "b" | "after" | "others";
export interface State { config: Config; at: number; guess: Guess | null; runs: Run[] }
export type Action =
  | { type: "how"; name: Name; how: How }
  | { type: "slow"; ms: number }
  | { type: "at"; t: number }
  | { type: "guess"; guess: Guess }
  | { type: "reset" };

export const START: Config = { hows: { A: "await", B: "await", C: "await", D: "await" }, slow: SLOW.start };
export const START_AT = 60;

export function init(): State {
  return { config: { hows: { ...START.hows }, slow: START.slow }, at: START_AT, guess: null, runs: [summarise(START)] };
}

/** Answered once the reader has run B, and only B, as a blocking call that makes others late. */
export const revealed = (st: State) => st.runs.some((r) => r.config.hows.B === "block" && countOf(r.config, "block") === 1 && r.late.length > 0);

function apply(st: State, config: Config): State {
  const r = summarise(config);
  return { ...st, config, at: Math.min(st.at, r.end - 1), runs: [...st.runs.filter((x) => x.key !== r.key), r] };
}

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "how": return apply(st, { ...st.config, hows: { ...st.config.hows, [a.name]: a.how } });
    case "slow": return apply(st, { ...st.config, slow: Math.min(SLOW.max, Math.max(SLOW.min, a.ms)) });
    case "at": return { ...st, at: Math.max(0, Math.min(simulate(st.config).end - 1, a.t)) };
    case "guess": return st.guess ? st : { ...st, guess: a.guess };
  }
}
