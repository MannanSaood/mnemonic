// After this, the reader can answer: which setting stops which step of a taken-over container, and
// why does "privileged" cancel all of them? The process is assumed lost. Seven attempts, each with
// the setting that stops it. Names of steps only, nothing that could be run.

export type Setting = "user" | "noesc" | "caps" | "readonly" | "seccomp" | "token";
export const SETTINGS: Record<Setting, { name: string; field: string }> = {
  user: { name: "Run as a normal user", field: "runAsNonRoot" },
  noesc: { name: "No way to more rights", field: "allowPrivilegeEscalation: false" },
  caps: { name: "Drop all capabilities", field: "capabilities: drop ALL" },
  readonly: { name: "Read-only file system", field: "readOnlyRootFilesystem" },
  seccomp: { name: "Filter system calls", field: "seccomp RuntimeDefault" },
  token: { name: "No API token", field: "automount...Token: false" },
};
export const ALL = Object.keys(SETTINGS) as Setting[];
export type On = Record<Setting, boolean>;
export interface Config { on: On; privileged: boolean }

export type Attempt = "root" | "replace" | "packets" | "kernel" | "api" | "disk" | "network";
export const ATTEMPTS: Record<Attempt, string> = {
  root: "Be root in the container",
  replace: "Replace the converter program",
  packets: "Send forged network packets",
  kernel: "Try a rare system call with a flaw",
  api: "Ask the Kubernetes API with the pod's token",
  disk: "Open the node's disk",
  network: "Call another service in the cluster",
};

/** null means the attempt works. A text says what stopped it. */
export function stoppedBy(a: Attempt, c: Config): string | null {
  if (c.privileged) return null;
  const { on } = c, root = !on.user || !on.noesc;
  switch (a) {
    case "root": return root ? null : "a normal user, with no way to more rights";
    case "replace": return on.readonly ? "the read-only file system" : root ? null : "file rights, since it is not root";
    case "packets": return on.caps ? "the missing capability" : root ? null : "it is not root, so it has no capabilities";
    case "kernel": return on.seccomp ? "the system call filter" : null;
    case "api": return on.token ? "there is no token" : null;
    case "disk": return "the container does not see the device";
    case "network": return null; // needs a network policy, no setting here helps
  }
}
export const results = (c: Config) => (Object.keys(ATTEMPTS) as Attempt[]).map((id) => ({ id, by: stoppedBy(id, c) }));
export const open = (c: Config) => results(c).filter((r) => r.by === null).length;

export type Level = "Privileged" | "Baseline" | "Restricted";
export const level = (c: Config): Level => (c.privileged ? "Privileged" : c.on.user && c.on.noesc && c.on.caps && c.on.seccomp ? "Restricted" : "Baseline");

const NONE: On = { user: false, noesc: false, caps: false, readonly: false, seccomp: false, token: false };
export interface State { config: Config; ran: boolean; prediction: string | null; seen: Config[] }
export type Action = { type: "predict"; value: string } | { type: "run" } | { type: "toggle"; setting: Setting } | { type: "all" } | { type: "privileged" } | { type: "reset" };
export const init = (): State => ({ config: { on: { ...NONE }, privileged: false }, ran: false, prediction: null, seen: [] });
export function step(s: State, a: Action): State {
  const to = (config: Config): State => ({ ...s, config, seen: s.ran ? [...s.seen, config] : s.seen });
  switch (a.type) {
    case "predict": return s.ran ? s : { ...s, prediction: a.value };
    case "run": return { ...s, ran: true, seen: [s.config] };
    case "toggle": return to({ ...s.config, on: { ...s.config.on, [a.setting]: !s.config.on[a.setting] } });
    case "all": return to({ ...s.config, on: { user: true, noesc: true, caps: true, readonly: true, seccomp: true, token: true } });
    case "privileged": return to({ ...s.config, privileged: !s.config.privileged });
    case "reset": return init();
  }
}

export const CHALLENGES = [
  { id: "noroot", text: "Keep the process from being root with only two settings." },
  { id: "restricted", text: "Reach the level Restricted with only four settings." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  const count = (c: Config) => ALL.filter((k) => c.on[k]).length;
  return s.seen.some((c) => (id === "noroot" ? count(c) === 2 && stoppedBy("root", c) !== null : count(c) === 4 && level(c) === "Restricted"));
}
