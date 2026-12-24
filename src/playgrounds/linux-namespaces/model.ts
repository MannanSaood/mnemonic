// Purpose: after this, the reader can answer "I called unshare with CLONE_NEWPID. Why is my PID the
// same, and why does fork fail later with 'Cannot allocate memory'?" and "How do I use another
// process's network without its files?"
// Insight: each namespace answers one question for a process, and each is chosen on its own. The
// answers for mounts and network change for the caller at once. The answer to "what is my PID" is
// fixed when a process is created, so a new PID namespace shows only in children.
//
// The model: a runner on a host with a billing container. Rules follow pid_namespaces(7),
// unshare(2) and setns(2). Simplified: mounts never propagate between mount namespaces, the runner
// is privileged and has one thread, and the other namespace kinds are left out.

export const KINDS = ["pid", "mnt", "net"] as const;
export type Kind = (typeof KINDS)[number];
export const FLAG: Record<Kind, string> = { pid: "CLONE_NEWPID", mnt: "CLONE_NEWNS", net: "CLONE_NEWNET" };
export type Flags = Record<Kind, boolean>;
export type Guess = "both" | "net" | "pid";
export interface Ns { id: string; kind: Kind; parent: string | null; nextPid: number; init: string | null; dead: boolean; mounts: string[]; links: string[] }
export interface Proc { key: string; name: string; ns: Record<Kind, string>; forChildren: string; pids: Record<string, number> }
export interface Event { id: number; ok: boolean; text: string; path: string[] }
export type Goal = "pidonly" | "borrow" | "enomem";
export interface State {
  ns: Record<string, Ns>;
  procs: Proc[];
  flags: Flags;
  prediction: Guess | null;
  revealed: boolean;
  goals: Goal[];
  created: number;
  nextNs: number;
  nextChild: number;
  events: Event[];
  nextEvent: number;
}
export type Action =
  | { type: "predict"; value: Guess }
  | { type: "flag"; kind: Kind }
  | { type: "unshare" }
  | { type: "clone" }
  | { type: "fork" }
  | { type: "setns" }
  | { type: "mount" }
  | { type: "kill"; key: string }
  | { type: "reset" };

export const MAX_CHILDREN = 3;
const mk = (id: string, kind: Kind, parent: string | null, extra: Partial<Ns> = {}): Ns => ({ id, kind, parent, nextPid: 1, init: null, dead: false, mounts: [], links: [], ...extra });

export function init(): State {
  const host = { pid: "host-pid", mnt: "host-mnt", net: "host-net" };
  return {
    ns: {
      "host-pid": mk("host-pid", "pid", null, { nextPid: 1201, init: "init" }),
      "host-mnt": mk("host-mnt", "mnt", null, { mounts: ["/", "/data"] }),
      "host-net": mk("host-net", "net", null, { links: ["lo", "eth0 10.0.0.5"] }),
      "billing-pid": mk("billing-pid", "pid", "host-pid", { nextPid: 2, init: "billing" }),
      "billing-mnt": mk("billing-mnt", "mnt", null, { mounts: ["/ (image)"] }),
      "billing-net": mk("billing-net", "net", null, { links: ["lo", "eth0 10.8.0.7"] }),
    },
    procs: [
      { key: "init", name: "init", ns: host, forChildren: "host-pid", pids: { "host-pid": 1 } },
      { key: "runner", name: "runner", ns: host, forChildren: "host-pid", pids: { "host-pid": 900 } },
      { key: "billing", name: "billing", ns: { pid: "billing-pid", mnt: "billing-mnt", net: "billing-net" }, forChildren: "billing-pid", pids: { "host-pid": 1043, "billing-pid": 1 } },
    ],
    flags: { pid: true, mnt: false, net: true },
    prediction: null, revealed: false, goals: [], created: 0, nextNs: 1, nextChild: 1, events: [], nextEvent: 1,
  };
}

export const proc = (s: State, key: string) => s.procs.find((p) => p.key === key);
/** getpid(): the number in the namespace the process was created in. */
export const pidOf = (p: Proc) => p.pids[p.ns.pid];
/** Processes p can name with a PID: those in its own PID namespace and below. */
export const sees = (s: State, p: Proc) => s.procs.filter((q) => p.ns.pid in q.pids).map((q) => ({ pid: q.pids[p.ns.pid], name: q.name })).sort((a, b) => a.pid - b.pid);
export const children = (s: State) => s.procs.filter((p) => p.key.startsWith("child"));
export const chosen = (s: State) => KINDS.filter((k) => s.flags[k]);

function log(s: State, ok: boolean, text: string, path: string[]): State {
  return { ...s, events: [{ id: s.nextEvent, ok, text, path }, ...s.events].slice(0, 4), nextEvent: s.nextEvent + 1 };
}
const setRunner = (s: State, change: Partial<Proc>): State => ({ ...s, procs: s.procs.map((p) => (p.key === "runner" ? { ...p, ...change } : p)) });

/** Creates one namespace per kind. A mount namespace starts as a copy, a network one with only lo. */
function create(s: State, kinds: readonly Kind[], from: Proc): { s: State; ids: Partial<Record<Kind, string>> } {
  const ns = { ...s.ns }, ids: Partial<Record<Kind, string>> = {};
  let n = s.nextNs;
  for (const k of kinds) {
    const id = `${k}-${n++}`;
    ids[k] = id;
    ns[id] = mk(id, k, k === "pid" ? from.ns.pid : null, k === "mnt" ? { mounts: s.ns[from.ns.mnt].mounts } : k === "net" ? { links: ["lo (down)"] } : {});
  }
  return { s: { ...s, ns, nextNs: n, created: s.created + kinds.length }, ids };
}
function spawn(s: State, ns: Record<Kind, string>): State {
  const key = `child${s.nextChild}`, all = { ...s.ns }, pids: Record<string, number> = {};
  for (let id: string | null = ns.pid; id; id = all[id].parent) {
    pids[id] = all[id].nextPid;
    all[id] = { ...all[id], nextPid: all[id].nextPid + 1, init: all[id].init ?? key };
  }
  return { ...s, ns: all, nextChild: s.nextChild + 1, procs: [...s.procs, { key, name: `child ${s.nextChild}`, ns, forChildren: ns.pid, pids }] };
}
function goals(s: State): State {
  const got = new Set(s.goals), r = proc(s, "runner")!;
  if (children(s).some((c) => pidOf(c) === 1 && c.ns.net === "host-net")) got.add("pidonly");
  if (r.ns.net === "billing-net" && r.ns.mnt === "host-mnt") got.add("borrow");
  return got.size === s.goals.length ? s : { ...s, goals: [...got] };
}

export function step(s: State, a: Action): State {
  return goals(act(s, a));
}
function act(s: State, a: Action): State {
  const r = proc(s, "runner")!, kinds = chosen(s), flags = kinds.map((k) => FLAG[k]).join(" | ") || "0";
  const newPidRefused = s.flags.pid && r.forChildren !== r.ns.pid;
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.prediction ? s : { ...s, prediction: a.value };
    case "flag": return { ...s, flags: { ...s.flags, [a.kind]: !s.flags[a.kind] } };
    case "unshare": {
      if (!kinds.length) return log(s, true, "No flags, so nothing changed.", ["unshare(0)"]);
      if (newPidRefused) return log(s, false, "EINVAL. The runner's children already go to another PID namespace, and this can be set only once.", [`unshare(${flags})`, "EINVAL"]);
      const { s: n, ids } = create(s, kinds, r);
      const done = setRunner(n, { ns: { ...r.ns, ...(ids.mnt && { mnt: ids.mnt }), ...(ids.net && { net: ids.net }) }, forChildren: ids.pid ?? r.forChildren });
      const now = kinds.filter((k) => k !== "pid").map((k) => (k === "mnt" ? "its own mounts" : "its own network"));
      const text = [now.length ? `The runner has ${now.join(" and ")} from this moment.` : "", ids.pid ? `It is still PID ${pidOf(r)}. Only children it starts from now on get the new PID namespace.` : ""].filter(Boolean).join(" ");
      return log({ ...done, revealed: s.revealed || (kinds.includes("pid") && kinds.includes("net")) }, true, text, [`unshare(${flags})`, "runner"]);
    }
    case "clone": {
      if (children(s).length >= MAX_CHILDREN) return s;
      if (newPidRefused) return log(s, false, "EINVAL. The runner has already sent its children to another PID namespace, so it cannot ask for a new one here.", [`clone(${flags})`, "EINVAL"]);
      if (!s.flags.pid && s.ns[r.forChildren].dead) return enomem(s, `clone(${flags})`);
      const { s: n, ids } = create(s, kinds, r);
      const done = spawn(n, { pid: ids.pid ?? r.forChildren, mnt: ids.mnt ?? r.ns.mnt, net: ids.net ?? r.ns.net });
      const c = done.procs[done.procs.length - 1];
      return log(done, true, `${c.name} was born in ${kinds.length ? `${kinds.length} new namespace${kinds.length > 1 ? "s" : ""}` : "the runner's namespaces"}. It is PID ${pidOf(c)} to itself. The runner kept all its own answers.`, [`clone(${flags})`, c.name, `PID ${pidOf(c)}`]);
    }
    case "fork": {
      if (children(s).length >= MAX_CHILDREN) return s;
      if (s.ns[r.forChildren].dead) return enomem(s, "fork()");
      const done = spawn(s, { ...r.ns, pid: r.forChildren });
      const c = done.procs[done.procs.length - 1];
      const host = c.pids["host-pid"];
      return log(done, true, pidOf(c) === host ? `${c.name} shares every namespace with the runner. It is PID ${host}.` : `${c.name} is PID ${pidOf(c)} in its own namespace and PID ${host} on the host. Same process, two numbers.`, ["fork()", c.name, `PID ${pidOf(c)}`]);
    }
    case "setns": {
      const b = proc(s, "billing");
      if (!b) return s;
      if (!kinds.length) return log(s, true, "No kinds chosen, so there is nothing to join.", ["setns"]);
      // The target has to be the caller's own PID namespace or one below it.
      const done = setRunner(s, { ns: { ...r.ns, ...(s.flags.mnt && { mnt: b.ns.mnt }), ...(s.flags.net && { net: b.ns.net }) }, forChildren: s.flags.pid ? b.ns.pid : r.forChildren });
      const now = kinds.filter((k) => k !== "pid").map((k) => (k === "mnt" ? "files" : "network"));
      return log(done, true, [now.length ? `The runner now uses billing's ${now.join(" and ")}.` : "", s.flags.pid ? `It is still PID ${pidOf(r)}, and its next child will be born among billing's processes.` : ""].filter(Boolean).join(" "), ["/proc/1043/ns", `setns(${flags})`, "runner"]);
    }
    case "mount": {
      const m = s.ns[r.ns.mnt];
      if (m.mounts.includes("/scratch")) return s;
      const others = s.procs.filter((p) => p.key !== "runner" && p.key !== "init" && p.ns.mnt === m.id).length;
      const shared = m.id === "host-mnt" ? "Everything in the host's mount namespace sees it, because the runner is still in there." : others ? "Processes that share this mount namespace see it too." : "No other process sees it.";
      return log({ ...s, ns: { ...s.ns, [m.id]: { ...m, mounts: [...m.mounts, "/scratch"] } } }, true, `The runner mounted /scratch. ${shared}`, ["mount", m.id]);
    }
    case "kill": {
      const p = proc(s, a.key);
      if (!p || p.key === "init" || p.key === "runner") return s;
      const ns = s.ns[p.ns.pid];
      if (ns.init !== p.key) return log({ ...s, procs: s.procs.filter((q) => q.key !== p.key) }, true, `${p.name} is gone. The others carry on.`, ["SIGKILL", p.name]);
      const gone = s.procs.filter((q) => ns.id in q.pids);
      return log({ ...s, ns: { ...s.ns, [ns.id]: { ...ns, dead: true } }, procs: s.procs.filter((q) => !(ns.id in q.pids)) }, true,
        gone.length > 1 ? `${p.name} was PID 1 of its namespace, so the kernel killed the other ${gone.length - 1} in there as well.` : `${p.name} was PID 1 of its namespace. No new process can start in there any more.`,
        ["SIGKILL", `${p.name} (PID 1)`, `${gone.length} gone`]);
    }
  }
}
function enomem(s: State, call: string): State {
  const n = log(s, false, "ENOMEM, \"Cannot allocate memory\". Memory is fine. The PID namespace that the runner's children go to has lost its PID 1.", [call, "PID 1 is gone", "ENOMEM"]);
  return { ...n, goals: n.goals.includes("enomem") ? n.goals : [...n.goals, "enomem"] };
}
