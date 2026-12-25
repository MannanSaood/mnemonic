// Purpose: after this, the reader can answer "which closed connections go away by themselves,
// which stay until my program acts, and what runs out in each case?"
// Insight: TIME_WAIT has a timer and sits with the side that closes first. CLOSE_WAIT has none:
// it ends when the program closes or dies. Stop the traffic and the difference shows.
//
// Three programs, each on its own machine, send the same requests to one server address. The
// limits are Linux defaults: 28,232 ephemeral ports, TIME_WAIT 60 s. 1,024 is a common soft limit
// on open files. One simulated second per tick.

export const PORTS = 60999 - 32768 + 1;
export const TIME_WAIT_S = 60;
export const OPEN_FILES = 1024;
export const POOL = 10;
export const RATES = [5, 100, 800] as const;
export type Rate = (typeof RATES)[number];
export type First = "client" | "server";
export type LaneId = "closes" | "forgets" | "reuses";
export type Prediction = "closes" | "forgets" | "both";

export interface Lane {
  id: LaneId;
  open: number;
  /** TIME_WAIT entries on this machine, grouped by the second in which they started. */
  waits: { t: number; n: number }[];
  closeWait: number;
  /** TIME_WAIT entries this program caused on the server. */
  serverWaits: { t: number; n: number }[];
  ok: number;
  failed: number;
  failedAt: number | null;
  /** Sockets left behind, sampled every 5 s, newest last. */
  history: { wait: number; stuck: number }[];
}
export interface State {
  t: number;
  rate: Rate;
  first: First;
  lanes: Lane[];
  phase: "new" | "busy" | "quiet" | "restarted";
  /** Rows left at the end of the last busy minute, for the result sentence. */
  peak: { closes: number; forgets: number } | null;
  prediction: Prediction | null;
  revealed: boolean;
}
export type Action =
  | { type: "run" }
  | { type: "quiet" }
  | { type: "restart" }
  | { type: "rate"; value: Rate }
  | { type: "first"; value: First }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

const lane = (id: LaneId): Lane => ({ id, open: id === "reuses" ? POOL : 0, waits: [], closeWait: 0, serverWaits: [], ok: 0, failed: 0, failedAt: null, history: [] });
export const init = (): State => ({
  t: 0, rate: 100, first: "client", lanes: [lane("closes"), lane("forgets"), lane("reuses")], phase: "new", peak: null, prediction: null, revealed: false,
});

export const sum = (w: { n: number }[]) => w.reduce((a, x) => a + x.n, 0);
export const byId = (s: State, id: LaneId) => s.lanes.find((l) => l.id === id)!;
const HISTORY = 36;

function tick(l: Lane, t: number, rate: number, first: First): Lane {
  const alive = (w: { t: number; n: number }) => w.t + TIME_WAIT_S > t;
  const n = { ...l, waits: l.waits.filter(alive), serverWaits: l.serverWaits.filter(alive) };
  if (rate > 0) {
    if (l.id === "reuses") n.ok += rate;
    else {
      const freePorts = PORTS - sum(n.waits) - n.closeWait;
      const freeFiles = OPEN_FILES - n.closeWait;
      const made = Math.max(0, Math.min(rate, freePorts, l.id === "forgets" ? freeFiles : rate));
      n.ok += made;
      n.failed += rate - made;
      if (made < rate && n.failedAt === null) n.failedAt = t;
      if (made > 0) {
        // A program that never closes always leaves the first close to the server.
        if (l.id === "forgets") n.closeWait += made;
        else if (first === "client") n.waits = [...n.waits, { t, n: made }];
        // When the server closes first and the client answers with its own close, the wait is the server's.
        else n.serverWaits = [...n.serverWaits, { t, n: made }];
      }
    }
  }
  if (t % 5 === 4) n.history = [...n.history, { wait: sum(n.waits), stuck: n.closeWait }].slice(-HISTORY);
  return n;
}

export function advance(s: State, seconds: number, rate: number): State {
  let lanes = s.lanes;
  for (let i = 0; i < seconds; i++) lanes = lanes.map((l) => tick(l, s.t + i, rate, s.first));
  const now = s.t + seconds, alive = (w: { t: number }) => w.t + TIME_WAIT_S > now;
  return { ...s, t: now, lanes: lanes.map((l) => ({ ...l, waits: l.waits.filter(alive), serverWaits: l.serverWaits.filter(alive) })) };
}

const fresh = (s: State): State => ({ ...init(), rate: s.rate, first: s.first, prediction: s.prediction, revealed: s.revealed });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "run": {
      const n = advance(s, 60, s.rate);
      return { ...n, phase: "busy", peak: { closes: sum(byId(n, "closes").waits), forgets: byId(n, "forgets").closeWait } };
    }
    case "quiet": return { ...advance(s, 60, 0), phase: s.peak ? "quiet" : s.phase, revealed: s.revealed || s.peak !== null };
    case "restart":
      // A dying process has its sockets closed by the kernel. The pool closes first, so it leaves waits.
      return { ...s, phase: s.peak ? "restarted" : s.phase, lanes: s.lanes.map((l) => ({ ...l, closeWait: 0, waits: l.id === "reuses" ? [...l.waits, { t: s.t, n: POOL }] : l.waits })) };
    case "rate": return { ...fresh(s), rate: a.value };
    case "first": return { ...fresh(s), first: a.value };
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
