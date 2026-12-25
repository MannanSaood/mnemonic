// eBPF for security: protect the credentials.
//
// After this, the reader can answer: why does a fast alert not protect, why is a check at the entry
// of a system call not to be trusted, and why is a new rule run in audit mode first?
//
// Two programs use the metadata address: a converter that was taken over, and a backup job with a
// good reason. The outcome follows from three facts: when the tool acts, which copy of the address
// it reads, and whether the backup has an exception. The times are example values.

export type Tool = "alert" | "kill" | "audit" | "refuse";
export interface Setup { tool: Tool; swap: boolean; exception: boolean }
export const TOOLS: Record<Tool, { name: string; at: "tracepoint" | "hook"; acts: "no" | "after" | "before" }> = {
  alert: { name: "Report it", at: "tracepoint", acts: "no" },
  kill: { name: "Report it and kill", at: "tracepoint", acts: "after" },
  audit: { name: "Security hook, audit", at: "hook", acts: "no" },
  refuse: { name: "Security hook, refuse", at: "hook", acts: "before" },
};
export const TOOL_IDS = Object.keys(TOOLS) as Tool[];
export const ANSWER_MS = 0.4, AGENT_MS = 2;

export const REAL = "169.254.169.254", DECOY = "10.0.0.5";
/** The address the tool reads. At the entry of the call it is still in the caller's memory. */
export const seen = (s: Setup) => (s.swap && TOOLS[s.tool].at === "tracepoint" ? DECOY : REAL);

export interface Outcome {
  noticed: boolean; leaked: boolean; converterUp: boolean; backupOk: boolean;
  /** the backup shows up in the log, so you can learn that it needs an exception */ backupLogged: boolean;
}
export function outcome(s: Setup): Outcome {
  const t = TOOLS[s.tool], noticed = seen(s) === REAL;
  return {
    noticed,
    leaked: !(t.acts === "before" && noticed),
    converterUp: !(t.acts === "after" && noticed),
    backupOk: t.acts === "no" || s.exception,
    backupLogged: !s.exception,
  };
}
export const good = (s: Setup) => { const o = outcome(s); return !o.leaked && o.converterUp && o.backupOk; };

export function explain(s: Setup): string {
  const o = outcome(s);
  if (s.tool === "refuse") {
    const backup = o.backupOk ? "The backup has its exception and works." : "The backup got the same answer and failed. Give it an exception. Audit mode would have shown that first.";
    return `The kernel asked before it connected, and the answer was no.${s.swap ? " The hook read the kernel's own copy, so changing the address was of no use." : ""} ${backup}`;
  }
  if (!o.noticed) return `The agent read ${DECOY} from the memory of the converter. After that, another thread wrote ${REAL} there, and the kernel used it.`;
  if (s.tool === "kill") return `The answer with the credentials came after ${ANSWER_MS} ms. The agent acted after ${AGENT_MS} ms. It hit a service that had already lost them.`;
  if (s.tool === "audit") return `Both uses are in the log, ${s.exception ? "apart from the backup, which has an exception" : "also that of the backup"}. Nothing was refused. This mode is for finding out who needs what.`;
  return "The alert is right, and it tells you what has already happened.";
}

export type Guess = "saved" | "gone";
export interface State { guess: Guess | null; setup: Setup; tried: Tool[]; ran: boolean }
export type Action = { type: "guess"; value: Guess } | { type: "set"; value: Partial<Setup> } | { type: "attack" } | { type: "reset" };
export const init = (): State => ({ guess: null, setup: { tool: "alert", swap: false, exception: false }, tried: [], ran: false });
export const revealed = (s: State) => s.tried.includes("kill") || s.tried.includes("refuse");

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "set": return { ...s, setup: { ...s.setup, ...a.value }, ran: false };
    case "attack": return { ...s, ran: true, tried: s.tried.includes(s.setup.tool) ? s.tried : [...s.tried, s.setup.tool] };
    case "reset": return init();
  }
}
