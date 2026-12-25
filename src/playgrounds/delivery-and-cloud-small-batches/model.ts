// Release size: the same quarter of work, shipped in small or large releases.
//
// After this, the reader can answer: after an outage, should we release less often? (No. The same
// faults arrive either way. A larger release is more likely to contain one, the guilty change has
// more places to hide, and the good changes around it are held back too.)
//
// Simplified: 12 weeks, faults are spread evenly over the changes, every bad release is noticed and
// rolled back at once, and one try of a suspect takes 30 minutes. A search halves the suspects.
// Pure state + step, tested in tests/delivery-and-cloud-small-batches.test.ts.

export const WEEKS = 12;
export const TRY_MINUTES = 30;
export const SIZES = [1, 5, 10, 20, 40] as const;
export const RATES = [5, 10, 20, 40] as const; // changes a week
export const FAULTS = [2, 5, 10] as const; // percent of changes
export const HANDS = { manual: 4, auto: 0.25 } as const; // hours of work for one release
export type Mode = keyof typeof HANDS;

export interface Release { size: number; bad: number }
export interface Run {
  size: number; mode: Mode; perWeek: number; fault: number;
  releases: Release[];
  badReleases: number; badChanges: number;
  /** hours spent looking for the guilty changes */ searchHours: number;
  /** good changes taken back together with a guilty one */ heldBack: number;
  /** hours spent on the act of releasing */ releaseHours: number;
  /** average days a finished change waits for its release to fill */ waitDays: number;
}
export interface Hunt { n: number; guilty: number; cleared: number[]; minutes: number; found: boolean }
export interface State {
  perWeek: number; fault: number; size: number; mode: Mode;
  runs: Run[]; hunt: Hunt | null; hunts: number;
}
export type Action =
  | { type: "set"; key: "perWeek" | "fault" | "size"; value: number }
  | { type: "mode"; value: Mode }
  | { type: "run" }
  | { type: "hunt" }
  | { type: "try"; index: number }
  | { type: "half" }
  | { type: "reset" };

/** The chance that a release of n changes contains at least one fault. */
export const chanceBad = (n: number, faultPercent: number) => 1 - (1 - faultPercent / 100) ** n;

export function quarter(s: Pick<State, "perWeek" | "fault" | "size" | "mode">): Run {
  const total = s.perWeek * WEEKS, every = Math.round(100 / s.fault);
  const isBad = (i: number) => i % every === Math.floor(every / 2);
  const releases: Release[] = [];
  for (let i = 0; i < total; i += s.size) {
    const size = Math.min(s.size, total - i);
    releases.push({ size, bad: Array.from({ length: size }, (_, k) => isBad(i + k)).filter(Boolean).length });
  }
  const bad = releases.filter((r) => r.bad > 0);
  return {
    size: s.size, mode: s.mode, perWeek: s.perWeek, fault: s.fault, releases,
    badReleases: bad.length,
    badChanges: bad.reduce((a, r) => a + r.bad, 0),
    searchHours: bad.reduce((a, r) => a + r.bad * Math.ceil(Math.log2(r.size)) * TRY_MINUTES, 0) / 60,
    heldBack: bad.reduce((a, r) => a + r.size - r.bad, 0),
    releaseHours: releases.length * HANDS[s.mode],
    waitDays: ((s.size - 1) / 2 / s.perWeek) * 7,
  };
}

export const init = (): State => ({ perWeek: 10, fault: 5, size: 10, mode: "auto", runs: [], hunt: null, hunts: 0 });
export const suspects = (h: Hunt) => Array.from({ length: h.n }, (_, i) => i).filter((i) => !h.cleared.includes(i));

/** Clears suspects after one try. The last one left is the guilty one. */
function clear(h: Hunt, gone: number[]): Hunt {
  const next = { ...h, cleared: [...h.cleared, ...gone], minutes: h.minutes + TRY_MINUTES };
  return { ...next, found: suspects(next).length === 1 };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "set": return { ...s, [a.key]: a.value, hunt: a.key === "size" ? null : s.hunt, runs: a.key === "size" ? s.runs : [] };
    case "mode": return { ...s, mode: a.value, runs: [] };
    case "run": return { ...s, runs: [...s.runs.filter((r) => r.size !== s.size), quarter(s)].sort((x, y) => x.size - y.size) };
    case "hunt": {
      const guilty = (s.hunts * 7 + 6) % s.size;
      return { ...s, hunts: s.hunts + 1, hunt: { n: s.size, guilty, cleared: [], minutes: 0, found: s.size === 1 } };
    }
    case "try": {
      const h = s.hunt;
      if (!h || h.found || h.cleared.includes(a.index)) return s;
      if (a.index === h.guilty) return { ...s, hunt: { ...h, minutes: h.minutes + TRY_MINUTES, found: true } };
      return { ...s, hunt: clear(h, [a.index]) };
    }
    case "half": {
      const h = s.hunt;
      if (!h || h.found) return s;
      const left = suspects(h), first = left.slice(0, Math.ceil(left.length / 2));
      return { ...s, hunt: clear(h, first.includes(h.guilty) ? left.filter((i) => !first.includes(i)) : first) };
    }
  }
}
