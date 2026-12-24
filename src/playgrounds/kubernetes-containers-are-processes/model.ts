// A container is a process with a view: a deploy job runs on a build host next to PostgreSQL and
// the payments API. Four pieces turn the job's process into a container. The reader removes any of
// them and the same six commands run again, shown from inside the job and from the host.
//
// After this, the reader can answer: which piece of a container hides or limits what, and what
// leaks through when it is missing? (PID namespace: other processes cannot be signalled. Own root
// with its own /proc: host files and the host's process list are gone. Network namespace: own ports
// and loopback. Memory cgroup: the job is killed at its limit instead of a neighbour. No piece
// hides the kernel or takes the process off the host's process list.)
//
// Simplified: the job runs as root with no user namespace; "own root" includes mounting a new /proc
// inside it, as runtimes do; there is no swap; when the whole host runs out of memory the kernel is
// modelled as killing the process that holds the most.

export const PIECES = ["pid", "root", "net", "mem"] as const;
export type Piece = (typeof PIECES)[number];
export type Config = Record<Piece, boolean>;

export const PIECE: Record<Piece, { name: string; how: string }> = {
  pid: { name: "PID namespace", how: "CLONE_NEWPID" },
  root: { name: "Own root + /proc", how: "CLONE_NEWNS, new root" },
  net: { name: "Network namespace", how: "CLONE_NEWNET" },
  mem: { name: "Memory cgroup", how: "memory.max" },
};

export const HOST_MB = 8192;
export const JOB_PID = 4127;
export interface Proc { pid: number; name: string; mb: number }
export const NEIGHBOURS: Proc[] = [
  { pid: 1, name: "systemd + others", mb: 412 },
  { pid: 812, name: "postgres", mb: 4096 },
  { pid: 944, name: "payments-api", mb: 900 },
  { pid: 1203, name: "job-runner", mb: 180 },
];
export const FREE_MB = HOST_MB - NEIGHBOURS.reduce((a, p) => a + p.mb, 0);

export interface State {
  started: boolean;
  on: Config;
  /** MB the job's script tries to use. */
  hog: number;
  /** memory.max in MB. */
  limit: number;
  /** Every leak the reader has caused so far. */
  seen: Partial<Record<ProbeId, true>>;
}
export type ProbeId = "ps" | "kill" | "files" | "port" | "memory" | "kernel";
export interface Probe {
  id: ProbeId;
  cmd: string;
  inside: string;
  host: string;
  /** The job reached something outside itself. */
  leak: boolean;
  /** Why, in one line. */
  why: string;
}

export type Action =
  | { type: "start" }
  | { type: "toggle"; piece: Piece }
  | { type: "all"; on: boolean }
  | { type: "hog"; mb: number }
  | { type: "limit"; mb: number }
  | { type: "reset" };

export const init = (): State => ({
  started: false, on: { pid: true, root: true, net: true, mem: true }, hog: 3000, limit: 256, seen: {},
});

export type MemoryEnd = "fits" | "job-killed" | "neighbour-killed";

/** What happens when the job tries to use `hog` MB. */
export function memory(s: Pick<State, "on" | "hog" | "limit">): { end: MemoryEnd; victim: string | null; peak: number } {
  if (s.on.mem && s.hog > s.limit) return { end: "job-killed", victim: "job", peak: s.limit };
  if (s.hog <= FREE_MB) return { end: "fits", victim: null, peak: s.hog };
  // The host is full. The largest process goes; the job holds everything that was free.
  const largest = [...NEIGHBOURS].sort((a, b) => b.mb - a.mb)[0];
  return FREE_MB > largest.mb
    ? { end: "job-killed", victim: "job", peak: FREE_MB }
    : { end: "neighbour-killed", victim: largest.name, peak: s.hog };
}

/** The process list `ps` prints inside the job. It reads /proc, so it depends on whose /proc is mounted. */
export function insidePs(on: Config): string[] {
  if (on.pid && on.root) return ["1 sh", "7 ps"];
  return [...NEIGHBOURS.map((p) => `${p.pid} ${p.name}`), `${JOB_PID} sh`];
}

export function probes(s: Pick<State, "on" | "hog" | "limit">): Probe[] {
  const { on } = s;
  const list = insidePs(on);
  const m = memory(s);
  return [
    {
      id: "ps", cmd: "ps", leak: !(on.pid && on.root),
      inside: list.join(" · "),
      host: `The job is PID ${JOB_PID} in the host's list, whatever it sees itself.`,
      why: on.pid && on.root ? "Its /proc was mounted inside its own PID namespace, so it lists only its own processes."
        : on.pid ? "The job is PID 1 in its own namespace, but ps reads /proc, and this is still the host's /proc."
          : "Without a PID namespace the job shares the host's process IDs.",
    },
    {
      id: "kill", cmd: "kill 812", leak: !on.pid,
      inside: on.pid ? "No such process" : "(no output: signal sent)",
      host: on.pid ? "PostgreSQL is untouched." : "PostgreSQL received SIGTERM from the job.",
      why: on.pid ? "The number 812 means nothing inside the job's PID namespace, even if ps can still list it." : "The job runs as root and can name any process on the host.",
    },
    {
      id: "files", cmd: "cat /srv/runner/deploy.key", leak: !on.root,
      inside: on.root ? "No such file or directory" : "-----BEGIN PRIVATE KEY----- …",
      host: on.root ? "The key is on the host's disk, outside the job's root." : "The job has read the runner's deploy key.",
      why: on.root ? "The job's / is a different directory tree, so the host's files have no path it can name." : "The job's / is the host's /.",
    },
    {
      id: "port", cmd: "listen on :8080", leak: !on.net,
      inside: on.net ? "listening on :8080" : "address already in use",
      host: on.net ? "The payments API still owns the host's :8080." : "The payments API has :8080, and the job can also reach PostgreSQL on 127.0.0.1:5432.",
      why: on.net ? "Ports and loopback belong to a network namespace, and the job has its own." : "One network namespace, one set of ports, one loopback.",
    },
    {
      id: "memory", cmd: `use ${s.hog} MB`, leak: !on.mem,
      inside: m.end === "job-killed" ? `Killed at ${m.peak} MB (exit 137)` : `got ${s.hog} MB`,
      host: m.end === "neighbour-killed" ? `The host ran out of memory and the kernel killed ${m.victim}.`
        : m.end === "job-killed" ? "The kernel killed only the job. Every neighbour kept its memory."
          : `${FREE_MB - s.hog} MB left for everyone else.`,
      why: on.mem ? "The cgroup counts the job's memory and stops it at memory.max." : "Nothing counts the job's memory, so it can take whatever the host has.",
    },
    {
      id: "kernel", cmd: "uname -r", leak: false,
      inside: "the host's kernel version", host: "The same kernel serves the job and every neighbour.",
      why: "No piece hides this. There is one kernel, which is what makes this a process and not a virtual machine.",
    },
  ];
}

export const leaks = (s: Pick<State, "on" | "hog" | "limit">) => probes(s).filter((p) => p.leak);

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));

function note(s: State): State {
  if (!s.started) return s;
  const seen = { ...s.seen };
  for (const p of leaks(s)) seen[p.id] = true;
  return { ...s, seen };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "start": return note({ ...s, started: true });
    case "toggle": return note({ ...s, on: { ...s.on, [a.piece]: !s.on[a.piece] } });
    case "all": return note({ ...s, on: { pid: a.on, root: a.on, net: a.on, mem: a.on } });
    case "hog": return note({ ...s, hog: clamp(a.mb, 100, 6000) });
    case "limit": return note({ ...s, limit: clamp(a.mb, 64, 2048) });
    case "reset": return init();
  }
}
