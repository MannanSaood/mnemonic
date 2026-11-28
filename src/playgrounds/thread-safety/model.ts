// Seat-limited sessions: a workspace on a 2-seat plan. carl already holds a seat. Three logins
// arrive at once: ana from two browser tabs (T1, T2) and ben from his laptop (T3). Every call on
// the sessions map is thread-safe on its own. The reader steps the threads by hand, replays any
// order, or explores every order, under four versions of login().
//
// Purpose. After this, the reader can answer: "Every map call here is thread-safe. Why does the
// class still sell a third seat and log a tab out, and which fix makes the whole login one step?"
// The invariants (at most 2 seats; the token a login returns is the one stored) span a get, a
// size check and a put. Thread-safe calls only protect each call. putIfAbsent makes get-then-put
// one step, so the lost token goes away, but the seat check is still a separate step, so the plan
// can still be oversold. One lock around the whole login leaves only orders in which logins run
// one after another. An immutable snapshot published with compare-and-swap lets the steps
// interleave, but a login that lost the race retries against the new snapshot, so the
// invariants still hold.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Tid = "T1" | "T2" | "T3";
export const TIDS: Tid[] = ["T1", "T2", "T3"];
export const USER: Record<Tid, string> = { T1: "ana", T2: "ana", T3: "ben" };
export const DEVICE: Record<Tid, string> = { T1: "ana · tab 1", T2: "ana · tab 2", T3: "ben · laptop" };
export const SEATS = 2;
export const START: Record<string, string> = { carl: "carl-0" };
export const FULL = "FULL";
export type Mode = "naive" | "putIfAbsent" | "lock" | "snapshot";
export const MODES: Mode[] = ["naive", "putIfAbsent", "lock", "snapshot"];

/** The token a thread mints when it logs in. */
export const tokenOf = (t: Tid) => `${USER[t]}-${t.slice(1)}`;

/** Source lines per mode. Each thread runs at most these three steps (snapshot may retry). */
export const LINES: Record<Mode, string[]> = {
  naive: [
    "if tok := sessions.get(user) → return tok",
    "if sessions.size() >= SEATS → return FULL",
    "sessions.put(user, newToken()); return it",
  ],
  putIfAbsent: [
    "if tok := sessions.get(user) → return tok",
    "if sessions.size() >= SEATS → return FULL",
    "return sessions.putIfAbsent(user, newToken())",
  ],
  lock: [
    "lock(); if tok := get(user) → unlock; return tok",
    "if size() >= SEATS → unlock; return FULL",
    "put(user, newToken()); unlock(); return it",
  ],
  snapshot: [
    "snap := current.load()   // an immutable map",
    "if snap[user] → return it; if len(snap) >= SEATS → FULL",
    "if !current.cas(snap, snap + {user: tok}) → retry",
  ],
};

export interface Thread { pc: number; done: boolean; result: string | null; snap: Record<string, string> | null; snapVer: number; retries: number }
export interface Explore { mode: Mode; orders: number; overSold: number; loggedOut: number; ok: number; retries: number; firstOverSold: Tid[] | null; firstLoggedOut: Tid[] | null }
export type Guess = "never" | "yes" | "bug";
export interface Ev { id: number; ok: boolean; text: string; path: string[] }

export interface State {
  mode: Mode;
  th: Record<Tid, Thread>;
  sessions: Record<string, string>;
  version: number;
  lock: Tid | null;
  trace: Tid[];
  /** Breaks the reader produced in the current run, so each run counts once. */
  runBroke: { overSold: boolean; loggedOut: boolean };
  /** Breaks found by hand or by replay, across runs. */
  found: { overSold: number; loggedOut: number };
  explored: Partial<Record<Mode, Explore>>;
  guess: Guess | null;
  log: Ev[];
  seq: number;
}

export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "mode"; mode: Mode }
  | { type: "step"; t: Tid }
  | { type: "replay"; order: Tid[] }
  | { type: "explore" }
  | { type: "restart" }
  | { type: "reset" };

const thread = (): Thread => ({ pc: 0, done: false, result: null, snap: null, snapVer: 0, retries: 0 });
const freshThreads = (): Record<Tid, Thread> => ({ T1: thread(), T2: thread(), T3: thread() });

export function init(): State {
  return {
    mode: "naive", th: freshThreads(), sessions: { ...START }, version: 0, lock: null, trace: [],
    runBroke: { overSold: false, loggedOut: false }, found: { overSold: 0, loggedOut: 0 },
    explored: {}, guess: null, log: [], seq: 0,
  };
}

/* ---------------- invariants ---------------- */

export const seatsUsed = (s: Pick<State, "sessions">) => Object.keys(s.sessions).length;
/** Invariant 1: never more sessions than seats on the plan. */
export const overSold = (s: Pick<State, "sessions">) => seatsUsed(s) > SEATS;
/** Invariant 2: every token handed out is still the stored one. A thread whose token is not is logged out. */
export function loggedOut(s: Pick<State, "sessions" | "th">): Tid[] {
  return TIDS.filter((t) => {
    const r = s.th[t].result;
    return s.th[t].done && r !== null && r !== FULL && s.sessions[USER[t]] !== r;
  });
}
export const finished = (s: Pick<State, "th">) => TIDS.every((t) => s.th[t].done);

/** A thread can run its next step unless it is done or another thread holds the lock. */
export function canStep(s: State, t: Tid): boolean {
  if (s.th[t].done) return false;
  return !(s.mode === "lock" && s.lock !== null && s.lock !== t);
}
export const blocked = (s: State, t: Tid) => !s.th[t].done && !canStep(s, t);

/* ---------------- execution ---------------- */

function clone(s: State): State {
  return {
    ...s,
    th: { T1: { ...s.th.T1 }, T2: { ...s.th.T2 }, T3: { ...s.th.T3 } },
    sessions: { ...s.sessions }, trace: [...s.trace], runBroke: { ...s.runBroke }, found: { ...s.found },
    log: [...s.log],
  };
}

function log(s: State, e: Omit<Ev, "id">) {
  s.seq++;
  s.log = [{ ...e, id: s.seq }, ...s.log].slice(0, 6);
}

function finish(s: State, t: Tid, result: string, quiet: boolean, why: string) {
  const th = s.th[t];
  th.done = true;
  th.result = result;
  if (s.mode === "lock" && s.lock === t) s.lock = null;
  if (!quiet) log(s, { ok: result !== FULL, text: `${DEVICE[t]}: ${why}`, path: [t, result === FULL ? "FULL" : result] });
}

/** Run one step of thread t in place. `quiet` skips the event log (used when exploring). */
function exec(s: State, t: Tid, quiet = false) {
  const th = s.th[t];
  const user = USER[t];
  const tok = tokenOf(t);
  const say = (e: Omit<Ev, "id">) => { if (!quiet) log(s, e); };
  s.trace.push(t);
  if (s.mode === "snapshot") {
    switch (th.pc) {
      case 0:
        th.snap = { ...s.sessions };
        th.snapVer = s.version;
        th.pc = 1;
        say({ ok: true, text: `${t} took snapshot v${s.version}: ${Object.keys(th.snap).join(", ")}.`, path: [t, "load", `v${s.version}`] });
        return;
      case 1: {
        const snap = th.snap!;
        if (snap[user]) return finish(s, t, snap[user], quiet, `${user} already has a seat in the snapshot, so it returns ${snap[user]}.`);
        if (Object.keys(snap).length >= SEATS) return finish(s, t, FULL, quiet, `the snapshot shows ${SEATS} of ${SEATS} seats used: rejected.`);
        th.pc = 2;
        say({ ok: true, text: `${t} sees a free seat in snapshot v${th.snapVer}.`, path: [t, "check", "free"] });
        return;
      }
      case 2:
        if (s.version === th.snapVer) {
          s.sessions = { ...th.snap!, [user]: tok };
          s.version++;
          return finish(s, t, tok, quiet, `compare-and-swap succeeded. Snapshot v${s.version} adds ${user} → ${tok}.`);
        }
        th.retries++;
        th.pc = 0;
        say({ ok: false, text: `${t}'s compare-and-swap failed: the snapshot is v${s.version}, not v${th.snapVer}. It starts again from the new one.`, path: [t, "cas", "fail", "retry"] });
        return;
    }
    return;
  }
  if (s.mode === "lock" && th.pc === 0) s.lock = t;
  switch (th.pc) {
    case 0: {
      const have = s.sessions[user];
      if (have) return finish(s, t, have, quiet, `get(${user}) found ${have}, so it returns it.`);
      th.pc = 1;
      say({ ok: true, text: `${t} get(${user}): nothing stored.${s.mode === "lock" ? ` ${t} holds the lock.` : ""}`, path: [t, `get(${user})`, "miss"] });
      return;
    }
    case 1: {
      const n = seatsUsed(s);
      if (n >= SEATS) return finish(s, t, FULL, quiet, `size() is ${n}, all ${SEATS} seats used: rejected.`);
      th.pc = 2;
      say({ ok: true, text: `${t} size() is ${n}, under ${SEATS}: a seat looks free.`, path: [t, "size()", `${n}`] });
      return;
    }
    case 2: {
      if (s.mode === "putIfAbsent" && s.sessions[user]) {
        const have = s.sessions[user];
        return finish(s, t, have, quiet, `putIfAbsent found ${have} already stored and returns it instead of ${tok}.`);
      }
      const had = s.sessions[user];
      s.sessions[user] = tok;
      return finish(s, t, tok, quiet, had ? `put(${user}, ${tok}) overwrote ${had}. Whoever holds ${had} is now logged out.` : `put(${user}, ${tok}). ${seatsUsed(s)} seats used.`);
    }
  }
}

/** After a step: notice a new break in this run. */
function check(s: State) {
  if (overSold(s) && !s.runBroke.overSold) {
    s.runBroke.overSold = true;
    s.found.overSold++;
    log(s, { ok: false, text: `Oversold: ${seatsUsed(s)} sessions on a ${SEATS}-seat plan, though every map call was thread-safe.`, path: ["size", `${seatsUsed(s)} > ${SEATS}`] });
  }
  const lo = loggedOut(s);
  if (lo.length && !s.runBroke.loggedOut) {
    s.runBroke.loggedOut = true;
    s.found.loggedOut++;
    log(s, { ok: false, text: `Logged out: ${lo.map((t) => DEVICE[t]).join(", ")} got a token that is no longer stored. The next request gets a 401.`, path: [lo[0], "token", "gone"] });
  }
}

function restartRun(s: State) {
  s.th = freshThreads();
  s.sessions = { ...START };
  s.version = 0;
  s.lock = null;
  s.trace = [];
  s.runBroke = { overSold: false, loggedOut: false };
}

/* ---------------- exploring every order ---------------- */

/** Every complete schedule of the three logins under a mode, classified. Pure. */
export function explore(mode: Mode): Explore {
  const out: Explore = { mode, orders: 0, overSold: 0, loggedOut: 0, ok: 0, retries: 0, firstOverSold: null, firstLoggedOut: null };
  const base: State = { ...init(), mode };
  const walk = (s: State) => {
    const next = TIDS.filter((t) => canStep(s, t));
    if (next.length === 0) {
      out.orders++;
      const os = overSold(s), lo = loggedOut(s).length > 0;
      if (os) { out.overSold++; out.firstOverSold ??= [...s.trace]; }
      if (lo) { out.loggedOut++; out.firstLoggedOut ??= [...s.trace]; }
      if (!os && !lo) out.ok++;
      out.retries += TIDS.reduce((n, t) => n + s.th[t].retries, 0);
      return;
    }
    for (const t of next) {
      const c = clone(s);
      exec(c, t, true);
      walk(c);
    }
  };
  walk(base);
  return out;
}

/* ---------------- step ---------------- */

export const ANSWER: Guess = "yes";
export const revealed = (s: State) => s.found.overSold + s.found.loggedOut > 0 || s.explored.naive !== undefined;

export const MODE_TEXT: Record<Mode, string> = {
  naive: "Each line is one thread-safe map call: get, then size, then put.",
  putIfAbsent: "The put becomes putIfAbsent: if a token is already stored, it returns that one instead.",
  lock: "One lock around the whole login: get, size and put run as one step.",
  snapshot: "The sessions are an immutable map. A login builds a new one and publishes it with compare-and-swap, retrying if someone published first.",
};

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset":
      return init();
    case "guess":
      return revealed(st) ? st : { ...st, guess: a.guess };
    case "mode": {
      if (a.mode === st.mode) return st;
      const s = clone(st);
      s.mode = a.mode;
      restartRun(s);
      log(s, { ok: true, text: MODE_TEXT[a.mode], path: ["new code"] });
      return s;
    }
    case "step": {
      if (!canStep(st, a.t)) return st;
      const s = clone(st);
      exec(s, a.t);
      check(s);
      return s;
    }
    case "replay": {
      // Start fresh and follow the order. A thread that cannot run when its turn comes waits;
      // anything left at the end finishes in T1, T2, T3 order.
      const s = clone(st);
      restartRun(s);
      log(s, { ok: true, text: `Replaying ${a.order.join(" ")} under this code.`, path: ["replay"] });
      let waited = 0;
      for (const t of a.order) {
        if (canStep(s, t)) { exec(s, t); check(s); } else if (!s.th[t].done) waited++;
      }
      for (let guard = 0; !finished(s) && guard < 30; guard++) {
        const t = TIDS.find((x) => canStep(s, x));
        if (!t) break;
        exec(s, t);
        check(s);
      }
      if (waited) log(s, { ok: true, text: `${waited} step${waited === 1 ? "" : "s"} in that order could not run: the thread was waiting for the lock.`, path: ["lock", "wait"] });
      return s;
    }
    case "explore": {
      const s = clone(st);
      const e = explore(s.mode);
      s.explored = { ...s.explored, [s.mode]: e };
      log(s, { ok: e.overSold + e.loggedOut === 0, text: `${e.orders} possible orders: ${e.overSold} oversell, ${e.loggedOut} log a tab out, ${e.ok} are correct.`, path: ["every order", `${e.orders}`] });
      return s;
    }
    case "restart": {
      const s = clone(st);
      restartRun(s);
      log(s, { ok: true, text: "The three logins start again. carl holds one of the two seats.", path: ["restart"] });
      return s;
    }
  }
}
