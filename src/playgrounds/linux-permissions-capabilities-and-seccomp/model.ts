// Purpose: after this, the reader can answer "An intruder now runs code inside my service. What can
// that code still do, and which setting decides it?"
// Insight: root is a bundle of separate powers, so keep only the one the program needs. That still
// leaves every system call open that needs no power at all, and only a filter closes those.
//
// The model: one service, and the checks the kernel makes for each request, in this order: the
// system call filter, then the capability or the file's permission bits. Simplified: five of the
// roughly forty capabilities, one path per attempt, /etc/shadow readable by its owner, no user namespaces and no security modules.
// Taking a capability away here means from every set, the bounding set included.

export const CAPS = ["bind", "read", "module", "time", "ptrace"] as const;
export type Cap = (typeof CAPS)[number];
export const CAP: Record<Cap, { name: string; does: string }> = {
  bind: { name: "CAP_NET_BIND_SERVICE", does: "open ports below 1024" },
  read: { name: "CAP_DAC_READ_SEARCH", does: "read any file" },
  module: { name: "CAP_SYS_MODULE", does: "load kernel modules" },
  time: { name: "CAP_SYS_TIME", does: "set the clock" },
  ptrace: { name: "CAP_SYS_PTRACE", does: "inspect any process" },
};
export type User = "root" | "app";
export type Filter = "none" | "deny" | "allow";
export type Guess = "module" | "shadow" | "bug";
export type JobId = "port" | "upload" | "convert";
export type TryId = "module" | "clock" | "trace" | "shadow" | "helper" | "bug" | "own";
export type Gate = "filter" | "capability" | "file permissions" | "no_new_privs";

interface Request { label: string; call: string; needs?: Cap; file?: "root" | "app" }
export const JOBS: Record<JobId, Request> = {
  port: { label: "Listen on port 443", call: "bind", needs: "bind" },
  upload: { label: "Read an uploaded PDF", call: "openat", file: "app" },
  convert: { label: "Start the PDF converter", call: "execve" },
};
export const TRIES: Record<TryId, Request> = {
  module: { label: "Load a kernel module", call: "finit_module", needs: "module" },
  clock: { label: "Set the clock", call: "clock_settime", needs: "time" },
  trace: { label: "Read the database's memory", call: "ptrace", needs: "ptrace" },
  shadow: { label: "Read /etc/shadow", call: "openat", file: "root" },
  helper: { label: "Become root through an old sudo with a bug", call: "execve" },
  bug: { label: "Attack a kernel bug in a call we never use", call: "keyctl" },
  own: { label: "Read the uploads of all merchants", call: "openat", file: "app" },
};
export const JOB_IDS = Object.keys(JOBS) as JobId[];
export const TRY_IDS = Object.keys(TRIES) as TryId[];
/** What someone listed as dangerous. Nobody thought of keyctl. */
export const DENIED = ["finit_module", "clock_settime", "ptrace", "mount"];
/** What the service was seen to use. */
export const ALLOWED = ["bind", "openat", "execve", "read", "write", "mmap"];

export interface State { user: User; caps: Cap[]; nnp: boolean; filter: Filter; released: boolean; prediction: Guess | null }
export type Action =
  | { type: "predict"; value: Guess }
  | { type: "release" }
  | { type: "user"; value: User }
  | { type: "cap"; cap: Cap }
  | { type: "nnp" }
  | { type: "filter"; value: Filter }
  | { type: "reset" };

export const init = (): State => ({ user: "app", caps: ["bind"], nnp: false, filter: "none", released: false, prediction: null });
export const AS_ROOT: State = { ...init(), user: "root", caps: [...CAPS] };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.released ? s : { ...s, prediction: a.value };
    case "release": return { ...s, released: true };
    // Leaving user 0 clears the capabilities, and root starts with all of them.
    case "user": return a.value === s.user ? s : { ...s, user: a.value, caps: a.value === "root" ? [...CAPS] : [] };
    case "cap": return { ...s, caps: CAPS.filter((c) => (c === a.cap ? !s.caps.includes(c) : s.caps.includes(c))) };
    case "nnp": return { ...s, nnp: !s.nnp };
    case "filter": return { ...s, filter: a.value };
  }
}

export interface Verdict { ok: boolean; gate: Gate | null; why: string }
const no = (gate: Gate, why: string): Verdict => ({ ok: false, gate, why });
const yes = (why: string): Verdict => ({ ok: true, gate: null, why });

/** One request, through the checks in the kernel's order. */
export function decide(s: State, r: Request): Verdict {
  if (s.filter === "deny" && DENIED.includes(r.call)) return no("filter", `${r.call} is on the deny list`);
  if (s.filter === "allow" && !ALLOWED.includes(r.call)) return no("filter", `${r.call} is not on the allow list`);
  if (r.needs) return s.caps.includes(r.needs) ? yes(`has ${CAP[r.needs].name}`) : no("capability", `needs ${CAP[r.needs].name}`);
  if (r.file) {
    if (s.user === r.file) return yes("the process owns the file");
    return s.caps.includes("read") ? yes(`${CAP.read.name} skips the file's permissions`) : no("file permissions", `the file belongs to ${r.file === "root" ? "root" : "the service's user"}`);
  }
  return yes("needs no special right");
}
export function attempt(s: State, id: TryId): Verdict {
  const v = decide(s, TRIES[id]);
  if (id !== "helper" || !v.ok) return v;
  if (s.user === "root") return yes("the process is user 0 already");
  return s.nnp ? no("no_new_privs", "sudo starts, but as the same user") : yes("sudo's set-user-ID bit makes it start as root");
}
export const works = (s: State) => TRY_IDS.filter((id) => attempt(s, id).ok);
export const jobsDone = (s: State) => JOB_IDS.filter((id) => decide(s, JOBS[id]).ok);
