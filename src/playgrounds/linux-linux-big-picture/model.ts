// Purpose: after this, the reader can answer "Downloads are slow. Which part of the kernel do I
// look at first?"
// Insight: every step of a request lands in one kernel subsystem, and each subsystem reports on
// itself. The symptom "slow" is the same four times; the subsystem is different each time, so
// one habitual fix (more cores) helps only when the scheduler was the problem.
//
// The model: one invoice download as eight steps with fixed healthy costs, and four tickets that
// each slow one step. All times are made up but in realistic proportion. Pure, no browser needed.

export type Sub = "net" | "sched" | "vfs" | "mem" | "block";
export type Lane = Sub | "user";
export type TicketId = "archive" | "report" | "limit" | "customer";
export type Guess = "0" | "1" | "2" | "4";

export const SUBS: Record<Sub, { name: string; job: string }> = {
  net: { name: "Network", job: "sockets, TCP, packets" },
  sched: { name: "Scheduler", job: "which thread gets a core" },
  vfs: { name: "VFS and page cache", job: "paths, open files, cached pages" },
  mem: { name: "Memory", job: "pages for buffers and heaps" },
  block: { name: "Block layer", job: "queues in front of the disk" },
};

export interface StepDef { id: string; call: string; lane: Lane; us: number; what: string }
export const STEPS: StepDef[] = [
  { id: "recv", call: "read(socket)", lane: "net", us: 40, what: "The packets arrived earlier. TCP put the bytes in the socket's receive buffer, and this call copies them out." },
  { id: "wake", call: "worker thread wakes", lane: "sched", us: 10, what: "The thread was asleep waiting for the socket. The scheduler picks a core and puts it back on." },
  { id: "open", call: "open(8841.pdf)", lane: "vfs", us: 15, what: "The VFS walks the path one name at a time, checks permissions and returns a descriptor." },
  { id: "buffer", call: "touch a 200 KB buffer", lane: "mem", us: 30, what: "The first touch of each new page faults, and memory management finds a free page." },
  { id: "read", call: "read(file)", lane: "vfs", us: 40, what: "The VFS looks in the page cache. Cached pages are copied straight to the buffer." },
  { id: "disk", call: "fetch missing pages", lane: "block", us: 0, what: "Only for pages that are not cached. The block layer queues a request to the disk and the thread sleeps." },
  { id: "tls", call: "encrypt the response", lane: "user", us: 400, what: "Your own code. No kernel subsystem is involved, only CPU time." },
  { id: "send", call: "write(socket)", lane: "net", us: 45, what: "The bytes go into the socket's send buffer. If it is full, the thread waits for the client to acknowledge some." },
];

export interface Ticket {
  id: TicketId; label: string; story: string; cpu: number; culprit: Sub; step: string; us: number;
  coresUs: number; fix: string;
  /** What each subsystem's own report shows during the incident. */
  evidence: Record<Sub, { cmd: string; out: string; verdict: string }>;
}

const psi = (what: "cpu" | "io" | "memory", avg10: string) =>
  ({ cmd: `head -1 /proc/pressure/${what}`, out: `some avg10=${avg10} …` });
const CALM = {
  net: { cmd: "ss -tn", out: "ESTAB  Recv-Q 0  Send-Q 0", verdict: "Empty queues. Clients take bytes as fast as you send them." },
  sched: { ...psi("cpu", "0.80"), verdict: "Tasks waited for a core 0.8% of the time. Not this." },
  vfs: { cmd: "cat /proc/sys/fs/file-nr", out: "1184  0  9223372036854775807", verdict: "1,184 open files, no limit near. Path lookups come from memory. Not this." },
  mem: { ...psi("memory", "0.00"), verdict: "Nobody waited for memory." },
  block: { ...psi("io", "0.40"), verdict: "Almost no waiting on storage." },
};

export const TICKETS: Ticket[] = [
  {
    id: "archive", label: "Ticket A", story: "Finance now keeps invoices for seven years. Recent invoices are fast. Old ones are slow.",
    cpu: 18, culprit: "block", step: "disk", us: 220_000, coresUs: 220_000,
    fix: "Old invoices are not in the page cache, so each one waits for the disk. A faster volume or more RAM for the cache fixes it.",
    evidence: { ...CALM, block: { ...psi("io", "46.10"), verdict: "Some task was waiting on storage 46% of the time. The disk queue is where the request sits." } },
  },
  {
    id: "report", label: "Ticket B", story: "Since the nightly report moved to this host, every route is slow, even /health.",
    cpu: 100, culprit: "sched", step: "wake", us: 45_000, coresUs: 10,
    fix: "The report's threads want every core, so your worker is ready but waits its turn. Move the report, cap it, or add cores.",
    evidence: { ...CALM, sched: { ...psi("cpu", "71.30"), verdict: "Some task was ready and had no core 71% of the time." } },
  },
  {
    id: "limit", label: "Ticket C", story: "A new release caches customer logos in the heap. Requests that build big responses stall now and then.",
    cpu: 35, culprit: "mem", step: "buffer", us: 60_000, coresUs: 60_000,
    fix: "The container is at its memory limit, so asking for a page first makes the kernel free one. Shrink the cache or raise the limit.",
    evidence: { ...CALM, mem: { ...psi("memory", "28.40"), verdict: "Some task was waiting for memory 28% of the time. The kernel is freeing pages before it can hand them out." } },
  },
  {
    id: "customer", label: "Ticket D", story: "One customer on a poor mobile link says downloads take a second. Nobody else complains.",
    cpu: 12, culprit: "net", step: "send", us: 900_000, coresUs: 900_000,
    fix: "The send buffer is full until the client acknowledges data. The host is healthy. Send fewer bytes, or let a CDN near the client hold the connection.",
    evidence: { ...CALM, net: { cmd: "ss -tn", out: "ESTAB  Recv-Q 0  Send-Q 187392", verdict: "183 KB sent and not yet acknowledged. The pressure files stay quiet, because no task waits for CPU, memory or disk." } },
  },
];
export const ticketOf = (id: TicketId) => TICKETS.find((t) => t.id === id)!;

/** Time per step in µs, for a ticket as reported or after the reader adds cores. */
export function trace(t: Ticket, cores: boolean, fixed = false): { step: StepDef; us: number }[] {
  return STEPS.map((step) => ({ step, us: !fixed && step.id === t.step ? (cores ? t.coresUs : t.us) : step.us }));
}
export const total = (tr: { us: number }[]) => tr.reduce((s, x) => s + x.us, 0);
export const HEALTHY_US = STEPS.reduce((s, x) => s + x.us, 0);
export const ms = (us: number) => (us >= 10_000 ? `${Math.round(us / 1000)} ms` : us >= 1000 ? `${(us / 1000).toFixed(1)} ms` : `${us} µs`);

export interface State {
  ticket: TicketId;
  step: string;
  looks: Record<TicketId, Sub[]>;
  cores: Record<TicketId, boolean>;
  prediction: Guess | null;
}
export type Action =
  | { type: "ticket"; id: TicketId }
  | { type: "step"; id: string }
  | { type: "look"; sub: Sub }
  | { type: "cores" }
  | { type: "predict"; value: Guess }
  | { type: "reset" };

export function init(): State {
  return {
    ticket: "archive", step: "recv", prediction: null,
    looks: { archive: [], report: [], limit: [], customer: [] },
    cores: { archive: false, report: false, limit: false, customer: false },
  };
}

export const solved = (s: State, id: TicketId) => s.looks[id].includes(ticketOf(id).culprit);
export const solvedCount = (s: State) => TICKETS.filter((t) => solved(s, t.id)).length;
export const coresTried = (s: State) => TICKETS.filter((t) => s.cores[t.id]);
export const coresHelped = (s: State) => coresTried(s).filter((t) => t.coresUs < t.us).length;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.prediction ? s : { ...s, prediction: a.value };
    case "ticket": return { ...s, ticket: a.id, step: "recv" };
    case "step": return { ...s, step: a.id };
    case "cores": return { ...s, cores: { ...s.cores, [s.ticket]: true } };
    case "look": {
      const seen = s.looks[s.ticket];
      if (seen.includes(a.sub) || solved(s, s.ticket)) return s;
      const next = { ...s, looks: { ...s.looks, [s.ticket]: [...seen, a.sub] } };
      const t = ticketOf(s.ticket);
      return a.sub === t.culprit ? { ...next, step: t.step } : next;
    }
  }
}
