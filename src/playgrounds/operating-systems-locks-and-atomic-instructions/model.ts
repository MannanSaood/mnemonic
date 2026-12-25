// Purpose: after this, the reader can answer "Who knows that somebody sleeps on a lock, and why
// must a thread that was just woken take the lock as if others still sleep?"
// Insight: the kernel does not know that the lock exists. The number in memory is the only thing
// that tells the unlocker to call the kernel. A woken thread cannot see whether others sleep, so
// it keeps the mark. The price is one call for nothing, and the gain is that nobody is forgotten.

export type Version = "always" | "restart" | "keep";
export const VERSIONS: Version[] = ["restart", "keep", "always"];
export const VERSION_LABEL: Record<Version, string> = {
  restart: "2 = sleepers, woken writes 1",
  keep: "2 = sleepers, woken writes 2",
  always: "No mark, always call",
};
export type Pc = "try" | "mark" | "sleep" | "asleep" | "unlock" | "wake" | "done";
export type Guess = "queue" | "forgotten" | "notice";
export const NAMES = ["A", "B", "C"] as const;

export interface Machine {
  word: 0 | 1 | 2;
  pc: Pc[];
  /** Threads that sleep in the kernel, in the order in which they came. */
  queue: number[];
  calls: number;
  empty: number; // wake calls that found nobody
}
export interface State extends Machine {
  version: Version;
  note: string;
  guess: Guess | null;
  /** Versions in which the reader left a thread asleep beside a free lock. */
  forgotIn: Version[];
  finishedIn: Version[];
  calledFor: Partial<Record<Version, number>>; // calls in the last finished run
  counted: boolean;
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "version"; version: Version }
  | { type: "step"; who: number }
  | { type: "setup" }
  | { type: "count" }
  | { type: "reset" };

export const machine = (threads = 3): Machine => ({ word: 0, pc: Array<Pc>(threads).fill("try"), queue: [], calls: 0, empty: 0 });
export const init = (): State => ({ ...machine(), version: "restart", note: "", guess: null, forgotIn: [], finishedIn: [], calledFor: {}, counted: false });

/** Everyone who is awake has finished, and somebody still sleeps. Nobody will ever call. */
export const forgotten = (m: Machine) => m.pc.includes("asleep") && m.pc.every((p) => p === "asleep" || p === "done");
export const finished = (m: Machine) => m.pc.every((p) => p === "done");
export const canRun = (m: Machine, who: number) => m.pc[who] !== "asleep" && m.pc[who] !== "done";

/** One atomic instruction or one system call of one thread. */
export function run(m: Machine, version: Version, who: number): { m: Machine; note: string } {
  const at = m.pc[who], name = NAMES[who];
  const to = (pc: Pc, change: Partial<Machine>, note: string) => ({ m: { ...m, ...change, pc: m.pc.map((p, i) => (i === who ? pc : p)) }, note });
  switch (at) {
    case "try":
      if (m.word === 0) return to("unlock", { word: 1 }, `${name} finds 0 and writes 1. The lock is taken, and the kernel was not asked.`);
      return to(version === "always" ? "sleep" : "mark", {}, `${name} finds ${m.word}. The lock is taken.`);
    case "mark":
      if (m.word === 0) return to("unlock", { word: 2 }, `${name} swaps in a 2 and gets a 0 back. The lock is free, so ${name} has it now.`);
      return to("sleep", { word: 2 }, `${name} swaps in a 2: somebody is about to sleep.`);
    case "sleep": {
      const expected = version === "always" ? 1 : 2;
      if (m.word !== expected) return to(version === "always" ? "try" : "mark", { calls: m.calls + 1 }, `The kernel compares, finds ${m.word}, and does not let ${name} sleep.`);
      return to("asleep", { calls: m.calls + 1, queue: [...m.queue, who] }, `The kernel puts ${name} in its queue.`);
    }
    case "unlock": {
      const call = version === "always" || m.word === 2;
      return to(call ? "wake" : "done", { word: 0 }, call ? `${name} writes 0${version === "always" ? "" : " and finds a 2"}. It has to call the kernel.` : `${name} writes 0 and finds a 1. Nobody sleeps, says the number, so ${name} makes no call.`);
    }
    case "wake": {
      const [first, ...rest] = m.queue;
      if (first === undefined) return to("done", { calls: m.calls + 1, empty: m.empty + 1 }, "The kernel finds nobody. That call was for nothing.");
      const pc = m.pc.map((p, i) => (i === who ? "done" : i === first ? (version === "keep" ? "mark" : "try") : p)) as Pc[];
      return { m: { ...m, pc, queue: rest, calls: m.calls + 1 }, note: `The kernel wakes ${NAMES[first]}. It does not have the lock yet and has to try for it.` };
    }
    default:
      return { m, note: "" };
  }
}

/** A takes the lock, then B and C go to sleep. */
export const SETUP = (version: Version) => (version === "always" ? [0, 1, 1, 2, 2] : [0, 1, 1, 1, 2, 2, 2]);

function advance(s: State, who: number): State {
  if (!canRun(s, who)) return s;
  const { m, note } = run(s, s.version, who);
  const next = { ...s, ...m, note };
  if (forgotten(next)) return { ...next, forgotIn: [...new Set([...s.forgotIn, s.version])] };
  if (finished(next)) return { ...next, finishedIn: [...new Set([...s.finishedIn, s.version])], calledFor: { ...s.calledFor, [s.version]: next.calls } };
  return next;
}

/** Every order in which three threads can take their steps, and how many of them forget a thread. */
export function orders(version: Version): { all: number; bad: number } {
  const seen = new Map<string, { all: number; bad: number }>();
  const go = (m: Machine): { all: number; bad: number } => {
    if (finished(m)) return { all: 1, bad: 0 };
    if (forgotten(m)) return { all: 1, bad: 1 };
    const key = `${m.word}|${m.pc}|${m.queue}`;
    const known = seen.get(key);
    if (known) return known;
    const sum = { all: 0, bad: 0 };
    m.pc.forEach((_, i) => {
      if (!canRun(m, i)) return;
      const r = go(run(m, version, i).m);
      sum.all += r.all;
      sum.bad += r.bad;
    });
    seen.set(key, sum);
    return sum;
  };
  return go(machine());
}

/** System calls when one thread alone takes and frees the lock again and again. */
export function quietCalls(version: Version, times: number): number {
  let calls = 0;
  for (let i = 0; i < times; i++) {
    let m = machine(1);
    while (canRun(m, 0)) m = run(m, version, 0).m;
    calls += m.calls;
  }
  return calls;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "version": return { ...s, ...machine(), note: "", version: a.version };
    case "step": return advance(s, a.who);
    case "setup": return SETUP(s.version).reduce(advance, { ...s, ...machine(), note: "" });
    case "count": return { ...s, counted: true };
    case "reset": return init();
  }
}
