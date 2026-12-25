// Syscall analysis: a relay takes one event at a time from a queue, signs it, forwards it over
// HTTP and logs it. The summary of its system calls has one row per call. The reader finds out
// which rows matter, and which line of code is behind each.
//
// After this, the reader can answer: "epoll_wait is at the top of my syscall table; is that a
// problem, and which rows are really part of my request?"
//
// Durations are fixed numbers chosen for the lesson, in microseconds. Pure functions, tested.

export type Fix = "prefetch" | "secret" | "reuse" | "fsync";
export const FIXES: Fix[] = ["prefetch", "secret", "reuse", "fsync"];
export type Call = "epoll_wait" | "fsync" | "write" | "connect" | "openat" | "read" | "close" | "socket" | "fstat" | "getsockopt";

export interface Step { call: Call | null; us: number; why: string; error?: boolean; n: number }
export const EVENTS = 1000;
export type Rate = 50 | 200;

/** The calls for one event, in order. `call: null` is the relay's own code. `n` is calls per event. */
export function trace(fixes: Fix[]): Step[] {
  const on = (f: Fix) => fixes.includes(f);
  const share = on("prefetch") ? 0.01 : 1; // 100 events arrive with one read
  const s: Step[] = [{ call: "read", us: 4 * share, n: share, why: "take an event from the queue" }];
  if (!on("secret")) {
    s.push({ call: "openat", us: 12, n: 1, why: "open the file with the signing secret" });
    s.push({ call: "fstat", us: 1, n: 1, why: "ask for the size of that file" });
    s.push({ call: "read", us: 3, n: 1, why: "read the secret" });
    s.push({ call: "read", us: 1, n: 1, why: "read again, to see the end of the file" });
    s.push({ call: "close", us: 1, n: 1, why: "close the file" });
  }
  s.push({ call: null, us: 150, n: 1, why: "sign the event, in your own code" });
  if (!on("reuse")) {
    s.push({ call: "socket", us: 10, n: 1, why: "make a new socket" });
    s.push({ call: "connect", us: 30, n: 1, why: "start a new connection. It returns EINPROGRESS, which is normal here", error: true });
    s.push({ call: "epoll_wait", us: 600, n: 1, why: "wait for the connection" });
    s.push({ call: "getsockopt", us: 1, n: 1, why: "ask if the connection worked" });
  }
  s.push({ call: "write", us: 20, n: 1, why: "send the event" });
  s.push({ call: "epoll_wait", us: 3600, n: 1, why: "wait for the receiver to answer" });
  s.push({ call: "read", us: 6, n: 1, why: "read the answer" });
  if (!on("reuse")) s.push({ call: "close", us: 12, n: 1, why: "throw the connection away" });
  s.push({ call: "write", us: 8, n: 1, why: "write a line to the access log" });
  if (!on("fsync")) s.push({ call: "fsync", us: 2200, n: 1, why: "wait until that line is on the disk" });
  s.push({ call: "write", us: 15, n: 1, why: "tell the queue that the event is done" });
  return s;
}

/** Time the relay is occupied with one event. Events are handled one by one, in order. */
export const busy = (fixes: Fix[]) => trace(fixes).reduce((a, s) => a + s.us, 0);
export const capacity = (fixes: Fix[]) => 1e6 / busy(fixes);
/** Time per event in which the relay has no event to work on. */
export const idle = (fixes: Fix[], rate: Rate) => Math.max(0, 1e6 / rate - busy(fixes));
/** How late the last of the 1,000 events is, in ms, when they arrive faster than the relay works. */
export const lateMs = (fixes: Fix[], rate: Rate) => Math.max(0, ((EVENTS - 1) * (busy(fixes) - 1e6 / rate)) / 1000);

export interface Row { call: Call; calls: number; ms: number; errors: number; idleMs: number }
export function table(fixes: Fix[], rate: Rate): Row[] {
  const rows = new Map<Call, Row>();
  const add = (call: Call, n: number, us: number, error = false, isIdle = false) => {
    const r = rows.get(call) ?? { call, calls: 0, ms: 0, errors: 0, idleMs: 0 };
    r.calls += n * EVENTS; r.ms += (us * EVENTS) / 1000;
    if (error) r.errors += n * EVENTS;
    if (isIdle) r.idleMs += (us * EVENTS) / 1000;
    rows.set(call, r);
  };
  const free = idle(fixes, rate);
  if (free > 0) add("epoll_wait", 1, free, false, true);
  for (const s of trace(fixes)) if (s.call) add(s.call, s.n, s.us, s.error);
  return [...rows.values()];
}

export type Sort = "time" | "calls";
export const sorted = (rows: Row[], by: Sort) => [...rows].sort((a, b) => (by === "time" ? b.ms - a.ms : b.calls - a.calls || b.ms - a.ms));

export type Guess = "slow" | "idle" | "often";
export interface State { guess: Guess | null; rate: Rate; fixes: Fix[]; sort: Sort; row: Call | null; traced: boolean; peeked: Call[] }
export type Action =
  | { type: "guess"; value: Guess } | { type: "rate"; value: Rate } | { type: "fix"; value: Fix }
  | { type: "sort"; value: Sort } | { type: "row"; value: Call } | { type: "trace" } | { type: "reset" };

export const init = (): State => ({ guess: null, rate: 50, fixes: [], sort: "time", row: null, traced: false, peeked: [] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.traced ? s : { ...s, guess: a.value };
    case "rate": return { ...s, rate: a.value };
    case "sort": return { ...s, sort: a.value };
    case "trace": return { ...s, traced: true };
    case "row": return { ...s, row: s.row === a.value ? null : a.value, peeked: s.peeked.includes(a.value) ? s.peeked : [...s.peeked, a.value] };
    case "fix": {
      const fixes = s.fixes.includes(a.value) ? s.fixes.filter((f) => f !== a.value) : FIXES.filter((f) => f === a.value || s.fixes.includes(f));
      const gone = s.row !== null && !table(fixes, s.rate).some((r) => r.call === s.row);
      return { ...s, fixes, row: gone ? null : s.row };
    }
    case "reset": return init();
  }
}

export const callsPerEvent = (fixes: Fix[]) => trace(fixes).reduce((a, s) => a + (s.call ? s.n : 0), 0);
