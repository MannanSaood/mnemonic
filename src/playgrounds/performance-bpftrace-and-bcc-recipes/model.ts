// bpftrace recipes: time something by pairing a start event with an end event.
//
// After this, the reader can answer: when I time something with two probes, what do I store the
// start time under, and why does @start[tid] work for system calls and fail for disk requests?
//
// Three questions, each with a short stream of events on one busy host, in milliseconds. Every
// event has a time, the thread that is on the CPU at that moment, and fields of its own. The model
// runs the usual two-probe script over the stream with the key the reader picks: a start stores
// its time, an end looks it up, and deletes it. The truth is known, so each answer can be marked.
// The streams are made up; which thread is on the CPU follows the kernel. Pure, tested.

export type QId = "syscall" | "disk" | "runq";
export type Key = "none" | "tid" | "event";
export interface Ev { t: number; kind: "start" | "end"; tid: number; id: string; what: string; field: string }
export interface Question { id: QId; name: string; ask: string; start: string; end: string; eventKey: [string, string | null]; unit: string; events: Ev[]; why: Record<Key, string> }

/** `id` is the truth: which start belongs to which end. The script never sees it. */
export const QUESTIONS: Question[] = [
  {
    id: "syscall", name: "A system call", ask: "How long does each fdatasync() take?", unit: "call",
    start: "sys_enter_fdatasync", end: "sys_exit_fdatasync", eventKey: ["args.fd", null],
    events: [
      { t: 0, kind: "start", tid: 71, id: "a", what: "71 calls", field: "fd 5" },
      { t: 4, kind: "start", tid: 72, id: "b", what: "72 calls", field: "fd 5" },
      { t: 6, kind: "end", tid: 71, id: "a", what: "71 returns", field: "ret 0" },
      { t: 28, kind: "end", tid: 72, id: "b", what: "72 returns", field: "ret 0" },
      { t: 30, kind: "start", tid: 71, id: "c", what: "71 calls", field: "fd 5" },
      { t: 31, kind: "end", tid: 71, id: "c", what: "71 returns", field: "ret 0" },
    ],
    why: {
      none: "One shared slot. The second thread wrote its start over the first one, so the first call to end got the wrong start.",
      tid: "A thread that makes a system call is the thread that returns from it, and it can be in only one at a time. The thread id joins the two events.",
      event: "The exit event has no fd. It carries only the return value, so nothing in it says which call this was, and bpftrace refuses the script.",
    },
  },
  {
    id: "disk", name: "A disk request", ask: "How long does each disk request take?", unit: "request",
    start: "block_rq_issue", end: "block_rq_complete", eventKey: ["args.sector", "args.sector"],
    events: [
      { t: 0, kind: "start", tid: 71, id: "a", what: "71 issues", field: "sector 800" },
      { t: 1, kind: "start", tid: 72, id: "b", what: "72 issues", field: "sector 96" },
      { t: 2, kind: "start", tid: 71, id: "c", what: "71 issues", field: "sector 512" },
      { t: 3, kind: "end", tid: 71, id: "b", what: "disk is done", field: "sector 96" },
      { t: 22, kind: "end", tid: 0, id: "a", what: "disk is done", field: "sector 800" },
      { t: 24, kind: "end", tid: 72, id: "c", what: "disk is done", field: "sector 512" },
    ],
    why: {
      none: "One shared slot. Three requests were under way together, and the last one to start overwrote the others.",
      tid: "The disk interrupts whichever thread is on the CPU at that moment. Its id says nothing about the request, so the script pairs strangers or finds no start.",
      event: "Both events name the sector. Whoever is on the CPU when the disk answers, the sector leads back to the right start.",
    },
  },
  {
    id: "runq", name: "A wait for a CPU", ask: "How long does a woken thread wait for a CPU?", unit: "wait",
    start: "sched_wakeup", end: "sched_switch", eventKey: ["args.pid", "args.next_pid"],
    events: [
      { t: 0, kind: "start", tid: 0, id: "a", what: "71 is woken", field: "pid 71" },
      { t: 1, kind: "end", tid: 0, id: "a", what: "71 gets the CPU", field: "next_pid 71" },
      { t: 2, kind: "start", tid: 71, id: "b", what: "72 is woken", field: "pid 72" },
      { t: 4, kind: "start", tid: 71, id: "c", what: "73 is woken", field: "pid 73" },
      { t: 22, kind: "end", tid: 71, id: "b", what: "72 gets the CPU", field: "next_pid 72" },
      { t: 25, kind: "end", tid: 72, id: "c", what: "73 gets the CPU", field: "next_pid 73" },
    ],
    why: {
      none: "One shared slot. It is right only while one thread at a time is waiting, which is when you have no problem.",
      tid: "At a wakeup, tid is the thread that does the waking. At a switch, it is the one being taken off the CPU. Neither is the thread that waited.",
      event: "The first event calls the waiting thread pid and the second calls it next_pid. Two names, one thread, so the pair is right.",
    },
  },
];
export const question = (id: QId) => QUESTIONS.find((q) => q.id === id)!;

export interface Row { ev: Ev; slot: string | null; did: string; measured: number | null; truth: number | null; verdict: "stored" | "right" | "wrong" | "missing" }
export interface Run { refused: boolean; rows: Row[]; right: number; wrong: number; missing: number; measured: number[]; truth: number[] }

const slotOf = (ev: Ev, key: Key) => (key === "none" ? "" : key === "tid" ? String(ev.tid) : ev.field.split(" ")[1]);

export function run(id: QId, key: Key): Run {
  const q = question(id);
  const refused = key === "event" && q.eventKey[1] === null;
  const map = new Map<string, number>(), began = new Map<string, number>();
  const rows = q.events.map((ev): Row => {
    if (ev.kind === "start") began.set(ev.id, ev.t);
    const truth = ev.kind === "end" ? ev.t - began.get(ev.id)! : null;
    if (refused) return { ev, slot: null, did: "not running", measured: null, truth, verdict: ev.kind === "start" ? "stored" : "missing" };
    const slot = slotOf(ev, key), at = map.get(slot), name = key === "none" ? "@start" : `@start[${slot}]`;
    if (ev.kind === "start") {
      map.set(slot, ev.t);
      return { ev, slot, did: `${name} = ${ev.t}${at === undefined ? "" : ` over ${at}`}`, measured: null, truth, verdict: "stored" };
    }
    if (at === undefined) return { ev, slot, did: `${name} is empty`, measured: null, truth, verdict: "missing" };
    map.delete(slot);
    const measured = ev.t - at;
    return { ev, slot, did: `${ev.t} - ${at}`, measured, truth, verdict: measured === truth ? "right" : "wrong" };
  });
  const ends = rows.filter((r) => r.ev.kind === "end");
  const n = (v: Row["verdict"]) => ends.filter((r) => r.verdict === v).length;
  return { refused, rows, right: n("right"), wrong: n("wrong"), missing: n("missing"), measured: ends.flatMap((r) => (r.measured === null ? [] : [r.measured])), truth: ends.map((r) => r.truth!) };
}

/** What hist() does with whole milliseconds: 0, 1, [2,4), [4,8), [8,16), [16,32). */
export const BUCKETS = ["0", "1", "2-3", "4-7", "8-15", "16-31"];
export const bucket = (ms: number) => (ms <= 0 ? 0 : Math.min(BUCKETS.length - 1, Math.floor(Math.log2(ms)) + 1));
export const hist = (values: number[]) => BUCKETS.map((_, i) => values.filter((v) => bucket(v) === i).length);

export function script(id: QId, key: Key): string[] {
  const q = question(id), group = id === "syscall" ? "syscalls" : id === "disk" ? "block" : "sched";
  const k = (i: 0 | 1) => (key === "none" ? "" : key === "tid" ? "tid" : q.eventKey[i] ?? "args.fd");
  const slot = (i: 0 | 1) => (key === "none" ? "@start" : `@start[${k(i)}]`);
  return [
    `tracepoint:${group}:${q.start} { ${slot(0)} = nsecs; }`,
    `tracepoint:${group}:${q.end} /${slot(1)}/ {`,
    `  @ms = hist((nsecs - ${slot(1)}) / 1000000);`,
    `  delete(@start${key === "none" ? "" : `, ${k(1)}`});`,
    "}",
  ];
}

export type Guess = "right" | "nothing" | "wrong";
export interface State { q: QId; key: Key; guess: Guess | null; tried: `${QId}:${Key}`[] }
export type Action = { type: "guess"; value: Guess } | { type: "question"; id: QId } | { type: "key"; key: Key } | { type: "reset" };
export const init = (): State => ({ q: "syscall", key: "tid", guess: null, tried: ["syscall:tid"] });

export const revealed = (s: State) => s.tried.includes("disk:tid");
/** Questions for which the reader has found a key that gets every pair right. */
export const solved = (s: State) => QUESTIONS.filter((q) => s.tried.some((t) => { const [id, key] = t.split(":") as [QId, Key]; return id === q.id && run(id, key).right === 3; })).map((q) => q.id);

const see = (s: State): State => { const t = `${s.q}:${s.key}` as const; return s.tried.includes(t) ? s : { ...s, tried: [...s.tried, t] }; };
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "question": return see({ ...s, q: a.id });
    case "key": return see({ ...s, key: a.key });
    case "reset": return init();
  }
}
