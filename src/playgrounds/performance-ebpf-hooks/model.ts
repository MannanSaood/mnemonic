// Hooks and program types: the right place.
//
// After this, the reader can answer: which hook knows what I want to know, can a program there stop
// something, and does it survive a kernel update?
//
// Four jobs and five hooks. Each hook has facts: which data it sees, whether its return value
// decides, and whether it hangs on something internal. A job has needs. Every verdict follows from
// comparing the two, so there is no table of answers.

export type Hook = "tracepoint" | "kprobe" | "uprobe" | "xdp" | "lsm";
export type Job = "opens" | "flood" | "plain" | "block";
export type Sees = "process" | "packet" | "plaintext" | "files" | "exec";

export interface HookFacts { name: string; place: string; sees: Sees[]; decides: Sees[]; early: boolean; internal: boolean }
export const HOOKS: Record<Hook, HookFacts> = {
  tracepoint: { name: "Tracepoint", place: "a named event in the kernel", sees: ["process", "files", "exec"], decides: [], early: false, internal: false },
  kprobe: { name: "kprobe", place: "the start of a function inside the kernel", sees: ["process", "files", "exec", "packet"], decides: [], early: false, internal: true },
  uprobe: { name: "uprobe", place: "a function in a program or library", sees: ["process", "plaintext"], decides: [], early: false, internal: false },
  xdp: { name: "XDP", place: "the network driver, before the network stack", sees: ["packet"], decides: ["packet"], early: true, internal: false },
  lsm: { name: "LSM", place: "the security layer, before an action", sees: ["process", "files", "exec"], decides: ["files", "exec"], early: false, internal: false },
};
export const HOOK_IDS = Object.keys(HOOKS) as Hook[];

export interface JobFacts { name: string; ask: string; needs: Sees[]; decide: Sees | null; early: boolean }
export const JOBS: Record<Job, JobFacts> = {
  opens: { name: "Who opens files?", ask: "List which process opens which file, on all hosts.", needs: ["process", "files"], decide: null, early: false },
  flood: { name: "Stop a flood", ask: "Drop the packets of an attack before they cost much.", needs: ["packet"], decide: "packet", early: true },
  plain: { name: "Read a request", ask: "See HTTP requests of a service that uses TLS through a shared library.", needs: ["plaintext"], decide: null, early: false },
  block: { name: "Forbid a program", ask: "Stop containers from starting a certain program.", needs: ["exec"], decide: "exec", early: false },
};
export const JOB_IDS = Object.keys(JOBS) as Job[];

export type Result = "works" | "breaks" | "watch" | "blind";
const WORD: Record<Sees, string> = {
  process: "the process", packet: "packets", plaintext: "the request before it is encrypted", files: "the file name", exec: "the program that starts",
};

/** What a program at this hook achieves for this job, before or after a kernel update. */
export function judge(h: Hook, j: Job, updated: boolean): { result: Result; why: string } {
  const hook = HOOKS[h], job = JOBS[j];
  const missing = job.needs.find((x) => !hook.sees.includes(x));
  if (missing) {
    const extra = missing === "plaintext" ? " By then the data is encrypted." : h === "uprobe" ? " It knows one program or library, and not the whole host." : "";
    return { result: "blind", why: `At ${hook.place}, the program does not see ${WORD[missing]}.${extra}` };
  }
  if (job.decide && !hook.decides.includes(job.decide)) {
    return { result: "watch", why: `It sees ${WORD[job.decide]} and can only report it. The return value of a ${hook.name} program stops nothing.` };
  }
  if (updated && hook.internal) return { result: "breaks", why: "The new kernel has merged that function into its callers. There is nothing left to attach to." };
  if (hook.internal) return { result: "works", why: "It sees what you need. It also hangs on a function that belongs to the kernel's inside." };
  if (job.decide) return { result: "works", why: `It is asked before ${job.decide === "packet" ? "the network stack does any work" : "the program starts"}, and its return value is the decision.` };
  if (h === "lsm") return { result: "works", why: "It sees each open. It could also refuse one, which is more power than this job needs." };
  return { result: "works", why: h === "uprobe" ? "It sits in the library, above the encryption, and sees the text that the service writes." : "The event is there for tools, with the file name and the process." };
}

export type Guess = "yes" | "no";
export interface State { guess: Guess | null; job: Job; choice: Partial<Record<Job, Hook>>; updated: boolean; tried: string[] }
export type Action = { type: "guess"; value: Guess } | { type: "job"; value: Job } | { type: "hook"; value: Hook } | { type: "update" } | { type: "reset" };
export const init = (): State => ({ guess: null, job: "opens", choice: {}, updated: false, tried: [] });
export const revealed = (s: State) => s.tried.includes("tracepoint-block") || s.tried.length >= 4;
export const solved = (s: State) => JOB_IDS.filter((j) => s.choice[j] && judge(s.choice[j]!, j, s.updated).result === "works").length;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "job": return { ...s, job: a.value };
    case "hook": {
      const k = `${a.value}-${s.job}`;
      return { ...s, choice: { ...s.choice, [s.job]: a.value }, tried: s.tried.includes(k) ? s.tried : [...s.tried, k] };
    }
    case "update": return { ...s, updated: !s.updated };
    case "reset": return init();
  }
}
