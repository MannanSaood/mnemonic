// Break the lock: two threads, the nightly scheduler (A) and the "Run now" button (B), guard a
// payout batch with a home-made lock. The reader schedules them one line at a time and looks for
// the order that breaks each protocol, then lets the model try every order.
//
// Purpose. After this, the reader can answer: "What must a lock promise, and why is a flag not a
// lock?" A lock must keep two threads out, let someone in, and starve nobody. Each simple flag
// protocol breaks at least one of the three in some order. Peterson's lock breaks none, and
// swapping two of its lines breaks it again.
//
// Every line of the protocol is one step on sequentially consistent memory. The verdicts come from
// an exhaustive search of the joint states, not from a table.

export type Tid = "A" | "B";
export const TIDS: Tid[] = ["A", "B"];
export type Proto = "check" | "raise" | "polite" | "peterson" | "swapped";
export const PROTOS: Proto[] = ["check", "raise", "polite", "peterson", "swapped"];
export const NAMES: Record<Proto, string> = {
  check: "busy flag", raise: "raise, then wait", polite: "raise, back off", peterson: "Peterson", swapped: "Peterson, swapped",
};
export type Prop = "out" | "in" | "all";
export const PROPS: Prop[] = ["out", "in", "all"];
export const PROP_NAMES: Record<Prop, string> = { out: "Keeps two out", in: "Lets someone in", all: "Starves nobody" };
/** Times one thread can be passed over by hand before we call it starving. */
export const STARVED = 3;

export interface Thread { pc: number; /** has asked for the lock and is not in yet */ want: boolean }
export interface World { A: Thread; B: Thread; flagA: boolean; flagB: boolean; busy: boolean; victim: Tid }

export const other = (t: Tid): Tid => (t === "A" ? "B" : "A");
const flag = (w: World, t: Tid) => (t === "A" ? w.flagA : w.flagB);
const setFlag = (w: World, t: Tid, v: boolean) => { if (t === "A") w.flagA = v; else w.flagB = v; };

interface Line { text: (t: Tid) => string; /** runs the line, returns the next line */ run: (w: World, t: Tid) => number }
const raise = (next: number): Line => ({ text: (t) => `flag[${t}] = true`, run: (w, t) => { setFlag(w, t, true); return next; } });
const lower = (next: number): Line => ({ text: (t) => `flag[${t}] = false`, run: (w, t) => { setFlag(w, t, false); return next; } });
const pay = (next: number): Line => ({ text: () => "payBatch()", run: () => next });
const yieldTo = (next: number): Line => ({ text: (t) => `victim = ${t}`, run: (w, t) => { w.victim = t; return next; } });

const petersonTail: Line[] = [
  { text: (t) => `while flag[${other(t)}]`, run: (w, t) => (flag(w, other(t)) ? 3 : 4) },
  { text: (t) => `  && victim == ${t} {}`, run: (w, t) => (w.victim === t ? 2 : 4) },
  pay(5),
  lower(0),
];

export const CODE: Record<Proto, { lines: Line[]; section: number }> = {
  check: {
    section: 2,
    lines: [
      { text: () => "while busy {}", run: (w) => (w.busy ? 0 : 1) },
      { text: () => "busy = true", run: (w) => { w.busy = true; return 2; } },
      pay(3),
      { text: () => "busy = false", run: (w) => { w.busy = false; return 0; } },
    ],
  },
  raise: {
    section: 2,
    lines: [raise(1), { text: (t) => `while flag[${other(t)}] {}`, run: (w, t) => (flag(w, other(t)) ? 1 : 2) }, pay(3), lower(0)],
  },
  polite: {
    section: 3,
    lines: [
      raise(1),
      { text: (t) => `if flag[${other(t)}] {`, run: (w, t) => (flag(w, other(t)) ? 2 : 3) },
      { text: (t) => `  flag[${t}] = false; retry }`, run: (w, t) => { setFlag(w, t, false); return 0; } },
      pay(4),
      lower(0),
    ],
  },
  peterson: { section: 4, lines: [raise(1), yieldTo(2), ...petersonTail] },
  swapped: { section: 4, lines: [yieldTo(1), raise(2), ...petersonTail] },
};

export const world = (): World => ({ A: { pc: 0, want: false }, B: { pc: 0, want: false }, flagA: false, flagB: false, busy: false, victim: "A" });
export const inside = (p: Proto, w: World, t: Tid) => w[t].pc === CODE[p].section;

/** Run thread t's next line and return the new world. */
export function advance(p: Proto, w: World, t: Tid): World {
  const n: World = { ...w, A: { ...w.A }, B: { ...w.B } };
  const { lines, section } = CODE[p];
  const pc = n[t].pc;
  n[t].pc = lines[pc].run(n, t);
  n[t].want = pc < section && n[t].pc !== section;
  return n;
}

/* ---------------- every order at once ---------------- */

const key = (w: World) => `${w.A.pc}${+w.A.want}${w.B.pc}${+w.B.want}${+w.flagA}${+w.flagB}${+w.busy}${w.victim}`;

export interface Verdict {
  proto: Proto;
  /** distinct situations the two threads can reach */
  states: number;
  ok: Record<Prop, boolean>;
  /** a schedule that shows each failure */
  proof: Partial<Record<Prop, Tid[]>>;
}

const cache = new Map<Proto, Verdict>();

/** Breadth-first search over every reachable situation. */
export function verify(p: Proto): Verdict {
  const hit = cache.get(p);
  if (hit) return hit;
  const seen = new Map<string, { w: World; path: Tid[] }>();
  const queue = [world()];
  seen.set(key(queue[0]), { w: queue[0], path: [] });
  const back = new Map<string, string[]>();
  for (let i = 0; i < queue.length; i++) {
    const k = key(queue[i]);
    const { path } = seen.get(k)!;
    for (const t of TIDS) {
      const n = advance(p, queue[i], t);
      const nk = key(n);
      if (!back.has(nk)) back.set(nk, []);
      back.get(nk)!.push(k);
      if (!seen.has(nk)) { seen.set(nk, { w: n, path: [...path, t] }); queue.push(n); }
    }
  }
  const all = [...seen.values()];
  const proof: Verdict["proof"] = {};

  const both = all.find(({ w }) => inside(p, w, "A") && inside(p, w, "B"));
  if (both) proof.out = both.path;

  // Situations from which somebody can still get in: walk backwards from every "inside" one.
  const alive = new Set<string>();
  const stack = all.filter(({ w }) => inside(p, w, "A") || inside(p, w, "B")).map(({ w }) => key(w));
  while (stack.length) {
    const k = stack.pop()!;
    if (alive.has(k)) continue;
    alive.add(k);
    stack.push(...(back.get(k) ?? []));
  }
  const jam = all.find(({ w }) => !alive.has(key(w)));
  if (jam) proof.in = jam.path;

  proof.all = passedOver(p, all) ?? undefined;
  if (!proof.all) delete proof.all;
  const v: Verdict = { proto: p, states: seen.size, proof, ok: { out: !proof.out, in: !proof.in, all: !proof.all } };
  cache.set(p, v);
  return v;
}

/**
 * Starvation: a loop the two threads can repeat forever in which one thread keeps running, wants in
 * the whole time and never gets in. The other must run too, or be outside and not asking: a thread
 * that is simply never scheduled proves nothing about the lock. Loops where the other thread gets
 * in are preferred, because they are plainer to watch.
 */
function passedOver(p: Proto, all: { w: World; path: Tid[] }[]): Tid[] | null {
  for (const needEntry of [true, false])
    for (const { w: start, path } of all)
      for (const v of TIDS) {
        if (!start[v].want) continue;
        const o = other(v);
        const home = key(start);
        const seen = new Set<string>();
        const queue: { w: World; loop: Tid[]; ran: boolean; oRan: boolean; entered: boolean }[] = [{ w: start, loop: [], ran: false, oRan: false, entered: false }];
        for (let i = 0; i < queue.length; i++) {
          const q = queue[i];
          for (const t of TIDS) {
            const n = advance(p, q.w, t);
            if (!n[v].want) continue;
            const x = {
              w: n, loop: [...q.loop, t], ran: q.ran || t === v, oRan: q.oRan || t === o,
              entered: q.entered || (t === o && inside(p, n, o)),
            };
            const fair = x.ran && (x.oRan || (start[o].pc === 0 && !start[o].want));
            if (key(n) === home && fair && (x.entered || !needEntry)) return [...path, ...x.loop, ...x.loop, ...x.loop, ...x.loop];
            const k = `${key(n)}${+x.ran}${+x.oRan}${+x.entered}`;
            if (!seen.has(k)) { seen.add(k); queue.push(x); }
          }
        }
      }
  return null;
}

/* ---------------- the playground ---------------- */

export type Guess = "both" | "jam" | "fine";
export const ANSWER: Guess = "jam";
export interface TraceItem { id: number; t: Tid; text: string; bad: boolean }

export interface State {
  proto: Proto;
  w: World;
  trace: TraceItem[];
  seq: number;
  /** the run has ended in a failure that no further step can fix */
  over: "both" | "jam" | null;
  paid: number;
  /** times the other thread got in while this one wanted in */
  passed: Record<Tid, number>;
  /** failures the reader has produced, per protocol */
  found: Partial<Record<Proto, Prop[]>>;
  checked: Proto[];
  steps: number;
  guess: Guess | null;
  note: string;
}

export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "proto"; proto: Proto }
  | { type: "step"; t: Tid }
  | { type: "again" }
  | { type: "show"; prop: Prop }
  | { type: "check" }
  | { type: "reset" };

const START_NOTE: Record<Proto, string> = {
  check: "Wait until busy is false, then set it. Step A or B to choose who runs next.",
  raise: "Raise your own flag first, then wait for the other flag to come down.",
  polite: "Raise your flag. If the other flag is up, lower yours and try again.",
  peterson: "Raise your flag, name yourself the victim, then wait only while the other flag is up and you are still the victim.",
  swapped: "The same lines as Peterson, with the first two swapped. Can both get in now?",
};

const freshRun = (proto: Proto) => ({
  proto, w: world(), trace: [] as TraceItem[], over: null, paid: 0, passed: { A: 0, B: 0 }, note: START_NOTE[proto],
});

export function init(): State {
  return { ...freshRun("check"), seq: 0, found: {}, checked: [], steps: 0, guess: null };
}

export const failedAny = (s: State, p: Proto) => (s.found[p]?.length ?? 0) > 0;
export const revealed = (s: State) => (s.found.raise ?? []).includes("in") || s.checked.includes("raise");
export const lineTexts = (p: Proto, t: Tid) => CODE[p].lines.map((l) => l.text(t));

function record(s: State, prop: Prop): State {
  const had = s.found[s.proto] ?? [];
  return had.includes(prop) ? s : { ...s, found: { ...s.found, [s.proto]: [...had, prop] } };
}

function doStep(s: State, t: Tid): State {
  if (s.over) return s;
  const { lines, section } = CODE[s.proto];
  const o = other(t);
  const pc = s.w[t].pc;
  const w = advance(s.proto, s.w, t);
  const entered = w[t].pc === section;
  const spun = w[t].want && w[t].pc <= pc;
  const passed = { ...s.passed };
  if (entered) { passed[t] = 0; if (s.w[o].want) passed[o]++; }
  let n: State = {
    ...s, w, passed, steps: s.steps + 1, seq: s.seq + 1, paid: s.paid + (pc === section ? 1 : 0),
    trace: [...s.trace, { id: s.seq + 1, t, text: `${t}: ${lines[pc].text(t).trim()}`, bad: false }].slice(-24),
    note: entered ? `${t} is in. It may pay the batch.`
      : pc === section ? `${t} paid the batch and now has to leave.`
        : spun ? `${t} looked, was not allowed in, and goes round again.`
          : `${t} ran: ${lines[pc].text(t).trim()}`,
  };
  const mark = (note: string): State => ({ ...n, note, trace: n.trace.map((x, i) => (i === n.trace.length - 1 ? { ...x, bad: true } : x)) });
  if (entered && inside(s.proto, w, o)) {
    n = record({ ...mark("Both threads are inside. The batch is about to be paid twice."), over: "both" }, "out");
  } else if (!canEnter(s.proto, w)) {
    n = record({ ...mark("Each thread now waits for the other. No order of steps from here lets anyone in."), over: "jam" }, "in");
  } else if (passed[o] >= STARVED) {
    n = record(mark(`${t} got in ${passed[o]} times while ${o} kept asking. This can go on forever: ${o} is starving.`), "all");
  }
  return n;
}

/** Can some order of steps from here still let a thread in? */
function canEnter(p: Proto, from: World): boolean {
  const seen = new Set([key(from)]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    if (inside(p, queue[i], "A") || inside(p, queue[i], "B")) return true;
    for (const t of TIDS) {
      const n = advance(p, queue[i], t);
      if (!seen.has(key(n))) { seen.add(key(n)); queue.push(n); }
    }
  }
  return false;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "proto": return { ...s, ...freshRun(a.proto) };
    case "step": return doStep(s, a.t);
    case "again": return { ...s, ...freshRun(s.proto) };
    case "show": {
      const path = verify(s.proto).proof[a.prop];
      if (!path) return s;
      let n: State = { ...s, ...freshRun(s.proto) };
      for (const t of path) n = doStep(n, t);
      return record({ ...n, steps: s.steps }, a.prop);
    }
    case "check": return s.checked.includes(s.proto) ? s : { ...s, checked: [...s.checked, s.proto] };
    case "reset": return init();
  }
}
