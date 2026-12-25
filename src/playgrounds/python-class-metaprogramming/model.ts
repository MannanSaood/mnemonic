// A module defines three payment providers. The reader picks a job and a hook, imports the module
// and sees at which moment the hook ran and whether that was early enough.
//
// Purpose. After this, the reader can answer: "Which hook do I use to act on a class?"
// The simplest one that runs before the thing it wants to change is fixed.

export type Hook = "sub" | "deco" | "meta";
export type Job = "register" | "slots" | "twice";
export const HOOKS: Record<Hook, string> = { sub: "__init_subclass__", deco: "class decorator", meta: "metaclass" };
export const JOBS: Record<Job, { name: string; ask: string }> = {
  register: { name: "register the class", ask: "Put every provider into the table." },
  slots: { name: "add __slots__", ask: "Save memory. No object may have a __dict__." },
  twice: { name: "refuse a repeated name", ask: "Transfer defines pay twice by mistake. Report it." },
};
/** The third class was written by somebody who had not heard of the decorator. */
export const CLASSES = [
  { name: "Card", decorated: true }, { name: "Wallet", decorated: true }, { name: "Transfer", decorated: false },
] as const;

/** What happens for one class statement, in Python's order. */
export const STEPS = [
  { id: "prepare", text: "The metaclass supplies an empty namespace", hook: "meta" },
  { id: "body", text: "The class body runs, and each def stores a name", hook: null },
  { id: "new", text: "The metaclass gets the name, the bases and the namespace", hook: "meta" },
  { id: "made", text: "type builds the class. Its memory layout is now fixed", hook: null },
  { id: "sub", text: "The parent's __init_subclass__ gets the new class", hook: "sub" },
  { id: "deco", text: "The class decorator gets the finished class", hook: "deco" },
  { id: "name", text: "The name now stands for the class", hook: null },
] as const;
export type StepId = (typeof STEPS)[number]["id"];

/** The step at which this hook acts for this job. */
export const actsAt = (job: Job, hook: Hook): StepId => hook === "sub" ? "sub" : hook === "deco" ? "deco" : job === "twice" ? "prepare" : "new";
/** The step after which it is too late for the job. */
export const LAST: Record<Job, StepId> = { register: "name", slots: "made", twice: "body" };
const at = (id: StepId) => STEPS.findIndex((s) => s.id === id);

export interface Setting { job: Job; hook: Hook }
export interface Outcome { /** the classes for which the job was done */ done: string[]; calls: number; ok: boolean; text: string }

export function importModule({ job, hook }: Setting): Outcome {
  const reached = CLASSES.filter((c) => hook !== "deco" || c.decorated);
  const early = at(actsAt(job, hook)) < at(LAST[job]);
  const done = early ? reached.map((c) => c.name) : [];
  const ok = done.length === CLASSES.length;
  return { done, calls: reached.length, ok, text: say(job, hook) };
}

function say(job: Job, hook: Hook): string {
  if (job === "register") return {
    sub: "All three are in the table. One method in the base class did it, and nobody had to remember anything.",
    deco: "Two of three. Transfer has no decorator above it, and nothing reminds you. A customer will find out.",
    meta: "All three are in the table. It works, and it is more than you need. A class can have only one metaclass, so this one gets in the way of the next.",
  }[hook];
  if (job === "slots") return {
    sub: "Too late. The class exists, so setting __slots__ is only one more attribute, and the objects still get a __dict__.",
    deco: "Too late. The decorator gets a finished class. dataclass(slots=True) works only because it builds a second class.",
    meta: "It works. The metaclass adds __slots__ to the namespace before type builds the class.",
  }[hook];
  return {
    sub: "Too late. The body stored pay twice under one name, and only the second is left. There is nothing to see.",
    deco: "Too late. The body stored pay twice under one name, and only the second is left. There is nothing to see.",
    meta: "It works. The metaclass supplies its own dictionary in __prepare__, and that one complains about the second pay.",
  }[hook];
}

/** The simplest hook that does the job. */
export const simplest = (job: Job): Hook => (["sub", "deco", "meta"] as const).find((hook) => importModule({ job, hook }).ok)!;

export type Guess = "0" | "1" | "3";
export const ANSWER: Guess = "3";
export interface State extends Setting { guess: Guess | null; tried: Setting[] }
export type Action = { type: "guess"; guess: Guess } | { type: "job"; job: Job } | { type: "hook"; hook: Hook } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ job: "register", hook: "sub", guess: null, tried: [] });
export const same = (a: Setting, b: Setting) => a.job === b.job && a.hook === b.hook;
export const isRun = (s: State) => s.tried.some((t) => same(t, s));
export const revealed = (s: State) => s.tried.some((t) => t.job === "register" && t.hook === "sub");

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "job": return { ...s, job: a.job };
    case "hook": return { ...s, hook: a.hook };
    case "run": return isRun(s) ? s : { ...s, tried: [...s.tried, { job: s.job, hook: s.hook }] };
    case "reset": return init();
  }
}
