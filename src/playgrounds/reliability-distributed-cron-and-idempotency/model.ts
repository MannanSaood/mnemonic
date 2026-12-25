// After this, the reader can answer: when a scheduler dies in the middle of starting a job, why can the
// next one not know whether the job ran, and what makes that uncertainty harmless?
// One run, due at 01:00. The first leader writes "starting", asks the job runner to start the job, and
// writes "started". It dies in one of the gaps. A second leader reads the log and applies the policy.

export type Crash = "before" | "between" | "after"; // before the launch, between launch and record, after both
export type Policy = "skip" | "again" | "name";
export type NameFrom = "due" | "now";
export type Job = "billing" | "mail" | "cleanup";
export interface Setup { crash: Crash; policy: Policy; nameFrom: NameFrom; job: Job }

export const CRASHES: Crash[] = ["before", "between", "after"];
export const POLICIES: Policy[] = ["skip", "again", "name"];
export const DUE = "01:00", FIRST = "01:00", SECOND = "01:04";
export const CUSTOMERS = 1800;

export interface Line { by: "A" | "B" | "runner"; text: string; tone?: "bad" | "good" }
export interface Outcome {
  log: string[]; // everything the second leader can read
  startedByA: boolean; // the truth, which the log may not show
  lines: Line[];
  runs: number;
}

const name = (s: Setup, clock: string, random: string) =>
  s.policy !== "name" ? `run-${random}` : `run-${(s.nameFrom === "due" ? DUE : clock).replace(":", "")}`;

export function play(s: Setup): Outcome {
  const log: string[] = [], lines: Line[] = [], runner = new Set<string>();
  const start = (by: "A" | "B", clock: string, random: string) => {
    const n = name(s, clock, random);
    if (runner.has(n)) { lines.push({ by: "runner", text: `${n} already exists. Nothing started.`, tone: "good" }); return; }
    runner.add(n);
    lines.push({ by: "runner", text: `starts ${n}`, tone: runner.size > 1 ? "bad" : undefined });
  };

  log.push(`${FIRST} starting the ${DUE} run`);
  lines.push({ by: "A", text: `writes "starting the ${DUE} run"` });
  if (s.crash !== "before") start("A", FIRST, "7f3a");
  if (s.crash === "after") { log.push(`${FIRST} started the ${DUE} run`); lines.push({ by: "A", text: `writes "started the ${DUE} run"` }); }
  lines.push({ by: "A", text: "dies", tone: "bad" });
  const startedByA = runner.size > 0;

  if (s.crash === "after") lines.push({ by: "B", text: "reads \"started\" and leaves it alone" });
  else if (s.policy === "skip") lines.push({ by: "B", text: "reads \"starting\", cannot tell, and skips the run" });
  else { lines.push({ by: "B", text: "reads \"starting\", cannot tell, and starts it" }); start("B", SECOND, "c91e"); }
  return { log, startedByA, lines, runs: runner.size };
}

export type Damage = { ok: boolean; text: string };
export function damage(job: Job, runs: number): Damage {
  if (runs === 1) return { ok: true, text: { billing: "Every customer is charged once.", mail: "Every customer gets one e-mail.", cleanup: "The old files are gone." }[job] };
  if (runs === 0) return {
    billing: { ok: false, text: "Nobody is charged this month. You can still run it by hand, if somebody notices." },
    mail: { ok: false, text: "The newsletter does not go out. You can still send it, if somebody notices." },
    cleanup: { ok: true, text: "The old files stay until tomorrow's run. Nobody notices." },
  }[job];
  return {
    billing: { ok: false, text: `${CUSTOMERS.toLocaleString("en-US")} customers are charged twice.` },
    mail: { ok: false, text: `${CUSTOMERS.toLocaleString("en-US")} customers get the same e-mail twice. You cannot take it back.` },
    cleanup: { ok: true, text: "The second run finds nothing left to delete." },
  }[job];
}

/** Which cell of the board a setup belongs to. A name built from the clock is a different experiment. */
export const cell = (s: Pick<Setup, "crash" | "policy">) => `${s.crash}/${s.policy}`;

export interface State { setup: Setup; prediction: string | null; shown: Outcome | null; board: Record<string, number>; tries: number }
export type Action =
  | { type: "predict"; value: string }
  | { type: "set"; set: Partial<Setup> }
  | { type: "run"; set?: Partial<Setup> }
  | { type: "reset" };
export const init = (): State => ({ setup: { crash: "between", policy: "again", nameFrom: "due", job: "billing" }, prediction: null, shown: null, board: {}, tries: 0 });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.tries ? s : { ...s, prediction: a.value };
    case "set": {
      const setup = { ...s.setup, ...a.set };
      const board = setup.nameFrom === s.setup.nameFrom ? s.board : Object.fromEntries(Object.entries(s.board).filter(([k]) => !k.endsWith("/name")));
      // Another job changes what a run means, so the last result stays; anything else needs a new run.
      const same = setup.crash === s.setup.crash && setup.policy === s.setup.policy && setup.nameFrom === s.setup.nameFrom;
      return { ...s, setup, board, shown: same ? s.shown : null };
    }
    case "run": {
      const setup = { ...s.setup, ...a.set }, shown = play(setup);
      return { ...s, setup, shown, board: { ...s.board, [cell(setup)]: shown.runs }, tries: s.tries + 1 };
    }
    case "reset": return init();
  }
}

/** Has the reader seen that the same policy is right in one gap and wrong in the other? */
export const sawBothGaps = (s: State, p: Policy) => s.board[`before/${p}`] !== undefined && s.board[`between/${p}`] !== undefined;
