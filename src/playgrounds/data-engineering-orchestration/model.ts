// After this, the reader can answer: three jobs start by the clock and the first one is slow, so what
// does the last one read? (Yesterday's tables, without any error. A graph makes each job wait for the
// one before it, and after a repair it runs again only what depends on it.)
//
// A small simulation. Times are minutes after midnight. Each table remembers how many of today's
// sales it holds, so the report can be compared with the source.

export type Job = "load" | "sums" | "report";
export const JOBS: Job[] = ["load", "sums", "report"];
export type Plan = "clock" | "graph";
export const START: Record<Job, number> = { load: 60, sums: 120, report: 180 };
export const USUAL: Record<Job, number> = { load: 40, sums: 20, report: 10 };
export const OPENS = 8 * 60;
export const YESTERDAY = 500, TODAY = 620;

export interface State { load: number; fails: boolean; plan: Plan; cleared: Job | null; ran: boolean; guess: string | null }
export type Action =
  | { type: "guess"; value: string } | { type: "run" } | { type: "load"; minutes: number } | { type: "fails"; on: boolean }
  | { type: "plan"; value: Plan } | { type: "clear"; job: Job } | { type: "reset" };
export const init = (): State => ({ load: 90, fails: false, plan: "clock", cleared: null, ran: false, guess: null });

export type Status = "ok" | "stale" | "failed" | "waiting";
export interface Bar { job: Job; start: number; end: number; status: Status; euros: number }

/** One night. "stale" means the job ended well and worked on yesterday's input. */
export function night(s: State): Bar[] {
  const bars: Bar[] = [];
  let before: Bar | null = null;
  for (const job of JOBS) {
    const length = job === "load" ? s.load : USUAL[job];
    const start: number = s.plan === "clock" || !before ? START[job] : before.end;
    let bar: Bar;
    if (job === "load") bar = { job, start, end: start + length, status: s.fails ? "failed" : "ok", euros: s.fails ? YESTERDAY : TODAY };
    else if (s.plan === "graph" && before!.status !== "ok") bar = { job, start, end: start, status: "waiting", euros: YESTERDAY };
    else {
      // A job started by the clock reads whatever the table holds at that moment.
      const fresh = before!.status === "ok" && before!.end <= start;
      bar = { job, start, end: start + length, status: fresh ? "ok" : "stale", euros: fresh ? TODAY : YESTERDAY };
    }
    bars.push(bar);
    before = bar;
  }
  return bars;
}
/** Clearing a task: the graph runs it and everything after it. The clock starts nothing else today. */
export const rerun = (s: State, job: Job): Job[] => (s.plan === "graph" ? JOBS.slice(JOBS.indexOf(job)) : [job]);
/** What each table holds after the source is well again and the reader has cleared one job. */
export function after(s: State): Bar[] {
  const bars = night(s);
  if (!s.cleared) return bars;
  const again = rerun(s, s.cleared);
  return bars.map((b, i) => {
    if (!again.includes(b.job)) return b;
    // Everything upstream that did not run again keeps what it had.
    const first = JOBS.indexOf(again[0]);
    const input = first === 0 ? TODAY : bars[first - 1].euros;
    return { ...bars[i], euros: input, status: input === TODAY ? "ok" : "stale" };
  });
}
export const clockText = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.ran ? s : { ...s, guess: a.value };
    case "run": return { ...s, ran: true };
    case "load": return { ...s, load: Math.min(300, Math.max(10, Math.round(a.minutes / 10) * 10)), cleared: null };
    case "fails": return { ...s, fails: a.on, cleared: null };
    case "plan": return { ...s, plan: a.value, cleared: null };
    case "clear": return s.ran ? { ...s, cleared: a.job } : s;
    case "reset": return init();
  }
}
