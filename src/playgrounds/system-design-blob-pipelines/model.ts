// Blob-pipelines playground: a 600 MB video goes up from a phone, and the connection keeps dropping.
//
// After this, the reader can answer: how large should one piece of work be? (A break costs the piece
// that was under way. So a piece must be done well before the next break, and it must be large
// enough that the fixed cost of each request does not take over.)
//
// The breaks always come at the same times, so runs can be compared. Every run is worked out in one
// go from the network and the piece size. Plain state + a pure step function.

export type NetId = "office" | "train" | "tunnel";
export const FILE_MB = 600;
export const MB_PER_S = 10;
/** Asking for, starting and confirming one piece. */
export const OVERHEAD_S = 0.2;
/** Finding the network again after a break. */
export const OFFLINE_S = 5;
/** After this long the creator gives up. */
export const GIVE_UP_S = 600;
export const SIZES = [600, 100, 25, 5, 1] as const;
export type Size = (typeof SIZES)[number];

/** How long the connection holds, again and again in this order. Empty: it never breaks. */
export const NETS: { id: NetId; name: string; holds: number[] }[] = [
  { id: "office", name: "Office", holds: [] },
  { id: "train", name: "Train", holds: [14, 23, 9, 31, 12, 18, 26, 7] },
  { id: "tunnel", name: "Tunnels", holds: [4, 7, 3, 6, 5] },
];

export interface Span { kind: "kept" | "lost" | "offline"; from: number; to: number }
export interface Run {
  net: NetId; size: Size; done: boolean;
  seconds: number;
  /** everything that went over the air, thrown away or not */
  sentMb: number; keptMb: number;
  breaks: number; requests: number;
  spans: Span[];
}

const round = (x: number) => Math.round(x * 10) / 10;

export function upload(net: NetId, size: Size): Run {
  const holds = NETS.find((n) => n.id === net)!.holds;
  const each = size / MB_PER_S + OVERHEAD_S;
  let left = FILE_MB / size, t = 0, sent = 0, breaks = 0, requests = 0;
  const spans: Span[] = [];
  const add = (kind: Span["kind"], length: number) => {
    const to = Math.min(GIVE_UP_S, t + length);
    if (to > t) spans.push({ kind, from: round(t), to: round(to) });
    t = to;
  };
  while (left > 0 && t < GIVE_UP_S) {
    const hold = Math.min(holds.length ? holds[breaks % holds.length] : Infinity, GIVE_UP_S - t);
    const fit = Math.min(left, Math.floor(hold / each + 1e-9));
    left -= fit; sent += fit * size; requests += fit;
    add("kept", fit * each);
    if (left === 0) break;
    // the piece under way when the connection breaks is thrown away
    const rest = hold - fit * each;
    sent += Math.min(size, Math.max(0, rest - OVERHEAD_S) * MB_PER_S); requests++;
    add("lost", rest);
    breaks++;
    add("offline", OFFLINE_S);
  }
  return { net, size, done: left === 0, seconds: round(t), sentMb: Math.round(sent), keptMb: FILE_MB - left * size, breaks, requests, spans };
}

export type Prediction = "once" | "twice" | "never";
export interface State { net: NetId; runs: Run[]; prediction: Prediction | null; revealed: boolean }
export type Action =
  | { type: "net"; net: NetId }
  | { type: "run"; size: Size }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({ net: "train", runs: [], prediction: null, revealed: false });

/** The runs of the network on screen, largest piece first. */
export const shown = (s: State) => s.runs.filter((r) => r.net === s.net).sort((a, b) => b.size - a.size);
export const best = (runs: Run[]) => runs.filter((r) => r.done).sort((a, b) => a.seconds - b.seconds)[0];

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "net": return { ...s, net: a.net };
    case "run": {
      if (s.runs.some((r) => r.net === s.net && r.size === a.size)) return s;
      return { ...s, runs: [...s.runs, upload(s.net, a.size)], revealed: s.revealed || (s.net === "train" && a.size === 600) };
    }
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
