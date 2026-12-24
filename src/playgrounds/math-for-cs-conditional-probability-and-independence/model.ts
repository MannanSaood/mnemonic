// Conditional probability playground: which of these storage nodes is really broken?
//
// After this, the reader can answer: "An accurate probe says this node is broken. How likely is
// it, and does a second probe that agrees make me surer?"
// Core insight: an alarm shrinks the set of nodes you count in. When faults are rare, the shrunk
// set is still mostly healthy nodes. A second alarm shrinks it again only if the second probe
// fails for its own reasons; when both share a cause, the same healthy nodes come back.
//
// Pure and deterministic: exact chances, and counts rounded from them for the grid.

export const NODES = 10_000, DETECT = 0.99;
export const FAULTS = [0.1, 0.01, 0.001, 0.0001] as const;
export const NOISE = [0.001, 0.01, 0.05] as const;

/** Which nodes we count in: all of them, those probe A flagged, those both probes flagged. */
export type SetId = "all" | "one" | "two";
export interface Rates { fault: number; noise: number; shared: number }

/**
 * Chance that both probes wrongly flag a healthy node. A share `shared` of each probe's false
 * alarms comes from a common cause that hits both; the rest strike each probe on its own.
 */
export function bothFalse({ noise, shared }: Pick<Rates, "noise" | "shared">): number {
  const common = noise * shared;
  const own = 1 - (1 - noise) / (1 - common);
  return common + (1 - common) * own * own;
}

/** Shares of the fleet inside a set: really broken, and healthy. */
export function inside(r: Rates, set: SetId): { broken: number; healthy: number } {
  if (set === "all") return { broken: r.fault, healthy: 1 - r.fault };
  if (set === "one") return { broken: r.fault * DETECT, healthy: (1 - r.fault) * r.noise };
  return { broken: r.fault * DETECT ** 2, healthy: (1 - r.fault) * bothFalse(r) };
}
/** P(broken, given that the node is in the set). */
export const trust = (r: Rates, set: SetId) => { const { broken, healthy } = inside(r, set); return broken / (broken + healthy); };
export const counts = (r: Rates, set: SetId) => {
  const s = inside(r, set);
  return { broken: Math.round(s.broken * NODES), healthy: Math.round(s.healthy * NODES) };
};

export const CHALLENGES = [
  { id: "alarm", text: "Narrow the fleet to the nodes probe A flagged." },
  { id: "twin", text: "Ask probe B while it shares 80% of its false alarms with probe A." },
  { id: "own", text: "Get two alarms to mean “really broken” at least 90% of the time." },
  { id: "coin", text: "Find the shared part that turns two alarms into a coin flip (47 to 53%)." },
] as const;

export type Prediction = "99" | "50" | "9";
export interface State extends Rates {
  set: SetId;
  prediction: Prediction | null;
  revealed: boolean;
  done: Record<(typeof CHALLENGES)[number]["id"], boolean>;
}
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "set"; set: SetId }
  | { type: "fault"; value: number }
  | { type: "noise"; value: number }
  | { type: "shared"; value: number }
  | { type: "reset" };

export const init = (): State => ({
  fault: 0.001, noise: 0.01, shared: 0.8, set: "all", prediction: null, revealed: false,
  done: { alarm: false, twin: false, own: false, coin: false },
});

function score(s: State): State {
  const two = s.set === "two", t = trust(s, "two"), rare = s.fault === 0.001 && s.noise === 0.01;
  return {
    ...s,
    revealed: s.revealed || (s.set === "one" && rare),
    done: {
      alarm: s.done.alarm || s.set === "one",
      twin: s.done.twin || (two && s.shared === 0.8),
      own: s.done.own || (two && rare && t >= 0.9),
      coin: s.done.coin || (two && rare && Math.abs(t - 0.5) <= 0.03),
    },
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "set": return score({ ...s, set: a.set });
    case "fault": return score({ ...s, fault: a.value });
    case "noise": return score({ ...s, noise: a.value });
    case "shared": return score({ ...s, shared: Math.max(0, Math.min(1, Math.round(a.value * 100) / 100)) });
    case "reset": return init();
  }
}
