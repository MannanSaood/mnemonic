// A customer's program does one thing 1,000 times, in a container, in a virtual machine with
// hardware support, or in one without. The reader sees which layer answers, and how far a kernel bug reaches.
//
// Purpose. After this, the reader can answer: "Who answers this program, and who falls with it?"
// In a container the shared host kernel. In a VM the program's own kernel, and only a few requests get out.
//
// Round figures chosen for the model: 0.2 µs for a system call, 2 µs for a stop in the hypervisor,
// 0.3 µs for the kernel's own work. The disk's time is left out. It is the same everywhere.

export const TIMES = 1000;
export const CALL_US = 0.2, EXIT_US = 2, WORK_US = 0.3;
export type Mode = "box" | "vm" | "old";
export const MODES: Record<Mode, string> = { box: "container", vm: "VM", old: "VM, no hardware help" };
export type Op = "read" | "memory" | "disk" | "bug";
export const OPS: Record<Op, string> = { read: "read a cached file", memory: "map a page of memory", disk: "write to the disk", bug: "use a kernel bug" };
export type Layer = "program" | "guest" | "hyper" | "host";
export const LAYERS: Record<Mode, Layer[]> = { box: ["program", "host"], vm: ["program", "guest", "hyper", "host"], old: ["program", "guest", "hyper", "host"] };
export const LAYER_NAMES: Record<Layer, string> = { program: "customer A's program", guest: "customer A's kernel", hyper: "hypervisor", host: "host kernel" };
export const CUSTOMERS = ["A", "B", "C"] as const;

/** Stops in the hypervisor for one operation.
 *  Without hardware help each system call and each return from it goes through the hypervisor (2),
 *  a page-table write traps once more, and the disk is an imitated controller with 4 registers.
 *  With hardware help only the shared device needs the host: one bell for each request. */
const EXITS: Record<Mode, Record<Exclude<Op, "bug">, number>> = {
  box: { read: 0, memory: 0, disk: 0 },
  vm: { read: 0, memory: 0, disk: 1 },
  old: { read: 2, memory: 3, disk: 6 },
};
export interface Setting { mode: Mode; op: Op }
export interface Outcome { path: Layer[]; exits: number; hostCalls: number; us: number; /** customers whose data the attacker can reach */ open: string[] }

export function run({ mode, op }: Setting): Outcome {
  if (op === "bug") {
    return { path: mode === "box" ? ["program", "host"] : ["program", "guest"], exits: 0, hostCalls: 0, us: 0, open: mode === "box" ? [...CUSTOMERS] : ["A"] };
  }
  const exits = EXITS[mode][op] * TIMES;
  const path: Layer[] = mode === "box" ? ["program", "host"]
    : op === "disk" ? ["program", "guest", "hyper", "host"]
    : exits ? ["program", "hyper", "guest"] : ["program", "guest"];
  return { path, exits, hostCalls: mode === "box" ? TIMES : 0, us: Math.round(TIMES * (CALL_US + WORK_US) + exits * EXIT_US), open: [] };
}

export function verdict(s: Setting): { good: boolean; text: string } {
  const o = run(s);
  if (s.op === "bug") return s.mode === "box"
    ? { good: false, text: "The bug is in the host's kernel, and that kernel serves everybody. The attacker can reach all three customers." }
    : { good: true, text: "The bug is in customer A's own kernel. B and C have others. To get further, the attacker needs a second bug, in the hypervisor." };
  if (s.mode === "box") return { good: true, text: `The host's kernel answers all ${TIMES.toLocaleString("en-US")} calls itself. Fast, and it means that the program talks directly to the kernel that everybody shares.` };
  if (!o.exits) return { good: true, text: "The hypervisor never ran. The processor switches between the program and the guest's kernel on its own, as fast as in a container." };
  if (s.mode === "vm") return { good: true, text: `${o.exits.toLocaleString("en-US")} stops in the hypervisor. The disk is shared, so each request has to leave the VM once.` };
  return { good: false, text: `${o.exits.toLocaleString("en-US")} stops in the hypervisor. The guest's kernel has no real privileges, so the hypervisor has to step in ${o.exits / TIMES} times for each operation.` };
}

export type Guess = "0" | "1000" | "2000";
export const ANSWER: Guess = "0";
export interface State extends Setting { guess: Guess | null; tried: Setting[] }
export type Action = { type: "guess"; guess: Guess } | { type: "mode"; mode: Mode } | { type: "op"; op: Op } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ mode: "vm", op: "read", guess: null, tried: [] });
export const same = (a: Setting, b: Setting) => a.mode === b.mode && a.op === b.op;
export const isRun = (s: State) => s.tried.some((t) => same(t, s));
export const revealed = (s: State) => s.tried.some((t) => t.mode === "vm" && t.op === "read");
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "mode": return { ...s, mode: a.mode };
    case "op": return { ...s, op: a.op };
    case "run": return isRun(s) ? s : { ...s, tried: [...s.tried, { mode: s.mode, op: s.op }] };
    case "reset": return init();
  }
}
