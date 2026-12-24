// Purpose: after this, the reader can answer "What is the difference between a thread and a
// process, and why did the state of the process hide that its workers were stuck?"
// Insight: both are tasks made by clone(). Flags decide which tables the new task shares and
// whether it joins the caller's thread group. State belongs to a task, so /proc/PID/status
// shows only the main thread's.
//
// The model: tasks with a TID, a TGID and pointers to a memory object and a file table. Flags
// follow clone(2): CLONE_THREAD needs CLONE_SIGHAND, which needs CLONE_VM, or EINVAL.

export const MAIN = 4127;
export const FLAGS = ["VM", "FILES", "SIGHAND", "THREAD"] as const;
export type Flag = (typeof FLAGS)[number];
export const FLAG_NOTE: Record<Flag, string> = {
  VM: "same memory", FILES: "same open files", SIGHAND: "same signal handlers", THREAD: "same process ID",
};
export const FORK: Flag[] = [];
export const THREAD: Flag[] = [...FLAGS];

export type TState = "S" | "D" | "Z";
export type Guess = "S" | "D" | "both";
export interface Task { tid: number; tgid: number; mm: number; files: number; state: TState; killPending: boolean }
export interface Event { id: number; ok: boolean; text: string; path: string[] }
export interface State {
  tasks: Task[];
  mms: Record<number, number>;
  files: Record<number, number>;
  next: number;
  nextObj: number;
  flags: Flag[];
  storageDown: boolean;
  /** Most tasks of 4127 seen in D while its main thread said S. */
  hidden: number;
  events: Event[];
  nextEvent: number;
  prediction: Guess | null;
}
export type Action =
  | { type: "flags"; flags: Flag[] }
  | { type: "toggle"; flag: Flag }
  | { type: "clone" }
  | { type: "count"; tid: number }
  | { type: "open"; tid: number }
  | { type: "storage" }
  | { type: "kill" }
  | { type: "predict"; value: Guess }
  | { type: "reset" };

export function init(): State {
  return {
    tasks: [{ tid: MAIN, tgid: MAIN, mm: 1, files: 1, state: "S", killPending: false }],
    mms: { 1: 0 }, files: { 1: 3 }, next: MAIN + 1, nextObj: 2,
    flags: THREAD, storageDown: false, hidden: 0, events: [], nextEvent: 1, prediction: null,
  };
}

export const group = (s: State, tgid: number) => s.tasks.filter((t) => t.tgid === tgid);
export const leader = (s: State, tgid = MAIN) => s.tasks.find((t) => t.tid === tgid);
/** What a plain `ls /proc` lists: one directory per thread group. */
export const listed = (s: State) => [...new Set(s.tasks.map((t) => t.tgid))];
export const inD = (s: State) => s.tasks.filter((t) => t.state === "D").length;
export const sharers = (s: State, key: "mm" | "files", id: number) => s.tasks.filter((t) => t.state !== "Z" && t[key] === id).length;
export const MAX_TASKS = 7;

function log(s: State, ok: boolean, text: string, path: string[]): State {
  return { ...s, events: [{ id: s.nextEvent, ok, text, path }, ...s.events].slice(0, 4), nextEvent: s.nextEvent + 1 };
}
/** A main thread that died stays as a zombie until the rest of its group is gone. */
function reap(tasks: Task[]): Task[] {
  return tasks.filter((t) => t.state !== "Z" || tasks.some((x) => x.tgid === t.tgid && x.state !== "Z"));
}
function note(s: State): State {
  if (leader(s)?.state !== "S") return s;
  return { ...s, hidden: Math.max(s.hidden, group(s, MAIN).filter((t) => t.state === "D").length) };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.prediction ? s : { ...s, prediction: a.value };
    case "flags": return { ...s, flags: a.flags };
    case "toggle": return { ...s, flags: FLAGS.filter((f) => (f === a.flag ? !s.flags.includes(f) : s.flags.includes(f))) };
    case "clone": {
      const p = leader(s);
      if (!p || p.state === "Z" || s.tasks.length >= MAX_TASKS) return s;
      const has = (f: Flag) => s.flags.includes(f);
      if (has("THREAD") && !has("SIGHAND")) return log(s, false, "EINVAL: threads of one process must share signal handlers, so CLONE_THREAD needs CLONE_SIGHAND.", ["clone()", "check flags", "EINVAL"]);
      if (has("SIGHAND") && !has("VM")) return log(s, false, "EINVAL: a shared handler is an address in shared memory, so CLONE_SIGHAND needs CLONE_VM.", ["clone()", "check flags", "EINVAL"]);
      const tid = s.next;
      let nextObj = s.nextObj;
      const mms = { ...s.mms }, files = { ...s.files };
      let mm = p.mm, ft = p.files;
      if (!has("VM")) { mm = nextObj++; mms[mm] = s.mms[p.mm]; }
      if (!has("FILES")) { ft = nextObj++; files[ft] = s.files[p.files]; }
      const t: Task = { tid, tgid: has("THREAD") ? p.tgid : tid, mm, files: ft, state: s.storageDown ? "D" : "S", killPending: false };
      const n = note({ ...s, tasks: [...s.tasks, t], mms, files, next: tid + 1, nextObj });
      return log(n, true, has("THREAD")
        ? `Task ${tid} joined process ${p.tgid}. ls /proc does not list it. /proc/${p.tgid}/task does.`
        : `Task ${tid} is its own process, with its own entry in /proc.${has("VM") ? " It still shares memory with 4127." : ""}`,
        ["clone()", "new task_struct", `tid ${tid}`]);
    }
    case "count": {
      const t = s.tasks.find((x) => x.tid === a.tid);
      if (!t || t.state !== "S") return s;
      const n = { ...s, mms: { ...s.mms, [t.mm]: s.mms[t.mm] + 1 } };
      const k = sharers(s, "mm", t.mm);
      return log(n, true, k > 1 ? `Task ${t.tid} wrote to memory that ${k} tasks share. All of them see ${n.mms[t.mm]}.` : `Task ${t.tid} wrote to its own memory. No other task sees it.`, [`${t.tid}`, `mm ${t.mm}`, `count = ${n.mms[t.mm]}`]);
    }
    case "open": {
      const t = s.tasks.find((x) => x.tid === a.tid);
      if (!t || t.state !== "S") return s;
      const n = { ...s, files: { ...s.files, [t.files]: s.files[t.files] + 1 } };
      const k = sharers(s, "files", t.files);
      return log(n, true, k > 1 ? `Descriptor ${s.files[t.files]} is open in the table that ${k} tasks share.` : `Descriptor ${s.files[t.files]} is open in task ${t.tid} only.`, [`${t.tid}`, `files ${t.files}`, `fd ${s.files[t.files]}`]);
    }
    case "storage": {
      if (!s.storageDown) {
        const tasks = s.tasks.map((t) => (t.tid !== MAIN && t.state === "S" ? { ...t, state: "D" as TState } : t));
        const n = note({ ...s, storageDown: true, tasks });
        return log(n, false, `Storage stopped answering. ${inD(n)} worker task${inD(n) === 1 ? "" : "s"} went to D. The main thread only waits for them, so it stays in S.`, ["read()", "storage", "D"]);
      }
      const died = s.tasks.filter((t) => t.killPending).length;
      const tasks = reap(s.tasks.filter((t) => !t.killPending).map((t) => (t.state === "D" ? { ...t, state: "S" as TState } : t)));
      return log({ ...s, storageDown: false, tasks }, true, died ? `Storage answered. The waits ended, and ${died} task${died > 1 ? "s" : ""} took the pending SIGKILL.` : "Storage answered. The tasks in D woke up.", ["storage", "wake", died ? "SIGKILL" : "S"]);
    }
    case "kill": {
      const g = group(s, MAIN).filter((t) => t.state !== "Z");
      if (!g.length) return s;
      const stuck = g.filter((t) => t.state === "D").length;
      const tasks = reap(s.tasks.flatMap((t) => {
        if (t.tgid !== MAIN || t.state === "Z") return [t];
        if (t.state === "D") return [{ ...t, killPending: true }];
        return t.tid === MAIN ? [{ ...t, state: "Z" as TState }] : [];
      }));
      return log({ ...s, tasks }, !stuck, stuck ? `SIGKILL went to every task of 4127. ${stuck} cannot take it until their wait ends, so the process is still there.` : "SIGKILL ended every task that shares the process ID 4127. Tasks with another TGID live on.", ["kill -9 4127", `${g.length} tasks`, stuck ? `${stuck} pending` : "gone"]);
    }
  }
}

/** Guided scenario: four worker threads, then storage dies. */
export const STUCK: Action[] = [{ type: "clone" }, { type: "clone" }, { type: "clone" }, { type: "clone" }, { type: "storage" }];
