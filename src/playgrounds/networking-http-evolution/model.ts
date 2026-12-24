// Purpose: after this, the reader can answer "when a packet is lost, which responses wait for it in
// HTTP/1.1, HTTP/2 and HTTP/3, and why?"
// Insight: everything that shares one ordered queue waits together. HTTP/1.1 queues requests, HTTP/2
// puts all responses into one TCP queue, and HTTP/3 gives each response its own queue.
//
// Eight responses of four packets each. One packet arrives per millisecond, a round trip takes
// 50 ms, and connections are already open. A lost packet's copy arrives one round trip after the
// original would have. The same numbered packets are lost for every protocol.

export const RESPONSES = 8;
export const PER = 4;
export const PACKETS = RESPONSES * PER;
export const RTT = 50;
export const NAMES = "ABCDEFGH";

export type Proto = "h1" | "h2" | "h3";
export const PROTOS: Proto[] = ["h1", "h2", "h3"];
export const PROTO_NAME: Record<Proto, string> = { h1: "HTTP/1.1", h2: "HTTP/2", h3: "HTTP/3" };

/** One packet: when it came in, and when its bytes could be handed to the program. */
export interface Packet { n: number; response: number; arrive: number; deliver: number; lost: boolean }
export interface Response { asked: number; done: number; packets: Packet[] }
export type Conns = 1 | 6;

export function simulate(proto: Proto, lost: number[], conns: Conns): Response[] {
  const out: Response[] = Array.from({ length: RESPONSES }, () => ({ asked: 0, done: 0, packets: [] }));
  let n = 0;
  /** Put the next packet on the link and hand it over in the order of its queue. */
  const arrive = (response: number, t: number, queue: { latest: number }) => {
    n++;
    const gone = lost.includes(n);
    const at = gone ? t + RTT : t;
    queue.latest = Math.max(queue.latest, at);
    out[response].packets.push({ n, response, arrive: at, deliver: queue.latest, lost: gone });
    out[response].done = queue.latest;
  };

  if (proto !== "h1") {
    const shared = { latest: 0 };
    const own = out.map(() => ({ latest: 0 }));
    for (let i = 0; i < PACKETS; i++) arrive(i % RESPONSES, RTT + i, proto === "h2" ? shared : own[i % RESPONSES]);
    return out;
  }

  // HTTP/1.1: a connection takes the next request only after its response is complete.
  let next = 0;
  const lanes = Array.from({ length: conns }, () => ({ response: -1, ready: 0, sent: 0, queue: { latest: 0 } }));
  const take = (lane: (typeof lanes)[number], t: number) => {
    lane.response = next < RESPONSES ? next++ : -1;
    lane.ready = t + RTT;
    lane.sent = 0;
    if (lane.response >= 0) out[lane.response].asked = t;
  };
  lanes.forEach((l) => take(l, 0));
  let turn = 0;
  for (let t = 0; lanes.some((l) => l.response >= 0); t++) {
    for (const l of lanes) if (l.response >= 0 && l.sent === PER && t >= out[l.response].done) take(l, out[l.response].done);
    for (let k = 0; k < lanes.length; k++) {
      const l = lanes[(turn + k) % lanes.length];
      if (l.response < 0 || l.sent === PER || t < l.ready) continue;
      arrive(l.response, t, l.queue);
      l.sent++;
      turn = (turn + k + 1) % lanes.length;
      break;
    }
  }
  return out;
}

export interface Summary { proto: Proto; responses: Response[]; late: number[]; end: number; held: number }

/** Compare with the same run without loss. `held` counts packets that arrived and still had to wait. */
export function summary(proto: Proto, lost: number[], conns: Conns): Summary {
  const responses = simulate(proto, lost, conns), clean = simulate(proto, [], conns);
  return {
    proto, responses,
    late: responses.flatMap((r, i) => (r.done > clean[i].done ? [i] : [])),
    end: Math.max(...responses.map((r) => r.done)),
    held: responses.flatMap((r) => r.packets).filter((p) => p.deliver > p.arrive).length,
  };
}
export const ready = (s: Summary, t: number) => s.responses.filter((r) => r.done <= t).length;
export const all = (st: State) => PROTOS.map((p) => summary(p, st.lost, st.conns));
/** Response whose packet this is on HTTP/2 and HTTP/3, where all eight take turns. */
export const owner = (n: number) => NAMES[(n - 1) % RESPONSES];

export const PRESETS = { none: [], one: [11], three: [6, 11, 20], burst: [9, 10, 11, 12, 13, 14, 15, 16] } satisfies Record<string, number[]>;
export type Preset = keyof typeof PRESETS;

export type Prediction = "one" | "after" | "all";
export interface State {
  lost: number[];
  conns: Conns;
  t: number;
  prediction: Prediction | null;
  revealed: boolean;
}
export type Action =
  | { type: "toggle"; n: number }
  | { type: "preset"; preset: Preset }
  | { type: "conns"; conns: Conns }
  | { type: "time"; t: number }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({ lost: [], conns: 6, t: 100, prediction: null, revealed: false });

export function step(s: State, a: Action): State {
  const lose = (lost: number[]): State => ({ ...s, lost, revealed: s.revealed || lost.length > 0 });
  switch (a.type) {
    case "toggle":
      if (a.n < 1 || a.n > PACKETS) return s;
      return lose(s.lost.includes(a.n) ? s.lost.filter((x) => x !== a.n) : [...s.lost, a.n].sort((x, y) => x - y));
    case "preset": return lose([...PRESETS[a.preset]]);
    case "conns": return { ...s, conns: a.conns };
    case "time": return { ...s, t: Math.max(0, Math.round(a.t)) };
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
