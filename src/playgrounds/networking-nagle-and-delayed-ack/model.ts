// Purpose: after this, the reader can answer "why does this small request take 40 ms on a fast
// network, and what do I change?"
// Insight: the sender holds its second small packet until the first is acknowledged, and the
// receiver holds that acknowledgement in the hope of an answer to send with it. Each waits for the
// other until a timer ends it. One write call for one message removes the wait and a packet.
//
// The sender follows Linux: a partial segment waits while an earlier partial segment is
// unacknowledged (Minshall's form of Nagle's rule), and full segments never wait. The receiver
// acknowledges at once when more than one full segment is unacknowledged, otherwise after the
// chosen delay. An answer carries the acknowledgement with it. Nothing is lost and windows are open.

export const MSS = 1460;
export const HEADER = 4;
/** The server's own work, in ms. */
export const WORK = 0.1;
/** IPv4 and TCP headers without options. */
export const OVERHEAD = 40;
export const RTTS = [0.2, 2, 20, 80];
export const ACK_DELAYS = [0, 40, 200];
export const PIECES = 40;

export type Writes = "two" | "one" | "many";
export type Prediction = "fast" | "stall" | "trip";
export interface Setup { writes: Writes; body: number; nodelay: boolean; ackDelay: number; rtt: number }
export interface Packet { from: "client" | "server"; at: number; lands: number; bytes: number; kind: "data" | "ack" | "reply" }
export interface Run {
  packets: Packet[];
  /** When the client has the answer. */
  total: number;
  /** Data packets the client sent. */
  sent: number;
  /** Client bytes held back by Nagle's rule, from when until when. */
  held: { bytes: number; from: number; to: number } | null;
  /** The receiver sat on an acknowledgement from when until when. */
  ackWait: { from: number; to: number } | null;
}

export function pieces(s: Setup): number[] {
  const all = HEADER + s.body;
  if (s.writes === "one") return [all];
  if (s.writes === "two") return [HEADER, s.body];
  const upTo = (i: number) => Math.floor((i * all) / PIECES);
  return Array.from({ length: PIECES }, (_, i) => upTo(i + 1) - upTo(i));
}

export function simulate(s: Setup): Run {
  const all = HEADER + s.body, half = s.rtt / 2;
  const packets: Packet[] = [];
  let written = 0, sent = 0, acked = 0, smallEnd = 0; // client
  let held: Run["held"] = null;

  const push = (t: number) => {
    while (sent < written) {
      const n = Math.min(MSS, written - sent);
      if (n < MSS && !s.nodelay && smallEnd > acked) {
        held = { bytes: written - sent, from: held?.from ?? t, to: t };
        return;
      }
      packets.push({ from: "client", at: t, lands: t + half, bytes: n, kind: "data" });
      sent += n;
      if (n < MSS) smallEnd = sent;
    }
  };
  for (const n of pieces(s)) { written += n; push(0); }

  let got = 0, ackedByServer = 0, timer: { from: number; to: number } | null = null, ackWait: Run["ackWait"] = null;
  for (let next = 0; ;) {
    const p = packets.filter((x) => x.kind === "data")[next];
    // The timer ends before anything else lands: send the bare acknowledgement.
    if (timer && (!p || timer.to < p.lands)) {
      ackWait = timer;
      ack(timer.to);
      timer = null;
      continue;
    }
    if (!p) break;
    next++;
    got += p.bytes;
    if (got === all) {
      // The answer is ready before the timer ends and takes the acknowledgement along.
      const at = p.lands + WORK;
      packets.push({ from: "server", at, lands: at + half, bytes: HEADER, kind: "reply" });
      break;
    }
    if (got - ackedByServer > MSS || s.ackDelay === 0) { timer = null; ack(p.lands); }
    else timer ??= { from: p.lands, to: p.lands + s.ackDelay };
  }
  function ack(t: number) {
    ackedByServer = got;
    packets.push({ from: "server", at: t, lands: t + half, bytes: 0, kind: "ack" });
    acked = Math.max(acked, ackedByServer);
    if (held && sent < written && smallEnd <= acked) {
      held = { ...held, to: t + half };
      const keep: Run["held"] = held;
      push(t + half);
      held = keep;
    }
  }
  const reply = packets.find((x) => x.kind === "reply")!;
  return { packets, total: reply.lands, sent: packets.filter((x) => x.kind === "data").length, held, ackWait };
}

export interface State {
  setup: Setup;
  sent: boolean;
  /** Calls one page makes, one after another. */
  calls: number;
  history: { setup: Setup; total: number; packets: number }[];
  prediction: Prediction | null;
}

export type Action =
  | { type: "send" }
  | { type: "set"; change: Partial<Setup> }
  | { type: "calls"; n: number }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const START: Setup = { writes: "two", body: 200, nodelay: false, ackDelay: 40, rtt: 0.2 };
export const init = (): State => ({ setup: START, sent: false, calls: 20, history: [], prediction: null });

const same = (a: Setup, b: Setup) => a.writes === b.writes && a.body === b.body && a.nodelay === b.nodelay && a.ackDelay === b.ackDelay && a.rtt === b.rtt;
function record(s: State): State {
  const r = simulate(s.setup);
  return { ...s, history: [{ setup: s.setup, total: r.total, packets: r.sent }, ...s.history.filter((h) => !same(h.setup, s.setup))].slice(0, 5) };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "send":
      return record({ ...s, sent: true });
    case "set": {
      const setup = { ...s.setup, ...a.change };
      // Forty small writes are about a small message.
      if (setup.writes === "many") setup.body = 200;
      const n = { ...s, setup };
      return s.sent ? record(n) : n;
    }
    case "calls":
      return { ...s, calls: a.n };
    case "predict":
      return s.sent ? s : { ...s, prediction: a.value };
    case "reset":
      return init();
  }
}
