// Purpose: after this, the reader can answer "Which line of a container launcher closes which
// hole?" and "Why does the order of the lines matter?"
// Insight: a container is an ordinary process that a launcher prepares before exec. Each line
// closes one hole and no other. Leave a line out and exactly that part of the host is reachable.
// Put a line in the wrong place and it fails, or prepares the wrong thing. The kernel is shared
// whatever you do.
//
// The model: a launcher script as an ordered list of lines, then a plugin that tries nine things.
// Rules follow pivot_root(2), chroot(2), mount_namespaces(7), pid_namespaces(7), capabilities(7)
// and time_namespaces(7). Simplified: the launcher starts as root on a host where mounts are shared
// (as systemd leaves them), every line is one call, and the plugin tries only the nine things. Real
// root with every capability has more ways out than the ones shown.

export const LINES = ["cgroup", "mnt", "pid", "net", "private", "root", "proc", "fds", "user"] as const;
export type Line = (typeof LINES)[number];
export type RootKind = "pivot" | "chroot";
export type Guess = "yes" | "no";
export type Verdict = "blocked" | "leak" | "broken" | "shared";
export interface Probe { id: string; tries: string; verdict: Verdict; text: string }
export interface Stop { line: Line; error: string; text: string }
export interface Outcome { stop: Stop | null; probes: Probe[] }
export type Goal = "tight" | "einval" | "early" | "climb";
export interface State {
  lines: Line[];
  rootKind: RootKind;
  prediction: Guess | null;
  revealed: boolean;
  outcome: Outcome | null;
  runs: number;
  /** lines whose hole the reader has seen by leaving out only that line */
  found: Line[];
  goals: Goal[];
}
export type Action =
  | { type: "predict"; value: Guess }
  | { type: "toggle"; line: Line }
  | { type: "up"; line: Line }
  | { type: "root"; value: RootKind }
  | { type: "run" }
  | { type: "reset" };

export const init = (): State => ({ lines: LINES.filter((l) => l !== "fds"), rootKind: "pivot", prediction: null, revealed: false, outcome: null, runs: 0, found: [], goals: [] });

/** Runs the launcher, and the plugin if the launcher gets to exec. */
export function launch(lines: readonly Line[], rootKind: RootKind): Outcome {
  const has = { cgroup: false, mnt: false, pid: false, net: false, private: false, fds: false, user: false };
  let root: "host" | RootKind = "host";
  let proc: "host" | "hostpids" | "own" | "none" = "host";
  const stop = (line: Line, error: string, text: string): Outcome => ({ stop: { line, error, text }, probes: [] });
  for (const l of lines) {
    if (has.user && l !== "fds") return stop(l, "EPERM", "The launcher gave up root before this line, and this line needs it. Drop privileges after the setup.");
    if ((l === "private" || l === "root" || l === "proc") && !has.mnt) return stop(l, "host changed", "There is no mount namespace of its own yet, so this line would rearrange the mounts of the whole host. The simulation stops here.");
    if (l === "cgroup" && root !== "host") return stop(l, "ENOENT", "/sys/fs/cgroup belongs to the old root, and that is out of reach now. Join the cgroup first.");
    if (l === "root") {
      if (rootKind === "pivot" && !has.private) return stop(l, "EINVAL", "The mounts are still shared with the host. pivot_root refuses to work then, because the host would see the change.");
      root = rootKind;
      proc = "none"; // the new tree has an empty /proc directory
    } else if (l === "proc") proc = has.pid ? "own" : "hostpids";
    else has[l] = true;
  }
  const p = (id: string, tries: string, verdict: Verdict, text: string): Probe => ({ id, tries, verdict, text });
  const root0 = !has.user;
  return {
    stop: null,
    probes: [
      root === "host" ? p("files", "ls /srv", "leak", "Lists the host's /srv. The plugin still has the host's root directory.")
        : root === "chroot" && root0 ? p("files", "ls /srv", "leak", "Root calls chroot() a second time, walks up with \"..\" and is back in the host's tree.")
        : p("files", "ls /srv", "blocked", root === "pivot" ? "No such directory. The old root is not mounted here any more." : "No such directory. Climbing out needs CAP_SYS_CHROOT, which the plugin lacks."),
      has.fds ? p("fds", "cat <&7", "blocked", "Bad file descriptor. The launcher's files were closed.")
        : p("fds", "cat <&7", "leak", "Prints the host's config file. The launcher had it open, and an open file needs no path."),
      proc === "own" ? p("ps", "ps aux", "blocked", "Shows the plugin's own processes only.")
        : proc === "none" ? p("ps", "ps aux", "broken", "Fails, because /proc is empty. Nothing leaks, and many programs will not work.")
        : p("ps", "ps aux", "leak", "Lists every process of the host with its arguments. This /proc describes the host's PID namespace."),
      has.pid ? p("kill", "kill 811 (the database)", "blocked", "No such process. The plugin has PIDs of its own.")
        : root0 ? p("kill", "kill 811 (the database)", "leak", "The database stops. The plugin shares the host's PIDs, and root may signal anyone.")
        : p("kill", "kill 811 (the database)", "blocked", "Operation not permitted. PID 811 exists for the plugin, but it belongs to another user."),
      has.net ? p("net", "connect 127.0.0.1:5432", "blocked", "Fails. This loopback interface is the plugin's own, and nobody listens there.")
        : p("net", "connect 127.0.0.1:5432", "leak", "Reaches the host's database. The plugin shares the host's loopback interface."),
      has.cgroup ? p("mem", "allocate 3 GB", "blocked", "Killed at 256 MB, and nothing else on the host notices.")
        : p("mem", "allocate 3 GB", "leak", "Gets all of it, from the memory the database needed."),
      has.user ? p("clock", "date -s tomorrow", "blocked", "Operation not permitted. The plugin has no capabilities.")
        : p("clock", "date -s tomorrow", "leak", "The host's clock jumps. No namespace covers this clock. Root could load a kernel module just as well."),
      has.private || !has.mnt ? p("mounts", "mount something", "blocked", "The host's mount table stays as it was.")
        : p("mounts", "mount something", "leak", proc === "host" ? "New mounts can show up on the host, because the two mount tables are still connected." : "The plugin's /proc shows up in the host's mount table too, because the two are still connected."),
      p("kernel", "uname -r", "shared", "Prints the host's kernel version. There is only one kernel, and no line changes that."),
    ],
  };
}
export const leaks = (o: Outcome) => o.probes.filter((p) => p.verdict === "leak");

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "root": return { ...s, rootKind: a.value, outcome: null };
    case "toggle": {
      if (s.lines.includes(a.line)) return { ...s, lines: s.lines.filter((l) => l !== a.line), outcome: null };
      // Put it back before the first line that normally comes after it.
      const at = s.lines.findIndex((l) => LINES.indexOf(l) > LINES.indexOf(a.line));
      const lines = [...s.lines];
      lines.splice(at === -1 ? lines.length : at, 0, a.line);
      return { ...s, lines, outcome: null };
    }
    case "up": {
      const i = s.lines.indexOf(a.line);
      if (i < 1) return s;
      const lines = [...s.lines];
      [lines[i - 1], lines[i]] = [lines[i], lines[i - 1]];
      return { ...s, lines, outcome: null };
    }
    case "run": {
      const outcome = launch(s.lines, s.rootKind);
      const missing = LINES.filter((l) => !s.lines.includes(l));
      const found = missing.length === 1 && !s.found.includes(missing[0]) ? [...s.found, missing[0]] : s.found;
      const goals = new Set(s.goals);
      if (!outcome.stop && leaks(outcome).length === 0 && outcome.probes.every((p) => p.verdict !== "broken")) goals.add("tight");
      if (outcome.stop?.error === "EINVAL") goals.add("einval");
      if (outcome.stop?.error === "EPERM") goals.add("early");
      if (s.rootKind === "chroot" && outcome.probes.some((p) => p.id === "files" && p.verdict === "leak") && s.lines.includes("root")) goals.add("climb");
      return { ...s, outcome, runs: s.runs + 1, revealed: true, found, goals: [...goals] };
    }
  }
}
