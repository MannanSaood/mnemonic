// Load average: two hosts with the same load of 30 and different trouble, and a host of your own.
//
// After this, the reader can answer: a host with 8 CPUs has a load of 30. Should I buy CPUs, and what
// do I have to look at before I know?
// Insight: on Linux the load counts tasks that run, wait for a CPU or wait for the disk. It is one count
// of three things, smoothed over time. Pressure stall information keeps CPU and disk apart.
//
// The smoothing uses the kernel's own constants (include/linux/sched/loadavg.h and kernel/sched/psi.c):
// a load sample every 5 s, a pressure sample every 2 s. "some" pressure follows the formula in psi.c:
// waiting tasks divided by min(tasks, CPUs), at most 100%.
// Simplified: a CPU task always wants a CPU, and a disk task is always waiting for the disk.
// Pure functions, tested.

export const TASKS = 30;
export const CPUS = 8;
export const MAX_CPUS = 32;

/** What the tasks of a host want at this moment. */
export interface Mix { cpu: number; disk: number }
export interface View { running: number; queued: number; disk: number; busy: number; count: number; psiCpu: number; psiIo: number }

export function look(m: Mix, cpus: number): View {
  const running = Math.min(m.cpu, cpus), queued = m.cpu - running, count = m.cpu + m.disk;
  const threads = Math.max(1, Math.min(count, cpus));
  return { running, queued, disk: m.disk, busy: running / cpus, count, psiCpu: Math.min(queued / threads, 1), psiIo: Math.min(m.disk / threads, 1) };
}

// ---- part 1: two hosts, one alarm
export type HostId = "a" | "b";
export interface Host { cpus: number; diskFixed: boolean; open: boolean }
export const MIX: Record<HostId, Mix> = { a: { cpu: TASKS, disk: 0 }, b: { cpu: 0, disk: TASKS } };
export const hostView = (id: HostId, h: Host): View => look({ cpu: MIX[id].cpu, disk: h.diskFixed ? 0 : MIX[id].disk }, h.cpus);
/** Tasks that make no progress right now. */
export const stuck = (v: View) => v.queued + v.disk;

// ---- part 2: your own host, over time
const DECAY = [1884, 2014, 2037].map((x) => x / 2048); // 1, 5 and 15 minutes, one step per 5 s
const PSI_DECAY = 1677 / 2048;                         // avg10, one step per 2 s
export interface Point { t: number; count: number; load: [number, number, number] }
export interface Lab { mix: Mix; t: number; load: [number, number, number]; psiCpu: number; psiIo: number; points: Point[] }

export function advance(l: Lab, seconds: number): Lab {
  const v = look(l.mix, CPUS), load: [number, number, number] = [...l.load], points = [...l.points];
  let { t, psiCpu, psiIo } = l;
  for (let i = 0; i < seconds; i++) {
    t++;
    if (t % 5 === 0) {
      for (const k of [0, 1, 2]) load[k] = load[k] * DECAY[k] + v.count * (1 - DECAY[k]);
      points.push({ t, count: v.count, load: [...load] });
    }
    if (t % 2 === 0) {
      psiCpu = psiCpu * PSI_DECAY + v.psiCpu * (1 - PSI_DECAY);
      psiIo = psiIo * PSI_DECAY + v.psiIo * (1 - PSI_DECAY);
    }
  }
  return { ...l, t, load, psiCpu, psiIo, points: points.slice(-SHOWN) };
}
export const SHOWN = 240; // 20 minutes of samples

export type Trend = "rising" | "falling" | "steady";
export function trend([one, , fifteen]: readonly number[]): Trend {
  return one > fifteen + 1 ? "rising" : one < fifteen - 1 ? "falling" : "steady";
}

export type GoalId = "idle" | "late" | "echo";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "idle", text: "A 1-minute load above 24 while every CPU is idle" },
  { id: "late", text: "30 tasks stuck right now, and a 1-minute load still below 8" },
  { id: "echo", text: "Nothing runs or waits any more, and the 15-minute load is still above 8" },
];
export function met(l: Lab): GoalId[] {
  const v = look(l.mix, CPUS), out: GoalId[] = [];
  if (l.load[0] > 24 && v.running === 0) out.push("idle");
  if (l.t > 0 && v.disk === TASKS && l.load[0] < 8) out.push("late");
  if (v.count === 0 && l.load[2] > 8) out.push("echo");
  return out;
}

export type Guess = "full" | "idle" | "unknown";
export interface State { guess: Guess | null; hosts: Record<HostId, Host>; lab: Lab; goals: GoalId[] }
export type Action =
  | { type: "guess"; value: Guess } | { type: "open"; id: HostId } | { type: "cpus"; id: HostId } | { type: "disk"; id: HostId }
  | { type: "mix"; patch: Partial<Mix> } | { type: "advance"; seconds: number } | { type: "reset" };

const LAB: Lab = { mix: { cpu: 0, disk: 0 }, t: 0, load: [0, 0, 0], psiCpu: 0, psiIo: 0, points: [] };
const HOST: Host = { cpus: CPUS, diskFixed: false, open: false };
export const init = (): State => ({ guess: null, hosts: { a: HOST, b: HOST }, lab: LAB, goals: [] });

export function step(s: State, a: Action): State {
  const host = (id: HostId, patch: Partial<Host>) => ({ ...s, hosts: { ...s.hosts, [id]: { ...s.hosts[id], ...patch } } });
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "open": return host(a.id, { open: true });
    case "cpus": return s.hosts[a.id].open ? host(a.id, { cpus: Math.min(MAX_CPUS, s.hosts[a.id].cpus * 2) }) : s;
    case "disk": return s.hosts[a.id].open ? host(a.id, { diskFixed: true }) : s;
    case "mix": return { ...s, lab: { ...s.lab, mix: { ...s.lab.mix, ...a.patch } } };
    case "advance": {
      const lab = advance(s.lab, a.seconds);
      return { ...s, lab, goals: [...new Set([...s.goals, ...met(lab)])] };
    }
    case "reset": return init();
  }
}
export const revealed = (s: State) => s.hosts.b.open;
export const bought = (h: Host) => h.cpus - CPUS;
