// Purpose: after this, the reader can answer "why does a big upload make small requests slow,
// and which side can fix it: the buffer, the sender or the router's queue?"
// Insight: a sender that waits for a loss fills whatever buffer it finds. More buffer buys more
// delay and no more speed. A sender that measures the path, or a queue that signals early, stops it.
//
// A 60-second fluid model of one slow uplink: every 10 ms it moves the windows and the queue.
// CUBIC follows RFC 9438 (beta 0.7, C 0.4, with the Reno-friendly line). The BBR sender is a
// sketch of version 1: it probes with 1.25x, drains with 0.75x and empties the pipe every 10 s.
// FQ-CoDel gives each flow a queue and uses CoDel's control law (target 5 ms, interval 100 ms).

export const RATE = 2500; // bytes per ms: 20 Mbit/s
export const MTU = 1500;
export const BASE = 40; // ms round trip without a queue
export const BDP = (RATE * BASE) / MTU; // packets, about 67
export const TRIPS = 3; // TCP, TLS 1.3, request
export const LIMIT = 1000; // ms until the card terminal gives up
export const SECONDS = 60;
export const BUFFERS = [32, 64, 128, 256, 512, 1024, 2048]; // KB
const TARGET = 5, INTERVAL = 100, DT = 10;

export type Sender = "cubic" | "bbr";
export type Queue = "plain" | "fq";
export interface Setup { buffer: number; sender: Sender; queue: Queue; other: boolean; ecn: boolean }
export interface Result {
  /** Time of one card payment, sampled four times a second. */
  pay: number[];
  typical: number;
  worst: number;
  /** Share of the samples in which the terminal gave up. */
  late: number;
  /** MB/s that the link carried, for all uploads together. */
  speed: number;
  lost: number;
  marked: number;
}

interface Flow {
  kind: Sender; w: number; slow: boolean; wmax: number; est: number; since: number; lastCut: number;
  above: number | null; dropping: boolean; next: number; count: number;
}
const flow = (kind: Sender): Flow => ({ kind, w: 10, slow: true, wmax: 0, est: 0, since: 0, lastCut: -1e9, above: null, dropping: false, next: 0, count: 0 });

/** One reaction per round trip, however many packets were lost. */
function cut(f: Flow, t: number, rtt: number) {
  if (f.kind === "bbr" || t - f.lastCut < rtt) return;
  f.wmax = f.w;
  f.w = Math.max(2, f.w * 0.7);
  f.est = f.w;
  f.slow = false;
  f.since = t;
  f.lastCut = t;
}

function grow(f: Flow, t: number, rtt: number, bdp: number) {
  if (f.kind === "bbr") {
    if (f.slow) {
      f.w *= 2 ** (DT / rtt);
      if (f.w >= 2.885 * bdp) f.slow = false;
      return;
    }
    if (t % 10_000 < 200) { f.w = 4; return; }
    const phase = Math.floor(t / BASE) % 8;
    f.w = bdp * (phase === 0 ? 1.25 : 1);
    return;
  }
  if (f.slow) { f.w *= 2 ** (DT / rtt); return; }
  const k = Math.cbrt((f.wmax * 0.3) / 0.4);
  const s = (t - f.since) / 1000;
  f.est += (0.53 * DT) / rtt;
  f.w = Math.max(f.w, 0.4 * (s - k) ** 3 + f.wmax, f.est);
}

/** CoDel: true when it wants to signal this flow now. */
function codel(f: Flow, t: number, wait: number): boolean {
  if (wait < TARGET) { f.above = null; f.dropping = false; return false; }
  if (f.above === null) { f.above = t; return false; }
  if (!f.dropping) {
    if (t - f.above < INTERVAL) return false;
    f.dropping = true;
    f.count = t - f.next < 16 * INTERVAL && f.count > 2 ? f.count - 2 : 1;
    f.next = t + INTERVAL / Math.sqrt(f.count);
    return true;
  }
  if (t < f.next) return false;
  f.count++;
  f.next = t + INTERVAL / Math.sqrt(f.count);
  return true;
}

export function simulate(s: Setup): Result {
  const flows = [flow(s.sender), ...(s.other ? [flow("cubic")] : [])];
  const buffer = (s.buffer * 1024) / MTU;
  const pay: number[] = [];
  let lost = 0, marked = 0, carried = 0;
  for (let t = 0; t < SECONDS * 1000; t += DT) {
    const share = BDP / flows.length;
    let wait: number;
    if (s.queue === "plain") {
      // One queue: everybody waits behind everybody.
      const inflight = flows.reduce((n, f) => n + f.w, 0);
      let q = Math.max(0, inflight - BDP);
      const rtt = BASE + (q * MTU) / RATE;
      if (q > buffer) {
        lost += q - buffer;
        q = buffer;
        for (const f of flows) cut(f, t, rtt);
      }
      wait = (q * MTU) / RATE;
      carried += Math.min(1, inflight / BDP) * RATE * DT;
      for (const f of flows) grow(f, t, BASE + wait, share);
    } else {
      // A queue per flow: a payment waits for at most one packet of each upload.
      wait = (flows.length * MTU) / RATE;
      const waits = flows.map((f) => (Math.max(0, f.w - share) * MTU) / (RATE / flows.length));
      const total = flows.reduce((n, f) => n + Math.max(0, f.w - share), 0);
      flows.forEach((f, i) => {
        const rtt = BASE + waits[i];
        const full = total > buffer && f.w - share > buffer / flows.length;
        if (codel(f, t, waits[i]) || full) {
          if (s.ecn && !full) marked++; else lost++;
          cut(f, t, rtt);
        }
        carried += Math.min(1, f.w / share) * (RATE / flows.length) * DT;
        grow(f, t, rtt, share);
      });
    }
    if (t % 250 === 0) pay.push(Math.round(TRIPS * (BASE + wait)));
  }
  const sorted = [...pay].sort((a, b) => a - b);
  return {
    pay,
    typical: sorted[Math.floor(sorted.length / 2)],
    worst: sorted[sorted.length - 1],
    late: pay.filter((p) => p > LIMIT).length / pay.length,
    speed: Math.round((carried / (SECONDS * 1000) / 1000) * 100) / 100,
    lost: Math.round(lost),
    marked,
  };
}

export type Prediction = "faster" | "slow" | "nothing";
export interface State extends Setup {
  tried: Setup[];
  prediction: Prediction | null;
  revealed: boolean;
}
export type Action =
  | { type: "set"; change: Partial<Setup> }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

const START: Setup = { buffer: 512, sender: "cubic", queue: "plain", other: false, ecn: false };
export const init = (): State => ({ ...START, tried: [START], prediction: null, revealed: false });
export const key = (s: Setup) => `${s.buffer}|${s.sender}|${s.queue}|${s.other}|${s.ecn}`;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "set": {
      const next: Setup = { buffer: s.buffer, sender: s.sender, queue: s.queue, other: s.other, ecn: s.ecn, ...a.change };
      if (!BUFFERS.includes(next.buffer)) return s;
      if (next.queue === "plain") next.ecn = false; // a queue that only drops when full never marks
      if (key(next) === key(s)) return s;
      const tried = [...s.tried.filter((x) => key(x) !== key(next)), next].slice(-5);
      return { ...s, ...next, tried, revealed: s.revealed || next.buffer > START.buffer };
    }
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
