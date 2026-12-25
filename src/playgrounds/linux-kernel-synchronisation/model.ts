// Kernel synchronisation: which lock belongs here?
//
// After this, the reader can answer: what may the holder of each kind of lock do, why can an
// interrupt handler wait for ever for a plain spinlock, and when can readers go without a lock?
//
// Every outcome is worked out from three facts about the data and the rules of the four locks.

export type CaseId = "counter" | "queue" | "config" | "routes";
export interface Case { name: string; who: string; /** an interrupt handler touches it too */ irq: boolean; /** the holder has to wait for something */ sleeps: boolean; /** read all the time, changed rarely, behind a pointer */ readMostly: boolean }
export const CASES: Record<CaseId, Case> = {
  counter: { name: "Packet counter", who: "A system call reads and clears it. The interrupt handler of the network card adds to it.", irq: true, sleeps: false, readMostly: false },
  queue: { name: "Run list", who: "Tasks on several CPUs add and remove entries, a few instructions each time.", irq: false, sleeps: false, readMostly: false },
  config: { name: "Settings", who: "A task holds the lock while it reads the new settings from the disk.", irq: false, sleeps: true, readMostly: false },
  routes: { name: "Routing table", who: "Four CPUs look up a route for every packet. A route changes about once a minute.", irq: false, sleeps: false, readMostly: true },
};
export const CASE_IDS = Object.keys(CASES) as CaseId[];

export type LockId = "mutex" | "spin" | "irqsave" | "rcu";
export const LOCKS: Record<LockId, { name: string; code: string }> = {
  mutex: { name: "Mutex", code: "mutex_lock" },
  spin: { name: "Spinlock", code: "spin_lock" },
  irqsave: { name: "Spinlock, interrupts off", code: "spin_lock_irqsave" },
  rcu: { name: "RCU", code: "rcu_read_lock" },
};
export const LOCK_IDS = Object.keys(LOCKS) as LockId[];

export type Verdict = "good" | "slow" | "wrong" | "stuck";
export interface Outcome { verdict: Verdict; steps: string[]; say: string }

export function outcome(c: CaseId, l: LockId): Outcome {
  const { irq, sleeps, readMostly } = CASES[c];
  if (l === "rcu") {
    if (!readMostly) return { verdict: "wrong", steps: ["CPU 0 reads the old value", "CPU 1 reads the old value", "Both write, and one change is lost"], say: "RCU protects readers from writers. Here everybody writes, and nothing keeps the writers apart." };
    return { verdict: "good", steps: ["Four CPUs read at the same time", "A writer swaps the pointer", "The old table is freed after the last reader"], say: "No reader waits, and none writes to shared memory. The writer pays with a copy." };
  }
  if (l === "mutex") {
    if (irq) return { verdict: "wrong", steps: ["The system call takes the mutex", "The handler interrupts it and finds the mutex taken", "The handler would have to sleep, and may not"], say: "An interrupt handler is not a task. It cannot be put to sleep and woken up again." };
    if (sleeps) return { verdict: "good", steps: ["The task takes the mutex", "It sleeps until the disk answers", "Others sleep as well, and their CPUs do other work"], say: "The wait may be long, and it costs no CPU time." };
    return { verdict: "slow", steps: ["CPU 0 is inside for a few instructions", "CPU 1 finds the mutex taken", "Under load, tasks go to sleep and are woken up for almost nothing"], say: readMostly ? "It is correct, but only one CPU can look up a route at a time." : "It is correct. For so few instructions, going to sleep costs more than the wait, although the kernel spins for a moment first." };
  }
  if (sleeps) return { verdict: "stuck", steps: ["The task takes the spinlock", "It waits for the disk and gives up the CPU", "Every other CPU that wants the lock spins and does nothing else"], say: "Whoever holds a spinlock may not sleep. The next task on the same CPU may even want the same lock, and then nothing goes on at all." };
  if (irq && l === "spin") return { verdict: "stuck", steps: ["The system call takes the spinlock on CPU 0", "The network card interrupts CPU 0", "The handler spins for the lock. Its holder waits for the handler to end"], say: "Both are on the same CPU. The holder cannot go on before the handler is done, and the handler waits for the holder. It lasts for ever." };
  if (readMostly) return { verdict: "slow", steps: ["CPU 0 looks up a route", "CPUs 1, 2 and 3 spin", "The next one gets the lock"], say: "It is correct, and four CPUs look up as many routes as one." };
  if (irq) return { verdict: "good", steps: ["The system call turns interrupts off on CPU 0 and takes the lock", "The network card has to wait for a moment", "The lock is free again, interrupts are on, the handler runs"], say: "The handler can no longer come in between on this CPU. On another CPU it spins for a moment, and that is fine." };
  return l === "spin" ? { verdict: "good", steps: ["CPU 0 is inside for a few instructions", "CPU 1 spins for a moment", "CPU 1 gets the lock"], say: "The wait is shorter than going to sleep and waking up would be." }
    : { verdict: "slow", steps: ["CPU 0 turns interrupts off and takes the lock", "CPU 1 spins for a moment", "Interrupts on CPU 0 have to wait without a reason"], say: "It is correct. No handler touches this list, so interrupts are delayed for nothing." };
}

export type Guess = "short" | "ever" | "first";
export interface State { guess: Guess | null; c: CaseId; picks: Record<CaseId, LockId | null>; stuckSeen: boolean }
export type Action = { type: "guess"; value: Guess } | { type: "case"; value: CaseId } | { type: "lock"; value: LockId } | { type: "reset" };
export const init = (): State => ({ guess: null, c: "counter", picks: { counter: null, queue: null, config: null, routes: null }, stuckSeen: false });
export const revealed = (s: State) => s.stuckSeen;
export const solved = (s: State) => CASE_IDS.filter((c) => s.picks[c] && outcome(c, s.picks[c]!).verdict === "good").length;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "case": return { ...s, c: a.value };
    case "lock": return { ...s, picks: { ...s.picks, [s.c]: a.value }, stuckSeen: s.stuckSeen || (s.c === "counter" && a.value === "spin") };
    case "reset": return init();
  }
}
