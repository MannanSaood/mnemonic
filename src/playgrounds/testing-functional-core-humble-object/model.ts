// Purpose. After this, the reader can answer: "If a job reads, decides and acts, which lines do I
// move so that nearly all of it can be tested with plain values, and what else do I gain?"
//
// The model: a nightly job that deletes old database backups. It has nine lines: four that touch
// the outside (clock, storage, alerts) and five rules. The reader moves lines between a core, which
// takes values and returns a plan, and a shell, which does the work.
//
// What is executed: the five rules, thirteen test cases and six bugs are real code. A bug is caught
// only if a test that actually ran gives a different answer. What is declared: a test that needs
// real storage takes 4 seconds, a test in memory takes 1 ms, and the build allows 20 seconds.
//
// How tests follow from the split:
//   - a rule in the shell can only be reached by running the whole job against real storage
//   - a rule in the core is called directly. If the core also holds a line that touches the outside,
//     each of those tests must first set up a stand-in for it
//   - one test with real storage is always needed, to show the parts are connected
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Side = "core" | "shell";
export type Outside = "clock" | "storage" | "alerts";
export type RuleId = "age" | "monthly" | "hold" | "last" | "guard";
export type WorkId = "now" | "list" | "delete" | "alert";
export type LineId = RuleId | WorkId;
export interface Line { id: LineId; code: string; what: string; touches?: Outside }
export const LINES: Line[] = [
  { id: "now", code: "today = clock.now()", what: "reads the clock", touches: "clock" },
  { id: "list", code: "backups = storage.list()", what: "reads storage", touches: "storage" },
  { id: "age", code: "keep if age < 7 days", what: "rule" },
  { id: "monthly", code: "keep if monthly and age <= 365 days", what: "rule" },
  { id: "hold", code: "keep if on legal hold", what: "rule" },
  { id: "last", code: "keep the newest one that restores", what: "rule" },
  { id: "guard", code: "stop if more than half would go", what: "rule" },
  { id: "delete", code: "storage.delete(id)", what: "changes storage", touches: "storage" },
  { id: "alert", code: "alerts.send(report)", what: "sends a message", touches: "alerts" },
];
export const RULES: RuleId[] = ["age", "monthly", "hold", "last", "guard"];
export const WORK: WorkId[] = ["now", "list", "delete", "alert"];
export const isRule = (id: LineId): id is RuleId => (RULES as LineId[]).includes(id);

// ---------------------------------------------------------------- the rules, for real

export interface Backup { id: string; age: number; monthly?: boolean; hold?: boolean; broken?: boolean }
export type BugId = RuleId | "wiring";
export const BUGS: { id: BugId; what: string }[] = [
  { id: "age", what: "A 7-day-old backup is kept a day too long" },
  { id: "monthly", what: "Monthly backups are kept for ever" },
  { id: "hold", what: "A legal hold is ignored after a year" },
  { id: "last", what: "The newest backup is kept even if it does not restore" },
  { id: "guard", what: "The job stops when exactly half would go" },
  { id: "wiring", what: "The job deletes from the wrong bucket" },
];
export interface Plan { remove: string[]; stop: boolean }

/** The core: backups in, plan out. One bug can be switched on. */
export function plan(backups: Backup[], bug: BugId | null = null): Plan {
  const byAge = [...backups].sort((a, b) => a.age - b.age);
  const newest = (bug === "last" ? byAge : byAge.filter((b) => !b.broken))[0];
  const remove = byAge.filter((b) => {
    if (bug === "age" ? b.age <= 7 : b.age < 7) return false;
    if (b.monthly && (bug === "monthly" || b.age <= 365)) return false;
    if (b.hold && !(bug === "hold" && b.age > 365)) return false;
    return b !== newest;
  }).map((b) => b.id);
  const stop = bug === "guard" ? remove.length >= backups.length / 2 : remove.length > backups.length / 2;
  return { remove: stop ? [] : remove, stop };
}

export interface Case { rule: RuleId; name: string; backups: Backup[]; want: Plan }
const young: Backup[] = [{ id: "y1", age: 1 }, { id: "y2", age: 2 }, { id: "y3", age: 3 }];
const c = (rule: RuleId, name: string, backups: Backup[], remove: string[], stop = false): Case => ({ rule, name, backups, want: { remove, stop } });

/** The everyday case of each rule first, then the edges. A team short of time writes them in this order. */
export const CASES: Case[] = [
  c("age", "3 days old: kept", young, []),
  c("monthly", "monthly, 60 days: kept", [...young, { id: "m", age: 60, monthly: true }], []),
  c("hold", "on hold, 40 days: kept", [...young, { id: "h", age: 40, hold: true }], []),
  c("last", "all are old: newest kept", [{ id: "a", age: 40 }, { id: "b", age: 50, hold: true }, { id: "c", age: 60, hold: true }, { id: "d", age: 70 }], ["d"]),
  c("guard", "1 of 4 would go: goes ahead", [...young, { id: "o", age: 30 }], ["o"]),
  c("age", "exactly 7 days: deleted", [...young, { id: "o", age: 7 }], ["o"]),
  c("age", "40 days: deleted", [...young, { id: "o", age: 40 }], ["o"]),
  c("monthly", "monthly, 365 days: kept", [...young, { id: "m", age: 365, monthly: true }], []),
  c("monthly", "monthly, 400 days: deleted", [...young, { id: "m", age: 400, monthly: true }], ["m"]),
  c("hold", "on hold, 400 days: kept", [...young, { id: "h", age: 400, hold: true }], []),
  c("last", "newest is broken: next one kept", [{ id: "a", age: 40, broken: true }, { id: "b", age: 50 }, { id: "c", age: 60, hold: true }, { id: "d", age: 70, hold: true }, { id: "e", age: 80, hold: true }], ["a"]),
  c("guard", "2 of 4 would go: goes ahead", [{ id: "y1", age: 1 }, { id: "y2", age: 2 }, { id: "o", age: 30 }, { id: "p", age: 40 }], ["o", "p"]),
  c("guard", "3 of 4 would go: stops", [{ id: "y1", age: 1 }, { id: "o", age: 30 }, { id: "p", age: 40 }, { id: "q", age: 50 }], [], true),
];

export const passes = (k: Case, bug: BugId | null) => JSON.stringify(plan(k.backups, bug)) === JSON.stringify(k.want);

// ---------------------------------------------------------------- the suite a split allows

export const BUDGET_MS = 20_000;
export const SLOW_MS = 4_000;
export const FAST_MS = 1;

export type Placement = Record<LineId, Side>;
export type How = "plain" | "doubles" | "real" | "none";
export interface Suite {
  /** For each case: how it is tested, or "none" if the build has no time left for it. */
  how: How[];
  /** Tests that use real storage, including the one that shows the parts are connected. */
  real: number;
  fast: number;
  untested: number;
  /** Outside things the core touches, so every core test needs a stand-in for them. */
  doubles: Outside[];
  ms: number;
  caught: BugId[];
  missed: BugId[];
}

export function suite(p: Placement): Suite {
  const doubles = [...new Set(LINES.filter((l) => l.touches && p[l.id] === "core").map((l) => l.touches!))];
  // Thirteen fast tests take 13 ms. The build limit is not that exact, so only slow tests use up slots.
  const slots = Math.floor(BUDGET_MS / SLOW_MS);
  const inCore = CASES.filter((k) => p[k.rule] === "core").length;
  let real = 0;
  const how = CASES.map((k): How => {
    if (p[k.rule] === "core") return doubles.length ? "doubles" : "plain";
    if (real < slots) { real++; return "real"; }
    return "none";
  });
  if (real === 0) real = 1;
  const ran = CASES.filter((_, i) => how[i] !== "none");
  const caught = BUGS.map((b) => b.id).filter((b) => b === "wiring" || ran.some((k) => !passes(k, b)));
  return {
    how, real, fast: inCore, untested: how.filter((h) => h === "none").length, doubles,
    ms: real * SLOW_MS + inCore * FAST_MS, caught, missed: BUGS.map((b) => b.id).filter((b) => !caught.includes(b)),
  };
}

/** Is the whole plan known before the first delete? */
export const planFirst = (p: Placement) =>
  p.delete === "shell" && (["age", "monthly", "hold", "last"] as RuleId[]).every((r) => p[r] === "core");

// ---------------------------------------------------------------- one bad night

export const NIGHT: Backup[] = [1, 2, 3, 4, 5, 6, 30, 60, 90, 120, 150, 180].map((age, i) => ({ id: `b${i + 1}`, age, monthly: age >= 30 && age < 180, hold: age === 180 }));
export const CLOCK_ERROR = 400;
export interface Night { removed: number; total: number; stopped: boolean }

/** The clock is 400 days ahead, so every backup looks old. Runs the job the way the split makes it run. */
export function badNight(p: Placement): Night {
  const seen = NIGHT.map((b) => ({ ...b, age: b.age + CLOCK_ERROR }));
  if (planFirst(p)) {
    const r = plan(seen);
    return { removed: r.remove.length, total: seen.length, stopped: r.stop };
  }
  // Deciding and deleting share one loop: the job counts as it goes and notices halfway through.
  const newest = [...seen].sort((a, b) => a.age - b.age)[0];
  let removed = 0;
  for (const b of seen) {
    if (removed > seen.length / 2) return { removed, total: seen.length, stopped: true };
    if (b.age < 7 || (b.monthly && b.age <= 365) || b.hold || b === newest) continue;
    removed++;
  }
  return { removed, total: seen.length, stopped: false };
}

// ---------------------------------------------------------------- state

export type Predict = "4" | "20" | "56";
export const PREDICT_ANSWER: Predict = "4";
export interface State { place: Placement; moves: number; predict: Predict | null; night: boolean }
export type Action = { type: "move"; line: LineId } | { type: "predict"; value: Predict } | { type: "night" } | { type: "reset" };

export function init(): State {
  return { place: Object.fromEntries(LINES.map((l) => [l.id, "shell"])) as Placement, moves: 0, predict: null, night: false };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "night": return { ...s, night: true };
    case "move": return { ...s, moves: s.moves + 1, place: { ...s.place, [a.line]: s.place[a.line] === "core" ? "shell" : "core" } };
  }
}

export const rulesInCore = (s: State) => RULES.filter((r) => s.place[r] === "core").length;
export const revealed = (s: State) => rulesInCore(s) === RULES.length;

/** What the current split means, in one line. */
export function reading(s: State): string {
  const k = suite(s.place), n = rulesInCore(s);
  if (n === 0 && k.doubles.length === 0) return "Every rule sits between calls to the outside, so every case needs the whole job and real storage. Move a rule into the core.";
  if (n === 0) return `The core only touches ${k.doubles.join(" and ")} and decides nothing. Put that line back and move a rule.`;
  if (s.place.delete === "core") return "The core deletes as well as decides. Its tests must check which calls it made, because there is no plan to compare. Send the delete back to the shell.";
  if (k.doubles.length) return `The core now touches ${k.doubles.join(" and ")}, so each of its ${k.fast} tests starts by setting up a stand-in. Pass the value in from the shell.`;
  if (n < RULES.length) return `${RULES.length - n} rule${n === RULES.length - 1 ? " is" : "s are"} still in the shell. ${k.untested ? `${k.untested} cases do not fit in the build.` : "All cases fit, but some still wait for real storage."}`;
  return "The core takes values and returns a plan. The shell reads, asks and acts, and one test shows it is connected.";
}
