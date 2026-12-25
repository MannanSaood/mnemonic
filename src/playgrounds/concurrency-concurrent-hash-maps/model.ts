// A payment service remembers which payments it has made in a hash table, so that a retry is not
// charged twice. Requests keep coming while the table has to double. The reader picks how the table
// is locked, how it grows and how it is called, and plays the same 14 steps of traffic each time.
//
// Purpose. After this, the reader can answer: "What does a lock per stripe solve, and what does it
// leave open?" It lets different keys pass each other. It does not help while the table grows under
// all locks, and it does not turn a lookup and a put into one step.
//
// Time runs in steps. One call on the table holds one lock for one step. Moving one bucket takes
// one step. A payment's number is its hash, which keeps the arithmetic visible.

export const OLD = 8;
export const NEW = 16;
export const STRIPES = 4;
export const GROW_AT = 4;

export type Design = "one" | "all" | "nosign" | "sign";
export const DESIGNS: Design[] = ["one", "all", "nosign", "sign"];
export const DESIGN_NAMES: Record<Design, string> = {
  one: "one lock", all: "4 locks, grow under all of them", nosign: "4 locks, grow bucket by bucket", sign: "the same, and leave a sign",
};
export type Call = "two" | "claim";
export type Guess = "none" | "wait" | "both";
export const ANSWER: Guess = "both";

/** Payments that were made before the run starts. */
export const PAID = [3, 5, 8, 10, 12, 17, 22, 23, 30, 32];
export interface Request { id: number; key: number; at: number }
/** Two requests in each step. 29 is sent twice at the same moment; the numbers in PAID are retries. */
export const REQUESTS: Request[] = [
  [29, 29], [18, 7], [8, 35], [22, 41],
  [10, 36], [17, 5], [32, 27], [30, 12],
  [23, 6], [3, 25], [44, 10], [38, 19],
].flatMap((pair, at) => pair.map((key, i) => ({ id: at * 2 + i, key, at })));

export const lockFor = (d: Design, key: number) => (d === "one" ? 0 : key % STRIPES);
export const lockCount = (d: Design) => (d === "one" ? 1 : STRIPES);

export interface Frame {
  t: number;
  /** who holds each lock in this step: a request id, "grow" or null */ held: (number | "grow" | null)[];
  /** requests waiting at each lock */ lines: number[][];
  old: number[][];
  next: number[][];
  moved: boolean[];
  growing: boolean;
  /** what became true in this step */ events: string[];
}
export interface Done { id: number; key: number; wait: number; charged: boolean; double: boolean }
export interface Run { frames: Frame[]; done: Done[]; longest: number; doubles: number[]; end: number }

/** The table before the first step. */
export const startFrame = (): Frame => ({
  t: -1, held: [], lines: [], growing: false, events: [], moved: Array<boolean>(OLD).fill(false),
  old: Array.from({ length: OLD }, (_, b) => PAID.filter((k) => k % OLD === b)), next: Array.from({ length: NEW }, () => []),
});

type Actor = { who: number | "grow"; steps: number };

export function simulate(design: Design, call: Call): Run {
  const n = lockCount(design);
  const held: (Actor | null)[] = Array(n).fill(null);
  const lines: Actor[][] = Array.from({ length: n }, () => []);
  const old: number[][] = Array.from({ length: OLD }, () => []);
  const next: number[][] = Array.from({ length: NEW }, () => []);
  for (const k of PAID) old[k % OLD].push(k);
  const moved = Array<boolean>(OLD).fill(false);
  const charges = new Map<number, number>(PAID.map((k) => [k, 1]));
  /** requests that looked and found nothing, and now want to put */ const absent = new Set<number>();
  const frames: Frame[] = [], done: Done[] = [];
  const stepwise = design === "sign" || design === "nosign";
  let started = false, grown = false, bucket = 0, owned = 0;

  /** The bucket a caller looks into. Without a sign, a caller does not know that a bucket has moved. */
  const home = (key: number) => {
    if (grown) return next[key % NEW];
    return moved[key % OLD] && design !== "nosign" ? next[key % NEW] : old[key % OLD];
  };
  const move = (b: number) => {
    for (const k of old[b]) next[k % NEW].push(k);
    old[b] = [];
    moved[b] = true;
  };

  for (let t = 0; t < 200; t++) {
    const events: string[] = [];
    for (const r of REQUESTS) if (r.at === t) lines[lockFor(design, r.key)].push({ who: r.id, steps: 1 });
    if (t === GROW_AT) {
      started = true;
      events.push("The table is full and starts to grow.");
      if (stepwise) lines[bucket % n].push({ who: "grow", steps: 1 });
      else lines[0].push({ who: "grow", steps: 0 });
    }
    // Free locks go to the first in line. The grower that needs all locks collects them in order.
    for (let l = 0; l < n; l++) {
      if (held[l] || !lines[l].length) continue;
      const a = lines[l].shift()!;
      held[l] = a;
      if (a.who === "grow" && !stepwise) {
        owned = l + 1;
        if (owned < n) lines[owned].push({ who: "grow", steps: 0 });
      }
    }
    // One step of work by every holder.
    const again: number[] = [];
    const release: number[] = [];
    let nextBucket = false;
    for (let l = 0; l < n; l++) {
      const a = held[l];
      if (!a) continue;
      if (a.who === "grow") {
        if (!stepwise) continue;
        move(bucket);
        events.push(`Bucket ${bucket} moves.`);
        release.push(l);
        nextBucket = true;
        continue;
      }
      const r = REQUESTS[a.who];
      const place = home(r.key);
      const put = absent.has(r.id);
      release.push(l);
      if (!put && place.includes(r.key)) {
        done.push({ id: r.id, key: r.key, wait: t - r.at, charged: false, double: false });
        continue;
      }
      if (!put && call === "two") {
        absent.add(r.id);
        again.push(r.id);
        events.push(`Payment ${r.key} is not in the table.`);
        continue;
      }
      if (!place.includes(r.key)) place.push(r.key);
      const c = (charges.get(r.key) ?? 0) + 1;
      charges.set(r.key, c);
      events.push(c > 1 ? `Payment ${r.key} is charged again.` : `Payment ${r.key} is charged.`);
      done.push({ id: r.id, key: r.key, wait: t - r.at - (put ? 1 : 0), charged: true, double: c > 1 });
    }
    if (started && !grown && !stepwise && owned === n) {
      move(bucket++);
      events.push(`Bucket ${bucket - 1} moves, with every lock held.`);
      if (bucket === OLD) { grown = true; for (let l = 0; l < n; l++) release.push(l); }
    }
    frames.push({
      t, held: held.map((a) => a?.who ?? null), lines: lines.map((q) => q.flatMap((a) => (a.who === "grow" ? [] : [a.who]))),
      old: old.map((b) => [...b]), next: next.map((b) => [...b]), moved: [...moved], growing: started && !grown, events,
    });
    for (const l of release) held[l] = null;
    if (nextBucket) {
      if (++bucket === OLD) grown = true;
      else lines[bucket % n].push({ who: "grow", steps: 1 });
    }
    for (const id of again) lines[lockFor(design, REQUESTS[id].key)].push({ who: id, steps: 1 });
    if (done.length === REQUESTS.length && grown) break;
  }
  return {
    frames, done, longest: Math.max(...done.map((d) => d.wait)),
    doubles: done.filter((d) => d.double).map((d) => d.key), end: frames.length,
  };
}

/* ---------------- the playground ---------------- */

export interface Settings { design: Design; call: Call }
export interface State extends Settings { /** how many steps have been played */ at: number; guess: Guess | null; tried: Settings[] }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "design"; design: Design }
  | { type: "call"; call: Call }
  | { type: "next" }
  | { type: "end" }
  | { type: "seek"; at: number }
  | { type: "reset" };

export const init = (): State => ({ design: "one", call: "two", at: 0, guess: null, tried: [] });
const same = (a: Settings, b: Settings) => a.design === b.design && a.call === b.call;

function seek(s: State, at: number): State {
  const end = simulate(s.design, s.call).end, to = Math.max(0, Math.min(end, Math.round(at)));
  const now: Settings = { design: s.design, call: s.call };
  return { ...s, at: to, tried: to === end && !s.tried.some((t) => same(t, now)) ? [...s.tried, now] : s.tried };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "design": return { ...s, design: a.design, at: 0 };
    case "call": return { ...s, call: a.call, at: 0 };
    case "next": return seek(s, s.at + 1);
    case "end": return seek(s, Infinity);
    case "seek": return seek(s, a.at);
    case "reset": return init();
  }
}

/** The answer shows once the reader has played four locks to the end, with the growth under all of them. */
export const revealed = (s: State) => s.tried.some((t) => t.design === "all" && t.call === "two");

export function verdict(s: Settings): { good: boolean; text: string } {
  const r = simulate(s.design, s.call), d = r.doubles;
  const list = d.length > 1 ? `Payments ${d.slice(0, -1).join(", ")} and ${d[d.length - 1]} were` : `Payment ${d[0]} was`;
  const waits = `The longest wait was ${r.longest} ${r.longest === 1 ? "step" : "steps"}.`;
  if (s.design === "nosign") return { good: false, text: `${waits} But ${list.charAt(0).toLowerCase()}${list.slice(1)} charged twice. A retry looked into a bucket that had already moved, found it empty and paid again.` };
  if (d.length) return { good: false, text: `${waits} ${list} charged twice: both requests looked before either had put it in.` };
  if (s.design === "sign") return { good: true, text: `${waits} Nobody was charged twice. A request waits for one bucket at most, and the sign sends it to the new table.` };
  return { good: false, text: `${waits} Nobody was charged twice, but ${s.design === "one" ? "every call stood in one line" : "all four lines stood still while the table grew"}.` };
}
