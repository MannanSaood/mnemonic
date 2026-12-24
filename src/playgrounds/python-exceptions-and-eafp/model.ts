// EAFP playground: one request for a cached report, while a cleanup job deletes old files.
//
// Purpose. After this, the reader can answer: "Does this try block handle the failure I expect, or
// does it also hide the ones I do not?"
// Checking first leaves a gap between the check and the use. Trying first has no gap. How much
// stands inside the try, and which error it names, decides whether other failures stay visible.
//
// Moments run from 1 to 8. The first file operation happens between 3 and 4, and in the version
// that checks first the read follows between 6 and 7. The outcomes were compared with CPython 3.13.
//
// Plain state + a pure step function, so it can be tested without a browser.

/** check: exists(), then read. narrow: try around the read, FileNotFoundError. broad: try around everything, Exception. */
export type Code = "check" | "narrow" | "broad";
export const CODES: Code[] = ["check", "narrow", "broad"];
/** What goes wrong during the request. */
export type Trouble = "none" | "deleted" | "typo" | "permission";
export const TROUBLES: Trouble[] = ["none", "deleted", "typo", "permission"];

export interface Config { code: Code; trouble: Trouble; moment: number }
export const MOMENTS = [1, 2, 3, 4, 5, 6, 7, 8];
/** The operation happens just after this moment. */
export const OPS: Record<Code, { name: string; after: number }[]> = {
  check: [{ name: "exists()", after: 3 }, { name: "read_bytes()", after: 6 }],
  narrow: [{ name: "read_bytes()", after: 3 }],
  broad: [{ name: "read_bytes()", after: 3 }],
};
/** Invented response times in ms: from the cache, and with a new calculation. */
export const MS = { cached: 20, render: 4000 };

export interface Event { kind: "file" | "cleanup" | "code" | "answer"; text: string; bad?: boolean }
export interface Outcome {
  events: Event[];
  /** where the page came from, or null for a 500 */
  page: "cache" | "render" | null;
  ms: number;
  /** the exception that left the function */
  error: string | null;
  /** the exception that was caught without being expected, and left no trace */
  hidden: string | null;
}

export function outcome(c: Config): Outcome {
  const ev: Event[] = [];
  const gone = (after: number) => c.trouble === "deleted" && c.moment <= after;
  const done = (o: Omit<Outcome, "events">): Outcome => {
    if (c.trouble === "deleted" && !ev.some((e) => e.kind === "cleanup")) ev.push({ kind: "cleanup", text: "deletes the file, which has been read already" });
    ev.push(o.error
      ? { kind: "answer", text: `500, and a traceback with ${o.error} in the log`, bad: true }
      : { kind: "answer", text: `the right page after ${o.ms} ms${o.hidden ? ", and nothing in the log" : ""}`, bad: o.hidden !== null });
    return { events: ev, ...o };
  };
  const render = (hidden: string | null): Outcome => {
    ev.push({ kind: "code", text: "calculates the report again" });
    return done({ page: "render", ms: MS.render, error: null, hidden });
  };
  const cleanupBefore = (after: number) => { if (gone(after) && !ev.some((e) => e.kind === "cleanup")) ev.push({ kind: "cleanup", text: "deletes the file" }); };

  if (c.code === "check") {
    const [check, read] = OPS.check;
    cleanupBefore(check.after);
    if (gone(check.after)) { ev.push({ kind: "file", text: "exists() says False" }); return render(null); }
    ev.push({ kind: "file", text: "exists() says True" });
    cleanupBefore(read.after);
    if (gone(read.after)) {
      ev.push({ kind: "file", text: "read_bytes() raises FileNotFoundError", bad: true });
      return done({ page: null, ms: MS.cached, error: "FileNotFoundError", hidden: null });
    }
  } else {
    const [read] = OPS[c.code];
    cleanupBefore(read.after);
    if (gone(read.after)) {
      ev.push({ kind: "file", text: "read_bytes() raises FileNotFoundError" });
      ev.push({ kind: "code", text: `except ${c.code === "narrow" ? "FileNotFoundError" : "Exception"} catches it` });
      return render(null);
    }
  }

  const fail = c.trouble === "permission" ? "PermissionError" : c.trouble === "typo" ? "KeyError" : null;
  if (c.trouble !== "permission") ev.push({ kind: "file", text: "read_bytes() returns the report" });
  if (!fail) return done({ page: "cache", ms: MS.cached, error: null, hidden: null });
  ev.push({ kind: "file", text: c.trouble === "permission" ? "read_bytes() raises PermissionError" : 'from_json() raises KeyError: "totl"', bad: true });
  if (c.trouble === "typo") ev[ev.length - 1].kind = "code";
  if (c.code === "broad") {
    ev.push({ kind: "code", text: `except Exception catches ${fail} too`, bad: true });
    return render(fail);
  }
  return done({ page: null, ms: MS.cached, error: fail, hidden: null });
}

export const SOURCE: Record<Code, string[]> = {
  check: ["if path.exists():", "    raw = path.read_bytes()", "    report = Report.from_json(raw)", "else:", "    report = render_report(report_id)"],
  narrow: ["try:", "    raw = path.read_bytes()", "except FileNotFoundError:", "    report = render_report(report_id)", "else:", "    report = Report.from_json(raw)"],
  broad: ["try:", "    raw = path.read_bytes()", "    report = Report.from_json(raw)", "except Exception:", "    report = render_report(report_id)"],
};

/* ---------------- state ---------------- */

export interface Run { key: string; config: Config; outcome: Outcome }
export type Guess = "loud" | "slow" | "wrong";

export interface Challenge { id: string; text: string; met: (runs: Run[]) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: "gap", text: "Find a moment for the cleanup that turns the first version into a 500.", met: (rs) => rs.some((r) => r.config.code === "check" && r.outcome.error === "FileNotFoundError") },
  { id: "closed", text: "Run the same moment with a version that has no gap.", met: (rs) => rs.some((r) => r.config.code === "check" && r.outcome.error === "FileNotFoundError" && rs.some((q) => q.config.code !== "check" && q.config.trouble === "deleted" && q.config.moment === r.config.moment)) },
  { id: "hide", text: "Hide a bug: the right page, 200 times slower, and nothing in the log.", met: (rs) => rs.some((r) => r.outcome.hidden !== null) },
  { id: "show", text: "Keep the same trouble and make it show itself, with a version that also survives the cleanup.", met: (rs) => rs.some((r) => r.config.code === "narrow" && r.outcome.error !== null && rs.some((q) => q.outcome.hidden === r.outcome.error)) },
];

export interface State { config: Config; guess: Guess | null; last: Run | null; runs: Run[] }
export type Action =
  | { type: "code"; code: Code }
  | { type: "trouble"; trouble: Trouble }
  | { type: "moment"; moment: number }
  | { type: "guess"; guess: Guess }
  | { type: "run" }
  | { type: "reset" };

export function init(): State {
  return { config: { code: "check", trouble: "deleted", moment: 1 }, guess: null, last: null, runs: [] };
}

/** The question is about the typo and the broad except. */
export const revealed = (st: State) => st.runs.some((r) => r.config.code === "broad" && r.config.trouble === "typo");

export const keyOf = (c: Config) => `${c.code}|${c.trouble}${c.trouble === "deleted" ? `|${c.moment}` : ""}`;

export function step(st: State, a: Action): State {
  const set = (c: Partial<Config>): State => ({ ...st, last: null, config: { ...st.config, ...c } });
  switch (a.type) {
    case "reset": return init();
    case "code": return set({ code: a.code });
    case "trouble": return set({ trouble: a.trouble });
    case "moment": return MOMENTS.includes(a.moment) ? set({ moment: a.moment, trouble: "deleted" }) : st;
    case "guess": return st.guess || revealed(st) ? st : { ...st, guess: a.guess };
    case "run": {
      const r: Run = { key: keyOf(st.config), config: st.config, outcome: outcome(st.config) };
      return { ...st, last: r, runs: [...st.runs.filter((x) => x.key !== r.key), r] };
    }
  }
}
