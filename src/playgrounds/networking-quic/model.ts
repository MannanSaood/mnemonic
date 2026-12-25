// Purpose: after this, the reader can answer "how long is a new connection silent before it sends
// data, and what does a change of network do to a TCP connection and to a QUIC connection?"
// Insight: TCP is tied to two addresses and has one order for everything. QUIC finds the connection
// by an id, opens in one round trip and keeps an order per stream.
//
// A phone uploads four photos of five packets each. The pieces take turns, one packet every 5 ms.
// Times are measured at the server. The app hears about the new network at once, and on TCP it goes
// on exactly where it stopped, which is the best case for TCP. The congestion window is left out.

export const PHOTOS = "ABCD";
export const PER = 5;
export const PACKETS = PHOTOS.length * PER;
export const GAP = 5;
export const LOST = 5;
export const MIN_RTT = 20, MAX_RTT = 300;

export type Proto = "tcp" | "quic";
export const PROTOS: Proto[] = ["tcp", "quic"];
/** Round trips before the client may send data on a new connection. TLS is version 1.3. */
export const SETUP: Record<Proto, string[]> = { tcp: ["TCP", "TLS"], quic: ["QUIC"] };

export interface Packet { n: number; photo: number; sent: number; arrive: number; deliver: number; lost: boolean }
export interface Span { from: number; to: number; what: string }
export interface Run {
  proto: Proto;
  packets: Packet[];
  /** When each photo is complete at the server. */
  done: number[];
  /** Handshake round trips, at the start and after a move. */
  setup: Span[];
  /** When the phone changed networks, and for how long nothing new was sent. */
  moved: number | null;
  silent: number;
  connections: number;
}

/** `moveAfter` is the last packet sent on Wi-Fi, or 0 to stay. */
export function simulate(proto: Proto, rtt: number, moveAfter: number, lose: boolean): Run {
  const steps = SETUP[proto];
  const setup: Span[] = [];
  const open = (at: number) => steps.reduce((t, what) => { setup.push({ from: t, to: t + rtt, what }); return t + rtt; }, at);
  const start = open(0);
  const moves = moveAfter > 0 && moveAfter < PACKETS;
  const moved = moves ? start + moveAfter * GAP : null;
  // TCP needs a new connection. QUIC sends its next packet from the new address.
  const resume = moved === null ? 0 : proto === "tcp" ? open(moved) : moved;

  const queues = proto === "tcp" ? [0] : PHOTOS.split("").map(() => 0);
  const packets: Packet[] = [];
  for (let i = 0; i < PACKETS; i++) {
    const n = i + 1, photo = i % PHOTOS.length, lost = lose && n === LOST;
    const sent = moves && n > moveAfter ? resume + (n - moveAfter - 1) * GAP : start + i * GAP;
    let copy = sent + rtt; // the sender finds out about one round trip later
    if (lost && proto === "tcp" && moved !== null && n <= moveAfter && copy > moved) copy = Math.max(copy, resume);
    const arrive = (lost ? copy : sent) + rtt / 2;
    const q = proto === "tcp" ? 0 : photo;
    queues[q] = Math.max(queues[q], arrive);
    packets.push({ n, photo, sent, arrive, deliver: queues[q], lost });
  }
  return {
    proto, packets, setup, moved,
    done: PHOTOS.split("").map((_, p) => Math.max(...packets.filter((k) => k.photo === p).map((k) => k.deliver))),
    silent: moved === null ? 0 : resume - moved,
    connections: moved !== null && proto === "tcp" ? 2 : 1,
  };
}

export const total = (r: Run) => Math.max(...r.done);
/** Photos that a loss made later, compared with the same run without it. */
export const delayed = (r: Run, s: State) => {
  const clean = simulate(r.proto, s.rtt, s.moveAfter, false);
  return r.done.flatMap((t, i) => (t > clean.done[i] ? [i] : []));
};
export const runs = (s: State) => PROTOS.map((p) => simulate(p, s.rtt, s.moveAfter, s.lose));

export type Prediction = "same" | "two" | "stop";
export interface State {
  rtt: number;
  moveAfter: number;
  lose: boolean;
  prediction: Prediction | null;
  revealed: boolean;
}
export type Action =
  | { type: "rtt"; ms: number }
  | { type: "move"; after: number }
  | { type: "lose"; on: boolean }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({ rtt: 100, moveAfter: 0, lose: false, prediction: null, revealed: false });
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "rtt": return { ...s, rtt: clamp(a.ms, MIN_RTT, MAX_RTT) };
    case "move": {
      const moveAfter = clamp(a.after, 0, PACKETS - 1);
      return { ...s, moveAfter, revealed: s.revealed || moveAfter > 0 };
    }
    case "lose": return { ...s, lose: a.on };
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
