// Purpose. After this, the reader can answer: "Which confirmed payments survive when the leader
// dies, and what did that cost each customer?" A leader ships its log to two followers. The same
// payments are judged under three rules for when to say "paid": at once, after one follower has
// the row, or after both have it. Then the leader dies and the reader promotes a follower.

export type Follower = "f1" | "f2";
export type Mode = "async" | "semi" | "sync";
export type Phase = "running" | "dead" | "promoted" | "returned";
export type Goal = "asyncLoss" | "semiLoss" | "blocked" | "ghost";
export const FOLLOWERS: Follower[] = ["f1", "f2"];
export const MODES: Mode[] = ["async", "semi", "sync"];

/** ms between two payments, and what the leader's own disk write takes */
export const GAP = 20;
export const LOCAL = 2;
export const RTT_MIN = 20, RTT_MAX = 400;

export interface Write {
  /** position in the leader's log, from 1 */
  pos: number;
  t: number;
  /** when each follower has it on disk; Infinity while the follower is down */
  at: Record<Follower, number>;
  /** when the leader has heard back from each follower */
  back: Record<Follower, number>;
}
export interface State {
  t: number;
  writes: Write[];
  /** round trip from the leader to each follower, ms */
  rtt: Record<Follower, number>;
  up: Record<Follower, boolean>;
  mode: Mode;
  phase: Phase;
  leader: Follower | null;
  /** payments taken by the new leader, as log positions */
  fresh: number[];
  done: Goal[];
}
export type Action =
  | { type: "pay"; count: number }
  | { type: "wait"; ms: number }
  | { type: "rtt"; follower: Follower; ms: number }
  | { type: "toggle"; follower: Follower }
  | { type: "mode"; mode: Mode }
  | { type: "kill" }
  | { type: "promote"; follower: Follower }
  | { type: "return" }
  | { type: "reset" };

export const init = (): State => ({
  t: 0, writes: [], rtt: { f1: 60, f2: 200 }, up: { f1: true, f2: true }, mode: "async",
  phase: "running", leader: null, fresh: [], done: [],
});

/** When the customer is told "paid" under a rule. */
export function confirmedAt(w: Write, mode: Mode): number {
  const local = w.t + LOCAL;
  if (mode === "async") return local;
  if (mode === "semi") return Math.max(local, Math.min(w.back.f1, w.back.f2));
  return Math.max(local, w.back.f1, w.back.f2);
}
/** Rows a follower has now. After the leader dies the clock stands still, so nothing more arrives. */
export const has = (s: State, f: Follower) => s.writes.filter((w) => w.at[f] <= s.t).length;
export const confirmed = (s: State, mode: Mode) => s.writes.filter((w) => confirmedAt(w, mode) <= s.t).length;

export interface Outcome {
  confirmed: number;
  waiting: number;
  /** confirmed to the customer, missing on the promoted follower */
  lost: number[];
  /** never confirmed, yet present on the promoted follower */
  ghosts: number[];
  /** wait of the confirmed payments, ms on average */
  wait: number;
  /** payments that cannot be confirmed until a follower comes back */
  stuck: number;
}
export function outcome(s: State, mode: Mode, promoted: Follower | null = s.leader): Outcome {
  const ok = s.writes.filter((w) => confirmedAt(w, mode) <= s.t);
  const not = s.writes.filter((w) => confirmedAt(w, mode) > s.t);
  const missing = (w: Write) => promoted !== null && w.at[promoted] > s.t;
  return {
    confirmed: ok.length,
    waiting: not.length,
    lost: ok.filter(missing).map((w) => w.pos),
    ghosts: promoted === null ? [] : not.filter((w) => !missing(w)).map((w) => w.pos),
    wait: ok.length ? Math.round(ok.reduce((sum, w) => sum + confirmedAt(w, mode) - w.t, 0) / ok.length) : 0,
    stuck: not.filter((w) => confirmedAt(w, mode) === Infinity).length,
  };
}
/** The follower with the longest log. */
export const best = (s: State): Follower => (has(s, "f2") > has(s, "f1") ? "f2" : "f1");
/** Rows that exist only on the old leader after the failover. */
export const orphans = (s: State) => (s.leader ? s.writes.filter((w) => w.at[s.leader!] > s.t).map((w) => w.pos) : []);

function ship(s: State): State {
  const last = s.writes[s.writes.length - 1];
  const w: Write = { pos: s.writes.length + 1, t: s.t, at: { f1: 0, f2: 0 }, back: { f1: 0, f2: 0 } };
  for (const f of FOLLOWERS) {
    // The log is applied in order, so a row never arrives before the one in front of it.
    w.at[f] = s.up[f] ? Math.max(s.t + s.rtt[f] / 2, last?.at[f] ?? 0) : Infinity;
    w.back[f] = s.up[f] ? Math.max(w.at[f] + s.rtt[f] / 2, last?.back[f] ?? 0) : Infinity;
  }
  return { ...s, t: s.t + GAP, writes: [...s.writes, w] };
}

export function step(s: State, a: Action): State {
  const add = (st: State, ...goals: (Goal | false)[]): State => {
    const fresh = goals.filter((g): g is Goal => g !== false && !st.done.includes(g));
    return fresh.length ? { ...st, done: [...st.done, ...fresh] } : st;
  };
  switch (a.type) {
    case "reset": return init();
    case "mode": return { ...s, mode: a.mode };
    case "rtt": return s.phase !== "running" ? s : { ...s, rtt: { ...s.rtt, [a.follower]: Math.max(RTT_MIN, Math.min(RTT_MAX, a.ms)) } };
    case "wait": return s.phase !== "running" ? s : { ...s, t: s.t + a.ms };
    case "pay": {
      if (s.phase === "dead") return s;
      if (s.leader) {
        const from = has(s, s.leader) + s.fresh.length;
        return { ...s, fresh: [...s.fresh, ...Array.from({ length: a.count }, (_, i) => from + i + 1)] };
      }
      let next = s;
      for (let i = 0; i < a.count; i++) next = ship(next);
      return add(next, outcome(next, "sync").stuck > 0 && "blocked");
    }
    case "toggle": {
      if (s.phase !== "running") return s;
      const f = a.follower;
      const up = !s.up[f];
      // Going down: rows still on their way are not received. Coming back: it asks for what it missed.
      const writes = s.writes.map((w) => {
        if (!up) return { ...w, at: { ...w.at, [f]: w.at[f] <= s.t ? w.at[f] : Infinity }, back: { ...w.back, [f]: w.back[f] <= s.t ? w.back[f] : Infinity } };
        return {
          ...w,
          at: { ...w.at, [f]: w.at[f] === Infinity ? s.t + s.rtt[f] : w.at[f] },
          back: { ...w.back, [f]: w.back[f] === Infinity ? s.t + 1.5 * s.rtt[f] : w.back[f] },
        };
      });
      return { ...s, up: { ...s.up, [f]: up }, writes };
    }
    case "kill": return s.phase !== "running" || s.writes.length === 0 ? s : { ...s, phase: "dead" };
    case "promote": {
      if (s.phase !== "dead" || !s.up[a.follower]) return s;
      const next: State = { ...s, phase: "promoted", leader: a.follower };
      const semi = outcome(next, "semi");
      return add(next,
        outcome(next, "async").lost.length > 0 && "asyncLoss",
        semi.lost.length > 0 && "semiLoss",
        semi.ghosts.length > 0 && "ghost");
    }
    case "return": return s.phase !== "promoted" ? s : { ...s, phase: "returned" };
  }
}
