// Error budgets as a decision tool: plan eight weeks of releases for a payments API and let the
// budget and its policy decide which ones ship.
//
// After this, the reader can answer: "Given an SLO and a policy, how many of my planned releases
// will actually ship, and why does a stricter SLO (or 100%) freeze a service that did not get
// any worse?"
// Core insight: the budget (1 - SLO over the window) is what the team spends on change and on
// bad luck. The policy turns "budget left" into "ship or freeze" without a meeting. A target
// that is too tight leaves no room, so the same service, the same plan and the same incidents
// end up frozen most of the time; a rolling window keeps an incident on the books for 28 days.
//
// Units: "bad minutes", minutes of total outage at steady traffic (a 10-minute outage at 30%
// errors is 3 bad minutes). Day 1 is a Monday. The model is pure and deterministic: all luck
// comes from a seeded generator, drawn per day, so changing the plan or the settings never
// reshuffles the incidents.

export const WINDOW = 28;
export const DAYS = 56;
export const MIN_PER_WINDOW = WINDOW * 24 * 60; // 40,320

/** Background errors every day: about 3 seconds of total outage (0.0035% of requests). */
export const BASE = 0.05;
/** A good release fails a few requests while instances restart. */
export const RELEASE_OK = 0.2;
/** A bad release fails every request until it is detected and rolled back. */
export const BAD_MIN = 5, BAD_MAX = 17;
/** The planned database migration: writes fail for 10 minutes during the switchover. */
export const MIGRATION = 10;
/** Chance of an unplanned incident (a dependency, a zone, a full disk) on any day, and its size. */
export const INCIDENT_P = 0.02;
export const INC_MIN = 4, INC_MAX = 16;

export const SLOS = [99.5, 99.9, 99.95, 99.99, 100] as const;
export type Slo = (typeof SLOS)[number];
export type Win = "rolling" | "calendar";
export type Policy = "zero" | "reserve" | "none";
export const POLICIES: Policy[] = ["zero", "reserve", "none"];
export const POLICY_NAME: Record<Policy, string> = {
  zero: "Freeze at 0% left",
  reserve: "Freeze below 25% left",
  none: "No policy",
};
export const RISKS = [5, 10, 25] as const;
export type Risk = (typeof RISKS)[number];
/** A single event that spends more than this share of the budget needs a postmortem. */
export const POSTMORTEM_SHARE = 0.2;

/** Bad minutes the SLO allows in one 28-day window. */
export function budgetOf(slo: Slo): number {
  return (Math.round((100 - slo) * 1000) / 1000 / 100) * MIN_PER_WINDOW;
}

/* ---------------- luck ---------------- */

/** mulberry32: a small, fast, seeded generator. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Luck {
  /** Incident size in bad minutes per day (0 = no incident); index 1..DAYS. */
  incident: number[];
  /** Per day: the roll a release on that day makes against the bad-deploy risk, and its size. */
  relRoll: number[];
  relSize: number[];
}

const luckCache = new Map<number, Luck>();
export function luckOf(seed: number): Luck {
  const hit = luckCache.get(seed);
  if (hit) return hit;
  const luck = drawLuck(seed);
  luckCache.set(seed, luck);
  return luck;
}

function drawLuck(seed: number): Luck {
  const r = rng(seed * 2654435761);
  const incident = [0], relRoll = [1], relSize = [0];
  for (let d = 1; d <= DAYS; d++) {
    const iu = r(), is = r(), ru = r(), rs = r(); // always four draws a day
    incident.push(iu < INCIDENT_P ? Math.round(INC_MIN + is * (INC_MAX - INC_MIN)) : 0);
    relRoll.push(ru);
    relSize.push(Math.round(BAD_MIN + rs * (BAD_MAX - BAD_MIN)));
  }
  return { incident, relRoll, relSize };
}

/* ---------------- one run ---------------- */

export interface Plan { releases: number[]; migration: number | null }
export interface Settings { slo: Slo; window: Win; policy: Policy; risk: Risk }

export type EvKind = "incident" | "bad" | "migration";
export interface Spend { day: number; kind: EvKind; minutes: number; share: number; postmortem: boolean }

export interface Run {
  budget: number;
  /** Bad minutes on each day (index 1..DAYS). */
  bad: number[];
  /** Share of the budget left at the end of each day, index 0 = before day 1. */
  left: number[];
  /** Days on which feature releases were frozen (whether or not one was planned). */
  frozenDay: boolean[];
  shipped: number[];
  frozen: number[];
  badDeploys: number[];
  spends: Spend[];
  frozenDays: number;
  firstFreeze: number | null;
  /** Lowest budget left, and whether the SLO was missed (budget below zero) on any day. */
  lowest: number;
  missed: boolean;
  /** Days that ended with the budget overspent: the SLO was missed over the window ending that day. */
  daysOut: number;
}

const share = (spent: number, budget: number) => (budget > 0 ? 1 - spent / budget : spent > 0 ? -1 : 1);

export function simulate(plan: Plan, set: Settings, luck: Luck): Run {
  const budget = budgetOf(set.slo);
  const risk = set.risk / 100;
  const rel = new Set(plan.releases);
  const bad = [BASE]; // index 0 stands for the quiet days before the plan starts
  const left: number[] = [];
  const frozenDay = [false];
  const shipped: number[] = [], frozen: number[] = [], badDeploys: number[] = [], spends: Spend[] = [];

  // Bad minutes inside the window that ends on day d, kept as a running sum.
  // Rolling: the last 28 days (days before the plan count as quiet). Calendar: since the block began.
  let inWindow = set.window === "rolling" ? WINDOW * BASE : 0;
  left.push(share(inWindow, budget));

  for (let d = 1; d <= DAYS; d++) {
    // The policy decides in the morning, from the budget left last night.
    const before = set.window === "calendar" && (d === 1 || d === WINDOW + 1) ? share(0, budget) : left[d - 1];
    const freeze = set.policy === "zero" ? before <= 0 : set.policy === "reserve" ? before < 0.25 : false;
    frozenDay.push(freeze);
    let b = BASE;
    const inc = luck.incident[d];
    if (inc > 0) { b += inc; spends.push({ day: d, kind: "incident", minutes: inc, share: 0, postmortem: false }); }
    if (plan.migration === d) { b += MIGRATION; spends.push({ day: d, kind: "migration", minutes: MIGRATION, share: 0, postmortem: false }); }
    if (rel.has(d)) {
      if (freeze) frozen.push(d);
      else {
        shipped.push(d);
        if (luck.relRoll[d] < risk) {
          b += luck.relSize[d];
          badDeploys.push(d);
          spends.push({ day: d, kind: "bad", minutes: luck.relSize[d], share: 0, postmortem: false });
        } else b += RELEASE_OK;
      }
    }
    bad.push(b);
    if (set.window === "rolling") inWindow += b - (d - WINDOW >= 1 ? bad[d - WINDOW] : BASE);
    else inWindow = (d === WINDOW + 1 ? 0 : inWindow) + b;
    left.push(share(inWindow, budget));
  }

  for (const s of spends) {
    s.share = budget > 0 ? s.minutes / budget : Infinity;
    s.postmortem = s.share > POSTMORTEM_SHARE;
  }
  const lowest = Math.min(...left.slice(1));
  const fd = frozenDay.filter(Boolean).length;
  const ff = frozenDay.findIndex(Boolean);
  return {
    budget, bad, left, frozenDay, shipped, frozen, badDeploys, spends,
    frozenDays: fd, firstFreeze: ff > 0 ? ff : null, lowest, missed: lowest < 0,
    daysOut: left.slice(1).filter((v) => v < 0).length,
  };
}

/** The same plan and settings over many seeds: how often the SLO is missed, and what ships. */
export interface Many { runs: number; missed: number; avgShipped: number; avgFrozenDays: number; avgDaysOut: number }
export function simulateMany(plan: Plan, set: Settings, runs = 100): Many {
  let missed = 0, sh = 0, fd = 0, out = 0;
  for (let seed = 1; seed <= runs; seed++) {
    const r = simulate(plan, set, luckOf(seed));
    if (r.missed) missed++;
    sh += r.shipped.length;
    fd += r.frozenDays;
    out += r.daysOut;
  }
  return { runs, missed, avgShipped: sh / runs, avgFrozenDays: fd / runs, avgDaysOut: out / runs };
}

/* ---------------- the reader's state ---------------- */

export type Tool = "release" | "migration";
export type Cadence = "weekly" | "twice" | "weekdays" | "none";
export const CADENCE_NAME: Record<Cadence, string> = {
  weekly: "Weekly", twice: "Tue + Thu", weekdays: "Every weekday", none: "None",
};
/** Day 1 is a Monday: weekday index 0 = Monday. */
export const weekday = (d: number) => (d - 1) % 7;
export function cadence(c: Cadence): number[] {
  const out: number[] = [];
  for (let d = 1; d <= DAYS; d++) {
    const w = weekday(d);
    if (c === "weekly" ? w === 1 : c === "twice" ? w === 1 || w === 3 : c === "weekdays" ? w < 5 : false) out.push(d);
  }
  return out;
}

/** The seed the lesson's guided scenarios are written for. */
export const DEFAULT_SEED = 9;

export interface State extends Settings, Plan {
  tool: Tool;
  seed: number;
  prediction: string | null;
  /** The reader has looked at a target of 99.99% or 100%. */
  triedTight: boolean;
}

export type Action =
  | { type: "slo"; slo: Slo }
  | { type: "window"; window: Win }
  | { type: "policy"; policy: Policy }
  | { type: "risk"; risk: Risk }
  | { type: "tool"; tool: Tool }
  | { type: "day"; day: number }
  | { type: "cadence"; cadence: Cadence }
  | { type: "luck"; seed: number }
  | { type: "predict"; value: string }
  | { type: "reset" };

export function init(): State {
  return {
    slo: 99.9, window: "rolling", policy: "zero", risk: 10,
    releases: cadence("twice"), migration: 10,
    tool: "release", seed: DEFAULT_SEED, prediction: null, triedTight: false,
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.prediction ? s : { ...s, prediction: a.value };
    case "slo": return { ...s, slo: a.slo, triedTight: s.triedTight || a.slo >= 99.99 };
    case "window": return { ...s, window: a.window };
    case "policy": return { ...s, policy: a.policy };
    case "risk": return { ...s, risk: a.risk };
    case "tool": return { ...s, tool: a.tool };
    case "cadence": return { ...s, releases: cadence(a.cadence) };
    case "luck": return { ...s, seed: Math.max(1, Math.floor(a.seed)) };
    case "day": {
      if (a.day < 1 || a.day > DAYS) return s;
      if (s.tool === "migration") return { ...s, migration: s.migration === a.day ? null : a.day };
      const has = s.releases.includes(a.day);
      return { ...s, releases: has ? s.releases.filter((d) => d !== a.day) : [...s.releases, a.day].sort((x, y) => x - y) };
    }
  }
}

/** Run the reader's current state. */
export const runOf = (s: State) => simulate(s, s, luckOf(s.seed));
