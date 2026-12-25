// Purpose: after this, the reader can answer "how does traceroute find each router, and does loss at
// a hop in the middle of the report mean that my traffic is lost?"
// Insight: every line of the report measures the answers of one router. Your traffic only needs the
// routers to pass packets on. A fault that matters shows in every line from its hop to the target.
//
// Seven hops with fixed times. Loss is computed, not drawn at random, so the same settings always
// give the same report. The model counts loss on the way there only.

export interface Router { name: string; ms: number }
export const HOPS: Router[] = [
  { name: "our gateway", ms: 1 },
  { name: "provider edge", ms: 4 },
  { name: "provider core", ms: 9 },
  { name: "exchange", ms: 14 },
  { name: "transit", ms: 22 },
  { name: "processor edge", ms: 27 },
  { name: "card processor", ms: 30 },
];
export const TARGET = HOPS.length;

/** What a hop does. The first four concern its own answers, the last two all packets. */
export type Mode = "ok" | "limit" | "silent" | "busy" | "loss" | "queue";
export const MODES: Mode[] = ["ok", "limit", "silent", "busy", "loss", "queue"];
export const MODE_NAME: Record<Mode, string> = {
  ok: "Works normally",
  limit: "Answers 40 % of probes",
  silent: "Never answers",
  busy: "Answers 110 ms late",
  loss: "Link loses 30 %",
  queue: "Link is full, +110 ms",
};
export const LOSS = 0.3, LATE = 110, ANSWERED = 0.4, PROBES = 100;
export const MAX_LOSS = 5, MAX_MS = 100;

export interface Line { hop: number; name: string; loss: number; ms: number | null }
export interface Traffic { loss: number; ms: number }
export type Prediction = "sixty" | "some" | "none";
export interface State {
  modes: Mode[];
  /** Highest TTL sent so far. */
  ttl: number;
  /** The reader has measured all hops. */
  measured: boolean;
  prediction: Prediction | null;
}
export type Action =
  | { type: "probe" }
  | { type: "measure" }
  | { type: "mode"; hop: number; mode: Mode }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({ modes: ["ok", "ok", "limit", "ok", "ok", "ok", "ok"], ttl: 0, measured: false, prediction: null });

/** What happens to any packet that has to get as far as `hop`. */
function reach(modes: Mode[], hop: number): Traffic {
  let through = 1, ms = HOPS[hop - 1].ms;
  for (const m of modes.slice(0, hop)) {
    if (m === "loss") through *= 1 - LOSS;
    if (m === "queue") ms += LATE;
  }
  return { loss: (1 - through) * 100, ms };
}

/** What the checkout traffic meets. It needs no answers from any router. */
export const traffic = (modes: Mode[]): Traffic => reach(modes, TARGET);

/** The report: a probe has to get to the hop, and the hop has to answer it. */
export function report(modes: Mode[]): Line[] {
  return HOPS.map((h, i) => {
    const way = reach(modes, i + 1), m = modes[i];
    const answers = m === "silent" ? 0 : m === "limit" ? ANSWERED : 1;
    return {
      hop: i + 1, name: h.name,
      loss: Math.round(100 - (100 - way.loss) * answers),
      ms: answers === 0 ? null : way.ms + (m === "busy" ? LATE : 0),
    };
  });
}

export const bad = (l: Line) => l.loss > MAX_LOSS || (l.ms !== null && l.ms > MAX_MS);
/** The naive rule: the first bad line. */
export const fromTop = (lines: Line[]): number | null => lines.find(bad)?.hop ?? null;
/** The lesson's rule: walk back from the target while the lines are bad. */
export function fromEnd(lines: Line[]): number | null {
  let start = lines.length;
  while (start > 0 && bad(lines[start - 1])) start--;
  return start === lines.length ? null : lines[start].hop;
}
/** Where packets really suffer first. */
export const truth = (modes: Mode[]): number | null => {
  const i = modes.findIndex((m) => m === "loss" || m === "queue");
  return i < 0 ? null : i + 1;
};

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "probe": return { ...s, ttl: Math.min(TARGET, s.ttl + 1) };
    case "measure": return { ...s, measured: true, ttl: TARGET };
    case "mode":
      if (a.hop < 1 || a.hop > TARGET) return s;
      return { ...s, modes: s.modes.map((m, i) => (i === a.hop - 1 ? a.mode : m)) };
    case "predict": return s.measured ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}
