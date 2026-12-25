// Shutdown drill. A worker process runs three tasks when the platform tells it to stop: a payout that
// is half done for most of its time, an export that takes minutes, and a partner call that does not
// come back. The platform kills the process 30 seconds after the signal. The reader decides how the
// process stops, and which tasks look for the request to stop.
//
// Purpose. After this, the reader can answer: "The program waits for its tasks before it exits, so
// why are tasks still cut in the middle?" Waiting ends the short tasks only. A long task ends well
// if it looks for the request and stops at a safe point, and nobody can do that for it from outside.
//
// Time runs in seconds since the process started. Every task has a fixed rhythm, so a task's state
// at a second follows from the second alone.

export const GRACE = 30, ASK_AFTER = 20, BEFORE = 8;
export const SIGNAL = { min: 8, max: 23 };
export type Mode = "exit" | "wait" | "ask";
export const MODES: Mode[] = ["exit", "wait", "ask"];
export const MODE_NAMES: Record<Mode, string> = { exit: "exit at once", wait: "wait for the tasks", ask: `wait ${ASK_AFTER} s, then ask them to stop` };
export type Task = "payout" | "export" | "call";
export const TASKS: Task[] = ["payout", "export", "call"];
export interface Setup { mode: Mode; /** goes on taking new jobs after the signal */ intake: boolean; /** the export looks for the request between chunks */ exportChecks: boolean; /** the call takes the stop signal */ callListens: boolean; signal: number }

export const PAYOUT = 8, CHUNK = 4;
/** half: something is half done in this second. safe: nothing is. */
export type Cell = "half" | "safe" | "clean" | "off";
export function cell(t: Task, s: number): "half" | "safe" {
  if (t === "payout") return s % PAYOUT >= 1 && s % PAYOUT <= 6 ? "half" : "safe";
  if (t === "export") return s % CHUNK <= 2 ? "half" : "safe";
  return "half";
}

/** finished: ran to its end. stopped: ended at a safe point when asked. cut: ended half way. lucky: ended from outside at a safe moment. */
export type End = "finished" | "stopped" | "cut" | "lucky";
export interface Row { task: Task; end: End; /** seconds after the signal */ at: number; cells: Cell[] }
export interface Run { rows: Row[]; /** the process ends, seconds after the signal */ exit: number; killed: boolean; cut: number }

const next = (s: number, every: number) => (Math.floor(s / every) + 1) * every;
/** The first moment at or after s when the task has nothing half done and its step is complete. */
const boundary = (s: number, every: number) => Math.ceil(s / every) * every;

export function simulate(u: Setup): Run {
  const S = u.signal, kill = S + GRACE, asked = S + ASK_AFTER;
  const outside = u.mode === "exit" ? S : kill;
  const plan = (t: Task): { end: End; at: number; clean: boolean } => {
    const from = { end: (cell(t, outside) === "half" ? "cut" : "lucky") as End, at: outside, clean: false };
    if (u.mode === "exit") return from;
    if (t === "payout") {
      if (!u.intake) return { end: "finished", at: next(S, PAYOUT), clean: false };
      return u.mode === "ask" ? { end: "finished", at: next(asked, PAYOUT), clean: false } : from;
    }
    if (u.mode === "ask" && t === "export" && u.exportChecks) return { end: "stopped", at: boundary(asked, CHUNK), clean: false };
    if (u.mode === "ask" && t === "call" && u.callListens) return { end: "stopped", at: asked + 1, clean: true };
    return from;
  };
  const rows = TASKS.map((task): Row => {
    const p = plan(task), cells: Cell[] = [];
    for (let s = S - BEFORE; s < kill; s++) cells.push(s >= p.at ? "off" : p.clean && s === p.at - 1 ? "clean" : cell(task, s));
    return { task, end: p.end, at: p.at - S, cells };
  });
  const exit = Math.max(...rows.map((r) => r.at));
  return { rows, exit, killed: exit === GRACE, cut: rows.filter((r) => r.end === "cut").length };
}

export function tells(r: Row): string {
  const at = `${r.at} s`;
  if (r.end === "lucky") return `Ended from outside at ${at}, at a moment when nothing was half done. That was luck.`;
  if (r.task === "payout") return r.end === "finished" ? `Finished the payout after ${at}.` : `Cut at ${at}. The money is reserved, and nobody recorded whether the bank paid.`;
  if (r.task === "export") return r.end === "stopped" ? `Saved its progress and stopped after ${at}. Another process goes on from there.` : `Cut at ${at}, in the middle of a chunk. The file is half written.`;
  return r.end === "stopped" ? `Dropped the call after ${at} and gave the job back.` : `Cut at ${at}. The job still counts as taken, so nobody else picks it up.`;
}

/* ---------------- the playground ---------------- */

export type Guess = "0" | "2" | "3";
export const ANSWER: Guess = "2";
export interface State { setup: Setup; guess: Guess | null; /** the reader has seen a polite wait cut two tasks */ waited: boolean; tried: Setup[] }
export type Action = { type: "guess"; guess: Guess } | { type: "set"; part: Partial<Setup> } | { type: "reset" };

export const START: Setup = { mode: "exit", intake: false, exportChecks: false, callListens: false, signal: 12 };
export const init = (): State => ({ setup: START, guess: null, waited: false, tried: [START] });
const key = (u: Setup) => `${u.mode} ${u.mode === "exit" ? "" : u.intake} ${u.mode === "ask" ? `${u.exportChecks} ${u.callListens}` : ""}`;
export const sameDesign = (a: Setup, b: Setup) => key(a) === key(b);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.waited ? s : { ...s, guess: a.guess };
    case "set": {
      const part = a.part.signal === undefined ? a.part : { ...a.part, signal: Math.min(SIGNAL.max, Math.max(SIGNAL.min, Math.round(a.part.signal))) };
      const setup = { ...s.setup, ...part };
      return {
        ...s, setup,
        waited: s.waited || (setup.mode === "wait" && !setup.intake),
        tried: s.tried.some((u) => sameDesign(u, setup)) ? s.tried : [...s.tried, setup].slice(-6),
      };
    }
    case "reset": return init();
  }
}

/** Over all moments at which the signal can come: the fewest and the most tasks cut. */
export function range(u: Setup): { min: number; max: number } {
  const cuts = Array.from({ length: SIGNAL.max - SIGNAL.min + 1 }, (_, i) => simulate({ ...u, signal: SIGNAL.min + i }).cut);
  return { min: Math.min(...cuts), max: Math.max(...cuts) };
}
export const designName = (u: Setup) =>
  MODE_NAMES[u.mode] + (u.mode !== "exit" && u.intake ? ", still taking jobs" : "")
  + (u.mode === "ask" ? (u.exportChecks && u.callListens ? ", both listen" : u.exportChecks ? ", only the export looks" : u.callListens ? ", only the call listens" : ", nobody looks") : "");

export function verdict(r: Run): { good: boolean; text: string } {
  if (r.cut === 0) return { good: true, text: `Out after ${r.exit} s, before the platform's limit of ${GRACE} s. Nothing is half done.` };
  const many = r.cut === 1 ? "One task was" : r.cut === 2 ? "Two tasks were" : "All three tasks were";
  return { good: false, text: `${many} cut half way. ${r.killed ? `The process was still running after ${GRACE} s, and the platform killed it.` : "The process left while they were working."}` };
}
