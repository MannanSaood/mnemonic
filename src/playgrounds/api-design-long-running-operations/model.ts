// After this, the reader can answer: what happens to slow work when the connection breaks, and
// what does an id change about it?
export const TRIES = 3;
export const AWAY = 5; // minutes the laptop stays closed
export type Event = "none" | "laptop" | "cancel";
export interface State { work: number; timeout: number; event: Event; started: boolean; prediction: string | null }
export type Action =
  | { type: "predict"; value: string }
  | { type: "work"; minutes: number }
  | { type: "timeout"; minutes: number }
  | { type: "event"; value: Event }
  | { type: "start" }
  | { type: "reset" };
export const init = (): State => ({ work: 6, timeout: 1, event: "none", started: false, prediction: null });

export interface Job { start: number; end: number; /** when the client stopped listening, null if it got the file */ left: number | null; reason: "timeout" | "laptop" | "cancel" | "" ; stopped: boolean }
export interface Outcome { jobs: Job[]; burnt: number; gotAt: number | null; calls: number }

/** One request that stays open. The server goes on working when the client is gone. */
export function longRequest(work: number, timeout: number, event: Event): Outcome {
  const jobs: Job[] = [];
  let t = 0, gotAt: number | null = null, closed = false;
  for (let i = 0; i < TRIES && gotAt === null; i++) {
    const until = t + Math.min(work, timeout);
    if (event === "cancel" && t <= work / 3 && work / 3 < until) { jobs.push({ start: t, end: t + work, left: work / 3, reason: "cancel", stopped: false }); break; }
    if (event === "laptop" && !closed && work / 2 < until) {
      jobs.push({ start: t, end: t + work, left: work / 2, reason: "laptop", stopped: false });
      closed = true; t = work / 2 + AWAY; continue;
    }
    if (timeout < work) { jobs.push({ start: t, end: t + work, left: until, reason: "timeout", stopped: false }); t = until; if (event === "laptop" && !closed && t >= work / 2) closed = true; continue; }
    jobs.push({ start: t, end: t + work, left: null, reason: "", stopped: false });
    gotAt = t + work;
  }
  return { jobs, burnt: jobs.length * work, gotAt, calls: jobs.length };
}
/** An operation, asked about every 5 seconds while the laptop is open. */
export function operation(work: number, event: Event): Outcome {
  const perMinute = 12;
  if (event === "cancel") return { jobs: [{ start: 0, end: work / 3, left: null, reason: "cancel", stopped: true }], burnt: work / 3, gotAt: null, calls: 2 + Math.round((work / 3) * perMinute) };
  const away = event === "laptop" ? [work / 2, work / 2 + AWAY] : [0, 0];
  const gotAt = event === "laptop" ? Math.max(work, away[1]) : work;
  return { jobs: [{ start: 0, end: work, left: null, reason: event === "laptop" ? "laptop" : "", stopped: false }], burnt: work, gotAt, calls: 1 + Math.round((gotAt - (away[1] - away[0])) * perMinute) };
}
export const result = (s: State) => ({ long: longRequest(s.work, s.timeout, s.event), op: operation(s.work, s.event) });

export function step(s: State, a: Action): State {
  const clamp = (v: number, hi: number) => Math.min(hi, Math.max(1, Math.round(v)));
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "work": return { ...s, work: clamp(a.minutes, 12) };
    case "timeout": return { ...s, timeout: clamp(a.minutes, 15) };
    case "event": return { ...s, event: a.value };
    case "start": return { ...s, started: true };
    case "reset": return init();
  }
}
