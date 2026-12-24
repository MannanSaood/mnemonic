// A pool that makes monthly statements. One statement loads its data, has three pages rendered,
// and then joins them into a file. The question is where the pages run and who waits for them.
// The reader sends statements at the pool, and changes its size, its queue and the design.
//
// Purpose. After this, the reader can answer: "The pool is not busy, so why does nothing finish?"
// Every worker holds a task that waits for a task in the queue behind it. A bigger pool only moves
// the number of statements that does it. A second finding: under too much work, a queue without a
// bound accepts everything and turns the overload into waiting time.
//
// Time runs in steps of 10 ms. In each step finished work leaves its worker, then statements
// arrive, then free workers take the next task from the front of their queue.

export type Design = "same" | "split" | "chain";
export const DESIGNS: Design[] = ["same", "split", "chain"];
export const DESIGN_NAMES: Record<Design, string> = { same: "wait, same pool", split: "wait, pages in their own pool", chain: "nobody waits" };
export type Traffic = "3" | "4" | "8" | "stream";
export const TRAFFICS: Traffic[] = ["3", "4", "8", "stream"];
export const TRAFFIC_NAMES: Record<Traffic, string> = { "3": "3 at once", "4": "4 at once", "8": "8 at once", stream: "one every 10 ms" };
export type Bound = "none" | "4";
export const STEP_MS = 10;
export const PAGES = 3;
export const LOAD = 1, PAGE = 2, JOIN = 1;
export const STEPS = 60;
export const SIZE = { min: 2, max: 10, step: 2 };

export type Cell = "idle" | "load" | "page" | "wait" | "join";
interface Task { kind: "statement" | "page"; id: number }
interface Worker { pool: number; kind: Cell; id: number; left: number }
interface Statement { arrive: number; pagesLeft: number; done: number | null; refused: boolean }
export interface Run { /** cells[worker][step] */ cells: Cell[][]; pools: number[]; /** tasks waiting, per step */ queue: number[]; statements: Statement[] }

const arrivals = (t: Traffic, at: number) => (t === "stream" ? 1 : at === 0 ? Number(t) : 0);

export function simulate(design: Design, traffic: Traffic, size: number, bound: Bound, steps = STEPS): Run {
  // In the split design the same number of threads is shared out: half load and join, half render.
  const pools = Array.from({ length: size }, (_, i) => (design === "split" && i >= size / 2 ? 1 : 0));
  const pagePool = design === "split" ? 1 : 0;
  const workers: Worker[] = pools.map((pool) => ({ pool, kind: "idle", id: -1, left: 0 }));
  const queues: Task[][] = [[], []];
  const statements: Statement[] = [];
  const cells: Cell[][] = pools.map(() => []);
  const queue: number[] = [];
  const free = (pool: number) => workers.find((w) => w.pool === pool && w.kind === "idle");
  const begin = (w: Worker, t: Task) => { w.id = t.id; w.kind = t.kind === "page" ? "page" : "load"; w.left = t.kind === "page" ? PAGE : LOAD; };
  const dispatch = () => {
    for (const pool of [0, 1]) for (let w = free(pool); w && queues[pool].length; w = free(pool)) begin(w, queues[pool].shift()!);
  };
  for (let now = 0; now < steps; now++) {
    for (const w of workers) {
      if (w.kind === "idle" || w.kind === "wait" || --w.left > 0) continue;
      const s = statements[w.id];
      if (w.kind === "load") {
        for (let i = 0; i < PAGES; i++) queues[pagePool].push({ kind: "page", id: w.id });
        w.kind = design === "chain" ? "idle" : "wait";
      } else if (w.kind === "page") {
        w.kind = "idle";
        if (--s.pagesLeft === 0) {
          // the worker that waited joins the pages; if nobody waits, the last page does it
          const joiner = design === "chain" ? w : workers.find((x) => x.kind === "wait" && x.id === w.id)!;
          joiner.id = w.id;
          joiner.kind = "join";
          // a waiting worker with a lower number was already visited in this step
          joiner.left = JOIN + (workers.indexOf(joiner) > workers.indexOf(w) ? 1 : 0);
        }
      } else {
        s.done = now;
        w.kind = "idle";
      }
    }
    dispatch();
    for (let i = 0; i < arrivals(traffic, now); i++) {
      const s: Statement = { arrive: now, pagesLeft: PAGES, done: null, refused: false };
      statements.push(s);
      if (bound !== "none" && !free(0) && queues[0].length >= Number(bound)) { s.refused = true; continue; }
      queues[0].push({ kind: "statement", id: statements.length - 1 });
      dispatch();
    }
    workers.forEach((w, i) => cells[i].push(w.kind));
    queue.push(queues[0].length + queues[1].length);
  }
  return { cells, pools, queue, statements };
}

export interface Facts {
  sent: number; done: number; refused: number;
  /** accepted, not finished at the end */ open: number;
  /** ms, slowest finished statement */ slowest: number | null;
  /** nothing can ever move again */ frozen: boolean;
  /** when it froze, ms */ frozenAt: number | null;
  /** share of worker time spent waiting, 0 to 1 */ waiting: number;
  /** tasks in the queues at the end */ queued: number;
}
export function facts(r: Run): Facts {
  const steps = r.queue.length;
  const stuckAt = (t: number) => r.cells.some((c) => c[t] === "wait") && r.cells.every((c, i) => c[t] === "wait" || (c[t] === "idle" && r.pools[i] === 1)) && r.queue[t] > 0 && !r.cells.some((_, i) => r.pools[i] === 1);
  const frozen = stuckAt(steps - 1);
  let at = steps - 1;
  while (frozen && at > 0 && stuckAt(at - 1)) at--;
  const ends = r.statements.filter((s) => s.done !== null).map((s) => (s.done! - s.arrive) * STEP_MS);
  const refused = r.statements.filter((s) => s.refused).length;
  return {
    sent: r.statements.length, done: ends.length, refused, open: r.statements.length - ends.length - refused,
    slowest: ends.length ? Math.max(...ends) : null, frozen, frozenAt: frozen ? at * STEP_MS : null,
    waiting: r.cells.flat().filter((c) => c === "wait").length / (steps * r.cells.length),
    queued: r.queue[steps - 1],
  };
}

/* ---------------- the playground ---------------- */

export type Guess = "little" | "double" | "never";
export const ANSWER: Guess = "never";
export interface State { design: Design; traffic: Traffic; size: number; bound: Bound; guess: Guess | null; /** seen it stop */ stopped: { size: number; traffic: Traffic } | null; tried: Design[]; streamed: Bound[] }
export type Action =
  | { type: "guess"; guess: Guess } | { type: "design"; design: Design } | { type: "traffic"; traffic: Traffic }
  | { type: "size"; size: number } | { type: "bound"; bound: Bound } | { type: "reset" };

export const init = (): State => ({ design: "same", traffic: "3", size: 4, bound: "none", guess: null, stopped: null, tried: ["same"], streamed: [] });
export const revealed = (s: State) => s.stopped !== null;
export const factsOf = (s: State, design = s.design, bound = s.bound) => facts(simulate(design, s.traffic, s.size, bound));

/** Remember what the reader has seen. */
function look(s: State): State {
  const n = { ...s, tried: s.tried.includes(s.design) ? s.tried : [...s.tried, s.design] };
  if (n.traffic === "stream" && n.design !== "same" && !n.streamed.includes(n.bound)) n.streamed = [...n.streamed, n.bound];
  if (!n.stopped && factsOf(n).frozen) n.stopped = { size: n.size, traffic: n.traffic };
  return n;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "design": return look({ ...s, design: a.design });
    case "traffic": return look({ ...s, traffic: a.traffic });
    case "size": return look({ ...s, size: Math.min(SIZE.max, Math.max(SIZE.min, Math.round(a.size / SIZE.step) * SIZE.step)) });
    case "bound": return look({ ...s, bound: a.bound });
    case "reset": return init();
  }
}

export function verdict(s: State): { text: string; good: boolean } {
  const f = factsOf(s);
  if (f.frozen) return { good: false, text: `Stopped for good at ${f.frozenAt} ms. All ${s.size} workers wait for pages, and the pages wait in the queue for a worker. ${f.done} of ${f.sent} statements finished.` };
  if (s.traffic === "stream") {
    if (f.queued <= 1 && !f.refused) return { good: true, text: `The pool keeps up. ${f.done} finished, the slowest after ${f.slowest} ms, and nothing piles up in the queue.` };
    return s.bound === "none"
      ? { good: false, text: `Every statement was accepted, and ${f.open} are still open after ${STEPS * STEP_MS} ms. The slowest one so far took ${f.slowest} ms, and the next ones will take longer.` }
      : { good: true, text: `${f.refused} statements were refused at once and ${f.done} finished. The slowest took ${f.slowest} ms. A short queue keeps the answers quick for those who get in.` };
  }
  const refused = f.refused ? ` ${f.refused} were refused at the door.` : "";
  if (s.design === "same") return { good: true, text: `All ${f.done} finished, the slowest after ${f.slowest} ms.${refused} Workers spent ${Math.round(f.waiting * 100)}% of the time shown waiting for pages.` };
  return { good: true, text: `${f.done} finished, the slowest after ${f.slowest} ms.${refused}` };
}
