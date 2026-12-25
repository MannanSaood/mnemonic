// Purpose: after this, the reader can answer "this request is slow: do I need a faster link, fewer
// round trips, a shorter distance or an emptier queue?"
// Insight: a request's time is distance + size divided by rate + waiting in a queue. A fix shortens
// only its own part, so the largest part decides which fix is worth paying for.
//
// One path with one slowest link. Calls run one after another. Each call costs one round trip, the
// time to put its reply on the link, and the time the bytes already queued there need to leave.
// Requests are tiny, the connections are open, and TCP windows are large enough not to limit
// (flow control and congestion control have their own lessons).

export type Case = "orders" | "backup" | "shared" | "own";
export type Fix = "none" | "rate" | "batch" | "closer" | "queue";
export type Prediction = "ten" | "two" | "hardly";

export interface Path {
  calls: number;
  /** Bytes in each reply. */
  size: number;
  /** Round-trip time of the empty path, in ms. */
  rtt: number;
  /** Mbit/s of the slowest link. */
  rate: number;
  /** Bytes of other traffic already waiting at that link when each reply arrives. */
  queued: number;
}

export interface Parts { distance: number; sending: number; queue: number; total: number }

export const CASES: Record<Exclude<Case, "own">, Path> = {
  orders: { calls: 12, size: 1_000, rtt: 80, rate: 100, queued: 0 },
  backup: { calls: 1, size: 500_000_000, rtt: 80, rate: 100, queued: 0 },
  shared: { calls: 1, size: 1_000, rtt: 20, rate: 100, queued: 2_500_000 },
};
export const FIXES: Exclude<Fix, "none">[] = ["rate", "batch", "closer", "queue"];

export const SIZES = [200, 1_000, 10_000, 100_000, 1_000_000, 10_000_000, 100_000_000, 500_000_000];
export const RATES = [10, 50, 100, 500, 1_000, 10_000];
export const QUEUES = [0, 100_000, 500_000, 1_000_000, 2_500_000, 5_000_000];
export const LIMITS = { calls: [1, 20], rtt: [1, 250] } as const;

/** Milliseconds to put `bytes` on a link of `rate` Mbit/s. */
export const sendMs = (bytes: number, rate: number) => (bytes * 8) / (rate * 1_000);

export function parts(p: Path): Parts {
  const distance = p.calls * p.rtt;
  const sending = p.calls * sendMs(p.size, p.rate);
  const queue = p.calls * sendMs(p.queued, p.rate);
  return { distance, sending, queue, total: distance + sending + queue };
}

export function withFix(p: Path, fix: Fix): Path {
  switch (fix) {
    case "none": return p;
    case "rate": return { ...p, rate: p.rate * 10 };
    case "batch": return { ...p, calls: 1, size: p.size * p.calls };
    case "closer": return { ...p, rtt: p.rtt / 2 };
    case "queue": return { ...p, queued: 0 };
  }
}

/** Milliseconds a fix saves. */
export const saved = (p: Path, fix: Fix) => parts(p).total - parts(withFix(p, fix)).total;
export const largest = (p: Path): "distance" | "sending" | "queue" => {
  const { distance, sending, queue } = parts(p);
  return distance >= sending && distance >= queue ? "distance" : sending >= queue ? "sending" : "queue";
};
export const bestFix = (p: Path) => FIXES.reduce((a, b) => (saved(p, b) > saved(p, a) ? b : a));

/** Bytes that fill the path: rate times round trip. */
export const bdp = (p: Path) => (p.rate * 1_000 * p.rtt) / 8;

export interface State {
  which: Case;
  path: Path;
  fix: Fix;
  /** Fixes the reader has tried on the current path. */
  tried: Fix[];
  prediction: Prediction | null;
  revealed: boolean;
}

export type Action =
  | { type: "case"; which: Exclude<Case, "own"> }
  | { type: "set"; key: keyof Path; value: number }
  | { type: "fix"; fix: Fix }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({ which: "orders", path: CASES.orders, fix: "none", tried: [], prediction: null, revealed: false });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "case":
      return { ...s, which: a.which, path: CASES[a.which], fix: "none", tried: [] };
    case "set":
      return s.path[a.key] === a.value ? s : { ...s, which: "own", path: { ...s.path, [a.key]: a.value }, fix: "none", tried: [] };
    case "fix":
      return {
        ...s, fix: a.fix,
        tried: a.fix === "none" || s.tried.includes(a.fix) ? s.tried : [...s.tried, a.fix],
        revealed: s.revealed || (a.fix === "rate" && s.which === "orders"),
      };
    case "predict":
      return s.revealed ? s : { ...s, prediction: a.value };
    case "reset":
      return init();
  }
}
