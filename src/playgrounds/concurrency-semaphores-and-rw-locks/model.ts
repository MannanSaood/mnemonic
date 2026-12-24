// A price table that every request reads and an admin replaces now and then. Reads arrive at a
// steady pace. The reader sets how long a read takes and how often one starts, publishes a new
// table, and compares four rules for who may be inside.
//
// Purpose. After this, the reader can answer: "Reads may share the lock, so why is my update still
// waiting?" With steady readers there is always one inside, so the writer gets in only if new
// readers are held back behind it. And for very short reads, sharing costs more than it saves.
//
// Time runs in whole milliseconds. In each one, finished work leaves, then new reads arrive, then
// the writer, then the rule decides who goes in.

export type Rule = "mutex" | "sem" | "readers" | "writer";
export const RULES: Rule[] = ["readers", "writer", "mutex", "sem"];
export const RULE_NAMES: Record<Rule, string> = {
  readers: "RW lock, readers first", writer: "RW lock, writer holds back new reads", mutex: "plain mutex", sem: "semaphore, 3 permits",
};
export const PERMITS = 3;
export const WRITER_AT = 10;
export const WRITE_MS = 4;
export const WINDOW = 60;
export const MAX_HORIZON = 600;

export interface Read { arrive: number; /** null while waiting */ start: number | null; end: number | null; lane: number; torn: boolean }
export interface Run {
  reads: Read[];
  writer: { start: number | null; end: number | null } | null;
  /** reads waiting outside, per ms */
  waiting: number[];
}

/** Play `horizon` ms. `publish` says whether the writer shows up at all. */
export function simulate(rule: Rule, gap: number, hold: number, horizon: number, publish: boolean): Run {
  const reads: Read[] = [];
  const queue: (Read | "W")[] = [];
  const waiting: number[] = [];
  let inside: Read[] = [];
  let writing = false;
  const writer: { start: number | null; end: number | null } = { start: null, end: null };
  const enter = (r: Read, t: number) => {
    r.start = t;
    r.end = t + hold;
    let lane = 0;
    while (inside.some((x) => x.lane === lane)) lane++;
    r.lane = lane;
    if (writing) r.torn = true;
    inside.push(r);
  };
  const write = (t: number) => {
    writer.start = t;
    writer.end = t + WRITE_MS;
    writing = true;
    for (const r of inside) r.torn = true;
  };
  for (let t = 0; t < horizon; t++) {
    inside = inside.filter((r) => r.end! > t);
    if (writer.end !== null && writer.end <= t) writing = false;
    if (t % gap === 0) {
      const r: Read = { arrive: t, start: null, end: null, lane: 0, torn: false };
      reads.push(r);
      queue.push(r);
    }
    if (publish && t === WRITER_AT) queue.push("W");
    const pass = (i: number) => {
      const [x] = queue.splice(i, 1);
      if (x === "W") write(t); else enter(x, t);
    };
    const busy = () => inside.length + (writing ? 1 : 0);
    if (rule === "mutex" || rule === "sem") {
      const max = rule === "mutex" ? 1 : PERMITS;
      while (queue.length && busy() < max) pass(0);
    } else {
      // "writer": a waiting writer stops every read behind it. "readers": reads walk past it.
      for (let i = 0; i < queue.length;) {
        const isWriter = queue[i] === "W";
        if (isWriter ? busy() === 0 : !writing) pass(i);
        else if (rule === "writer") break;
        else i++;
      }
    }
    waiting.push(queue.filter((x) => x !== "W").length);
  }
  return { reads, writer: publish ? writer : null, waiting };
}

export interface Facts {
  /** ms the writer waited, null if it is still outside */ writerWait: number | null;
  /** ms it has waited up to the end of the run */ soFar: number;
  torn: number; longestRead: number; stillWaiting: number; done: number;
}

export function facts(r: Run, horizon: number): Facts {
  const w = r.writer?.start ?? null;
  return {
    writerWait: w === null ? null : w - WRITER_AT,
    soFar: horizon - WRITER_AT,
    torn: r.reads.filter((x) => x.torn).length,
    longestRead: Math.max(0, ...r.reads.map((x) => (x.start ?? horizon) - x.arrive)),
    stillWaiting: r.reads.filter((x) => x.start === null).length,
    done: r.reads.filter((x) => x.end !== null && x.end <= horizon).length,
  };
}

/* ---------------- what the lock itself costs ---------------- */

/** ns for one core to take over the cache line that holds the lock or the reader count */
export const HANDOVER_NS = 50;
export const CORES = 8;
export const READ_NS = [20, 200, 2_000, 20_000] as const;

/**
 * Reads per second, in millions, with 8 cores reading in a loop. Every change of the lock word is
 * one handover, and handovers queue. A mutex read is a handover plus the read, one at a time. A
 * shared read changes the counter twice, in and out, and only the read itself runs side by side.
 */
export function readRate(lock: "mutex" | "rw", ns: number): number {
  const each = lock === "mutex" ? HANDOVER_NS + ns : Math.max(2 * HANDOVER_NS, (2 * HANDOVER_NS + ns) / CORES);
  return 1000 / each;
}

/* ---------------- the playground ---------------- */

export type Guess = "now" | "later" | "never";
export const ANSWER: Guess = "never";
export const GAP = { min: 2, max: 10 };
export const HOLD = { min: 1, max: 8 };

export interface State { rule: Rule; gap: number; hold: number; horizon: number; published: boolean; tried: Rule[]; guess: Guess | null; ns: number; costSeen: boolean }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "rule"; rule: Rule }
  | { type: "gap"; gap: number }
  | { type: "hold"; hold: number }
  | { type: "publish" }
  | { type: "wait" }
  | { type: "ns"; ns: number }
  | { type: "reset" };

export const init = (): State => ({ rule: "readers", gap: 2, hold: 5, horizon: WINDOW, published: false, tried: [], guess: null, ns: 20_000, costSeen: false });
const clamp = (v: number, r: { min: number; max: number }) => Math.min(r.max, Math.max(r.min, Math.round(v)));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.published ? s : { ...s, guess: a.guess };
    case "rule": return { ...s, rule: a.rule, horizon: WINDOW, tried: s.published && !s.tried.includes(a.rule) ? [...s.tried, a.rule] : s.tried };
    case "gap": return { ...s, gap: clamp(a.gap, GAP), horizon: WINDOW };
    case "hold": return { ...s, hold: clamp(a.hold, HOLD), horizon: WINDOW };
    case "publish": return s.published ? s : { ...s, published: true, tried: [s.rule] };
    case "wait": return s.published ? { ...s, horizon: Math.min(MAX_HORIZON, s.horizon + WINDOW) } : s;
    case "ns": return { ...s, ns: a.ns, costSeen: true };
    case "reset": return init();
  }
}

/** One line on what happened to the writer and the reads. */
export function verdict(s: State): { text: string; good: boolean } {
  const f = facts(simulate(s.rule, s.gap, s.hold, s.horizon, true), s.horizon);
  if (s.rule === "sem" && f.torn > 0) return { good: false, text: `The write got in after ${f.writerWait} ms, next to the readers. ${f.torn} reads saw a half-replaced table. A semaphore counts who is inside and does not care what they do.` };
  if (f.writerWait === null) {
    return s.rule === "readers"
      ? { good: false, text: `The new prices have waited ${f.soFar} ms. A new read always starts before the last one ends, so the table is never free.` }
      : { good: false, text: `The new prices are still in line after ${f.soFar} ms, behind the reads that came first.` };
  }
  if (s.rule === "mutex") {
    return f.stillWaiting > 1
      ? { good: false, text: `The write got in after ${f.writerWait} ms, but one read at a time cannot keep up: ${f.stillWaiting} reads are waiting and the line is growing.` }
      : { good: true, text: `The write got in after ${f.writerWait} ms. Reads are short and rare enough to go one at a time.` };
  }
  if (s.rule === "writer") return { good: true, text: `The write got in after ${f.writerWait} ms. Reads that arrived behind it waited, ${f.longestRead} ms at most, and then all went in together.` };
  return { good: true, text: `The write got in after ${f.writerWait} ms, because this traffic leaves gaps with nobody inside.` };
}
