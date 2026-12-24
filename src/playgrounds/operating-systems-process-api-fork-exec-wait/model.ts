// Purpose: after this, the reader can answer "Who opens errors.txt when I type
// grep ERROR app.log > errors.txt, and why does a shell need two calls to start one program?"
// Insight: fork makes a process, exec picks its program. Between the two, the child still runs the
// shell's code, so it can change its own descriptors without touching the shell's. After exec that
// code is gone, and the program inherits whatever was wired up.
//
// The reader is the shell and its children, and makes the calls. Any order is allowed.

export type Task = "file" | "pipe";
export type Target = "terminal" | "errors.txt" | "pipe, write end" | "pipe, read end";
export type Prog = "sh" | "grep" | "wc";
export type Call = "fork" | "pipe" | "outFile" | "outPipe" | "inPipe" | "closeEnds" | "execGrep" | "execWc" | "wait";

export interface Proc {
  pid: number;
  prog: Prog;
  fds: Partial<Record<0 | 1 | 3 | 4, Target>>;
  /** live: makes calls. stuck: a program waiting for input. waiting: the shell, inside wait(). */
  state: "live" | "stuck" | "waiting" | "exited";
  /** what it is waiting for, or how it ended */
  note: string;
  reaped: boolean;
}
export type Guess = "shell" | "child" | "grep";
export interface State {
  task: Task;
  procs: Proc[];
  terminal: string[];
  /** null: the file does not exist */
  errors: string[] | null;
  /** lines in the pipe, null before pipe() */
  pipe: number | null;
  calls: number;
  why: string;
  guess: Guess | null;
  /** a program has been started at least once */
  ran: boolean;
  /** calls used by the first working run of each task */
  solved: Partial<Record<Task, number>>;
  /** runs that ended wrong */
  misses: number;
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "task"; task: Task }
  | { type: "call"; pid: number; call: Call }
  | { type: "again" }
  | { type: "reset" };

export const SHELL = 100;
export const LINES = 3;
const shell = (): Proc => ({ pid: SHELL, prog: "sh", fds: { 0: "terminal", 1: "terminal" }, state: "live", note: "", reaped: false });
const fresh = (task: Task) => ({ task, procs: [shell()], terminal: [], errors: null, pipe: null, calls: 0, why: "" });
export const init = (): State => ({ ...fresh("file"), guess: null, ran: false, solved: {}, misses: 0 });

export const nameOf = (p: Proc) => (p.pid === SHELL ? "Shell" : `Child ${p.pid - SHELL}`);
const holds = (p: Proc, t: Target) => p.state !== "exited" && Object.values(p.fds).includes(t);

/** The calls a process can make now. A process that runs another program makes none of ours. */
export function callsOf(s: State, p: Proc): Call[] {
  if (p.state !== "live" || p.prog !== "sh" || verdict(s)) return [];
  const isShell = p.pid === SHELL, ends = 3 in p.fds;
  if (s.task === "file") return isShell ? ["fork", "outFile", "execGrep", "wait"] : ["outFile", "execGrep"];
  if (isShell) return ["pipe", "fork", "closeEnds", "wait"];
  return ends || Object.values(p.fds).some((t) => t.startsWith("pipe")) ? ["outPipe", "inPipe", "closeEnds", "execGrep", "execWc"] : ["execGrep", "execWc"];
}
export function canCall(s: State, p: Proc, call: Call): boolean {
  if (!callsOf(s, p).includes(call)) return false;
  switch (call) {
    case "fork": return s.procs.length < (s.task === "file" ? 2 : 3);
    case "pipe": return s.pipe === null;
    case "outPipe": case "inPipe": case "closeEnds": return 3 in p.fds;
    default: return true;
  }
}

const WHY: Record<Call, string> = {
  fork: "There are two processes now, and both run the shell's code. The child starts with a copy of the descriptors.",
  pipe: "The kernel made a pipe. Its two ends are descriptors 3 and 4 of the shell, and every child forked from now on gets both.",
  outFile: "Descriptor 1 now leads to errors.txt, in this process only.",
  outPipe: "Descriptor 1 now leads into the pipe, in this process only.",
  inPipe: "Descriptor 0 now reads from the pipe, in this process only.",
  closeEnds: "Descriptors 3 and 4 are closed here. Other processes keep theirs.",
  execGrep: "", execWc: "", wait: "",
};

/** Run every started program as far as it can go, and wake a waiting shell. */
function settle(s: State): State {
  const procs = s.procs.map((p) => ({ ...p }));
  let { terminal, errors, pipe } = s;
  const print = (p: Proc, line: string) => {
    const to = p.fds[1];
    if (to === "terminal") terminal = [...terminal, line];
    else if (to === "errors.txt") errors = [...(errors ?? []), line];
  };
  const exit = (p: Proc, note: string) => { p.state = "exited"; p.note = note; p.fds = {}; };
  for (let moved = true; moved;) {
    moved = false;
    for (const p of procs) {
      if (p.state === "exited") continue;
      if (p.prog === "grep") {
        if (p.fds[1] === "pipe, write end") {
          if (procs.some((q) => holds(q, "pipe, read end"))) { pipe = LINES; exit(p, `wrote ${LINES} lines into the pipe`); }
          else exit(p, "killed: nobody can read the pipe");
        } else {
          const to = p.fds[1];
          for (let i = 1; i <= LINES; i++) print(p, `ERROR line ${i}`);
          exit(p, `wrote ${LINES} lines to ${to === "terminal" ? "the terminal" : to}`);
        }
        moved = true;
      } else if (p.prog === "wc") {
        if (p.fds[0] === "pipe, read end") {
          const writers = procs.filter((q) => holds(q, "pipe, write end"));
          if (!writers.length) { print(p, String(pipe ?? 0)); exit(p, `counted ${pipe ?? 0} lines`); moved = true; }
          else { p.state = "stuck"; p.note = `waits for the end of the input. ${writers.map((q) => (q === p ? "It holds" : `${nameOf(q)} holds`)).join(" and ")} a write end`; }
        } else { p.state = "stuck"; p.note = "waits for you to type something"; }
      } else if (p.state === "waiting" && procs.every((q) => q === p || q.state === "exited")) {
        for (const q of procs) if (q !== p) q.reaped = true;
        p.state = "live"; p.note = "";
        print(p, "$ ");
        moved = true;
      }
    }
  }
  return { ...s, procs, terminal, errors, pipe };
}

export interface Verdict { good: boolean; title: string; why: string }
/** How the run ended, or null while something can still happen. */
export function verdict(s: State): Verdict | null {
  const sh = s.procs[0], kids = s.procs.slice(1);
  const bad = (title: string, why: string): Verdict => ({ good: false, title, why });
  if (sh.prog !== "sh") return bad("Your shell is gone", "exec does not start a new process. It replaced the shell with grep, and when grep finished, nobody was left to show a prompt.");
  if (sh.state === "waiting" && kids.every((k) => k.state === "exited" || k.state === "stuck")) {
    const k = kids.find((q) => q.state === "stuck")!;
    if (k.fds[0] === "terminal") return bad("wc waits for your keyboard", "Nothing connected its descriptor 0 to the pipe, so it still reads the terminal.");
    if (holds(sh, "pipe, write end")) return bad("Nothing moves any more", "The shell waits for wc. wc waits for the end of its input, and that comes only when every write end is closed. The shell still holds one.");
    return bad("wc waits for itself", "It still holds a write end of the pipe it reads from, so the end of the input never comes.");
  }
  if (!kids.length || !kids.every((k) => k.reaped)) return null;
  if (sh.fds[1] !== "terminal") return bad("The prompt went into errors.txt", "You redirected the shell itself. grep inherited that and wrote to the right place, but so does the shell now, for every command that follows.");
  if (s.task === "file") {
    return s.errors?.length ? { good: true, title: "errors.txt has the 3 lines", why: "The child changed its own descriptor 1 and then became grep. grep wrote to descriptor 1 as always. The shell's descriptors never changed." }
      : bad("The lines are on the terminal", "By the time grep ran, nobody had touched descriptor 1. After exec the shell's code is gone from the child, so it is too late.");
  }
  if (s.terminal[0] === String(LINES)) return { good: true, title: "wc counted 3 lines", why: "Two children, each wired in the gap between fork and exec. Neither program knows that the other exists." };
  return bad("The pipeline is not connected", kids.some((k) => k.prog === "wc") ? "wc ran, and the lines from grep never reached it." : "Only one program ran. A pipeline needs a child for each.");
}

function call(s: State, pid: number, c: Call): State {
  const at = s.procs.findIndex((p) => p.pid === pid);
  const p = s.procs[at];
  if (!p || !canCall(s, p, c)) return s;
  const set = (patch: Partial<Proc>, rest: Partial<State> = {}): State =>
    ({ ...s, ...rest, calls: s.calls + 1, why: WHY[c], procs: s.procs.map((q, i) => (i === at ? { ...q, ...patch } : q)) });
  switch (c) {
    case "fork": return { ...s, calls: s.calls + 1, why: WHY.fork, procs: [...s.procs, { ...p, pid: SHELL + s.procs.length, fds: { ...p.fds } }] };
    case "pipe": return set({ fds: { ...p.fds, 3: "pipe, read end", 4: "pipe, write end" } }, { pipe: 0 });
    case "outFile": return set({ fds: { ...p.fds, 1: "errors.txt" } }, { errors: [] });
    case "outPipe": return set({ fds: { ...p.fds, 1: "pipe, write end" } });
    case "inPipe": return set({ fds: { ...p.fds, 0: "pipe, read end" } });
    case "closeEnds": { const { 0: a, 1: b } = p.fds; return settle(set({ fds: { 0: a, 1: b } })); }
    case "execGrep": case "execWc": {
      const prog = c === "execGrep" ? "grep" : "wc";
      const next = settle(set({ prog }, { ran: true }));
      const q = next.procs[at];
      return { ...next, why: `${nameOf(p)} is ${prog} now, with the same process ID and the same descriptors. ${q.state === "exited" ? `It ${q.note.startsWith("killed") ? "was " : ""}${q.note} and exited.` : `It ${q.note}.`}` };
    }
    case "wait": {
      if (s.procs.length === 1) return set({}, { why: "There is no child to wait for, so wait returns an error at once." });
      const next = settle(set({ state: "waiting", note: "waits for its children" }));
      return { ...next, why: next.procs[at].state === "live" ? "Every child has exited. The shell has their exit statuses and prints its prompt." : "The shell sleeps until its children exit." };
    }
  }
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "task": return { ...s, ...fresh(a.task) };
    case "again": return { ...s, ...fresh(s.task) };
    case "reset": return init();
    case "call": {
      const next = call(s, a.pid, a.call);
      const v = next === s ? null : verdict(next);
      if (!v) return next;
      return v.good ? { ...next, solved: { ...s.solved, [s.task]: s.solved[s.task] ?? next.calls } } : { ...next, misses: s.misses + 1 };
    }
  }
}
