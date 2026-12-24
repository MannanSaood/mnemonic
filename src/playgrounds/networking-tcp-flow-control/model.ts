// Purpose: after this, the reader can answer "what happens to the sender when the reader is slow,
// and does a bigger buffer fix it?"
// Insight: a slow reader fills its buffer, the window closes and the sender's write() blocks. No
// byte is lost. The sender ends at the reader's speed whatever the buffer size.
//
// One tick is 10 ms and sizes are in KB. The path takes one tick each way and never drops data, so
// the receiver's window is the only limit (congestion control is another lesson). The window's
// right edge never moves back, and updates wait for a useful amount of space (RFC 9293, 3.8.6).

export const TICK_MS = 10;
/** The sending program tries to write this much per tick: 800 KB/s. */
export const APP_RATE = 8;
export const SEND_BUF = 64;
export const LINK = 16;
export const BUFS = [32, 64, 256];
export const MIN_UPDATE = 2;
export const MAX_RATE = 10;
/** First zero-window probe after one RTO (200 ms), then the interval doubles. */
export const PROBE_TICKS = 20;
export const HISTORY = 120;

interface Data { at: number; to: number; probe: boolean }
interface Ack { at: number; ack: number; edge: number }
export interface Sample { fill: number; wnd: number; blocked: boolean }
export type Prediction = "error" | "blocks" | "lost";

export interface State {
  t: number;
  buf: number;
  rate: number;
  probes: boolean;
  loseUpdates: boolean;
  written: number;
  sndNxt: number;
  sndUna: number;
  sndEdge: number;
  rcvNxt: number;
  read: number;
  rcvEdge: number;
  data: Data[];
  acks: Ack[];
  probeAt: number | null;
  probeEvery: number;
  probesSent: number;
  updatesLost: number;
  blockedTicks: number;
  blocked: boolean;
  /** Tick of the last reader-speed change, and how long after it write() first blocked. */
  changedAt: number;
  blockedAfter: number | null;
  history: Sample[];
  prediction: Prediction | null;
  revealed: boolean;
}

export type Action =
  | { type: "tick"; n: number }
  | { type: "rate"; rate: number }
  | { type: "buf"; buf: number }
  | { type: "probes"; on: boolean }
  | { type: "loseUpdates"; on: boolean }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => fresh(64);

function fresh(buf: number): State {
  return {
    t: 0, buf, rate: APP_RATE, probes: true, loseUpdates: false,
    written: 0, sndNxt: 0, sndUna: 0, sndEdge: buf, rcvNxt: 0, read: 0, rcvEdge: buf,
    data: [], acks: [], probeAt: null, probeEvery: PROBE_TICKS, probesSent: 0, updatesLost: 0,
    blockedTicks: 0, blocked: false, changedAt: 0, blockedAfter: null, history: [], prediction: null, revealed: false,
  };
}

export const inReceiveBuffer = (s: State) => s.rcvNxt - s.read;
export const inSendBuffer = (s: State) => s.written - s.sndNxt;
export const inFlight = (s: State) => s.sndNxt - s.rcvNxt;
/** What the receiver currently advertises. */
export const advertised = (s: State) => s.rcvEdge - s.rcvNxt;
/** What the sender may still send, as far as it knows. */
export const usable = (s: State) => s.sndEdge - s.sndNxt;
/** Closed window, waiting data, nothing on the way that could reopen it. */
export const stuck = (s: State) =>
  usable(s) === 0 && inSendBuffer(s) > 0 && inReceiveBuffer(s) === 0 && s.data.length === 0 && s.acks.length === 0;

function tick(s0: State): State {
  const s = { ...s0, t: s0.t + 1 };

  // Receiver: take what arrived, let the program read, then decide about the window.
  const landed = s.data.filter((d) => d.at <= s.t);
  s.data = s.data.filter((d) => d.at > s.t);
  for (const d of landed) s.rcvNxt = Math.max(s.rcvNxt, d.to);
  s.read += Math.min(s.rate, s.rcvNxt - s.read);
  const before = s.rcvEdge - s.rcvNxt;
  const now = s.read + s.buf - s.rcvNxt;
  const useful = now - before >= MIN_UPDATE;
  if (landed.length) {
    if (useful) s.rcvEdge = s.rcvNxt + now;
    s.acks = [...s.acks, { at: s.t + 1, ack: s.rcvNxt, edge: s.rcvEdge }];
  } else if (useful && now >= 2 * before) {
    // A pure window update. It carries no data, so nobody would notice if it were lost.
    s.rcvEdge = s.rcvNxt + now;
    if (s.loseUpdates) s.updatesLost++;
    else s.acks = [...s.acks, { at: s.t + 1, ack: s.rcvNxt, edge: s.rcvEdge }];
  }

  // Sender: apply ACKs, let the program write, send what the window allows.
  for (const a of s.acks.filter((x) => x.at <= s.t)) {
    s.sndUna = Math.max(s.sndUna, a.ack);
    s.sndEdge = Math.max(s.sndEdge, a.edge);
  }
  s.acks = s.acks.filter((x) => x.at > s.t);
  const put = Math.min(APP_RATE, SEND_BUF - (s.written - s.sndUna));
  s.written += put;
  s.blocked = put < APP_RATE;
  if (s.blocked) {
    s.blockedTicks++;
    if (s.blockedAfter === null) s.blockedAfter = s.t - s.changedAt;
    if (put === 0) s.revealed = true;
  }
  const n = Math.min(s.written - s.sndNxt, s.sndEdge - s.sndNxt, LINK);
  if (n > 0) {
    s.sndNxt += n;
    s.data = [...s.data, { at: s.t + 1, to: s.sndNxt, probe: false }];
  }

  // Persist timer: a closed window with data waiting and nothing in flight.
  if (s.sndEdge > s.sndNxt || s.written === s.sndNxt || s.sndUna < s.sndNxt) {
    s.probeAt = null;
    s.probeEvery = PROBE_TICKS;
  } else if (s.probeAt === null) {
    s.probeAt = s.t + PROBE_TICKS;
  } else if (s.t >= s.probeAt) {
    if (s.probes) {
      s.data = [...s.data, { at: s.t + 1, to: s.rcvNxt, probe: true }];
      s.probesSent++;
    }
    s.probeEvery *= 2;
    s.probeAt = s.t + s.probeEvery;
  }

  s.history = [...s.history, { fill: inReceiveBuffer(s), wnd: advertised(s), blocked: s.blocked }].slice(-HISTORY);
  return s;
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "tick": {
      let n = s;
      for (let i = 0; i < a.n; i++) n = tick(n);
      return n;
    }
    case "rate":
      return a.rate === s.rate ? s : { ...s, rate: a.rate, changedAt: s.t, blockedAfter: null };
    case "buf":
      return { ...fresh(a.buf), rate: s.rate, probes: s.probes, loseUpdates: s.loseUpdates, prediction: s.prediction, revealed: s.revealed };
    case "probes":
      return { ...s, probes: a.on };
    case "loseUpdates":
      return { ...s, loseUpdates: a.on };
    case "predict":
      return s.revealed ? s : { ...s, prediction: a.value };
    case "reset":
      return init();
  }
}
