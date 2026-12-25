// One planner, two problems: flag rules are translated into maintenance jobs, a job planner picks
// jobs, and the picks are read back as flag settings.
//
// After this, the reader can answer: why does a translation from a known hard problem into mine
// show that mine is hard as well, and what must the translation keep?
//
// A rule holds when at least one of its settings is met. Every setting becomes one job. Two jobs
// clash when they come from the same rule, or when they need the same flag on and off.
// Plain state + a pure step function, so it can be tested without a browser.

export const FLAGS = ["cart", "tax", "pay"] as const;
export const SIZE = 4; // rules
/** A setting in a rule: 1 the flag is on, -1 it is off, 0 the rule does not mention it. */
export type Setting = 1 | -1 | 0;
export type Rules = readonly (readonly Setting[])[];
/** The two kinds of clash that the translation makes. */
export interface Ties { flag: boolean; rule: boolean }
export type Prediction = "nothing" | "rules" | "few";

export const START: Rules = [[1, 1, 1], [-1, -1, 0], [0, 1, -1], [-1, 0, 1]];
export const IMPOSSIBLE: Rules = [[1, 1, 0], [1, -1, 0], [-1, 0, 1], [-1, 0, -1]];

const F = FLAGS.length;
export const ruleOf = (job: number) => Math.floor(job / F);
export const flagOf = (job: number) => job % F;
const setting = (rules: Rules, job: number) => rules[ruleOf(job)][flagOf(job)];
export const jobs = (rules: Rules) => rules.flatMap((r, i) => r.flatMap((v, f) => (v ? [i * F + f] : [])));
export const word = (v: Setting) => (v === 1 ? "on" : v === -1 ? "off" : "–");
export const jobName = (rules: Rules, job: number) => `${FLAGS[flagOf(job)]} ${word(setting(rules, job))}`;

export function clash(rules: Rules, ties: Ties, a: number, b: number): "rule" | "flag" | null {
  if (a === b) return null;
  if (ties.rule && ruleOf(a) === ruleOf(b)) return "rule";
  if (ties.flag && flagOf(a) === flagOf(b) && setting(rules, a) === -setting(rules, b)) return "flag";
  return null;
}

/** The planner: the largest set of jobs without a clash. It knows nothing about flags. */
export function plan(rules: Rules, ties: Ties): number[] {
  let best: number[] = [];
  const search = (left: number[], picked: number[]): void => {
    if (picked.length + left.length <= best.length) return;
    if (!left.length) { best = picked; return; }
    const [job, ...rest] = left;
    search(rest.filter((o) => !clash(rules, ties, job, o)), [...picked, job]);
    search(rest, picked);
  };
  search(jobs(rules), []);
  return best;
}

/** What the picked jobs say about each flag. "both" can only happen when the translation is broken. */
export function readBack(rules: Rules, picks: readonly number[]): ("on" | "off" | "any" | "both")[] {
  return FLAGS.map((_, f) => {
    const seen = new Set(picks.filter((j) => flagOf(j) === f).map((j) => setting(rules, j)));
    return seen.size === 2 ? "both" : seen.has(1) ? "on" : seen.has(-1) ? "off" : "any";
  });
}

/** How many of the 8 ways to set the flags make every rule hold. */
export function waysThatHold(rules: Rules): number {
  let n = 0;
  for (let way = 0; way < 2 ** F; way++) if (rules.every((r) => r.some((v, f) => v !== 0 && ((way >> f) & 1) === (v === 1 ? 1 : 0)))) n++;
  return n;
}
/** The two answers to one question. They must be the same for the translation to prove anything. */
export function answers(rules: Rules, ties: Ties) {
  const most = plan(rules, ties).length, ways = waysThatHold(rules);
  return { most, ways, planner: most >= rules.length, real: ways > 0 };
}

export const RUNS = 1000;
/** Translate 1,000 random rule sets and count the wrong answers. */
export function trial(ties: Ties, seed: number): { wrong: number; seed: number } {
  let wrong = 0;
  const rnd = (n: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
  for (let i = 0; i < RUNS; i++) {
    const rules = Array.from({ length: SIZE }, () => Array.from({ length: F }, () => (rnd(3) - 1) as Setting));
    const a = answers(rules, ties);
    if (a.planner !== a.real) wrong++;
  }
  return { wrong, seed };
}

/** The same translation for n flags and 4n rules of three settings. */
export function scale(n: number) {
  const made = 3 * SIZE * n;
  return { rules: SIZE * n, jobs: made, pairs: (made * (made - 1)) / 2, ways: 2 ** n };
}
export const SCALES = [3, 20, 40, 60] as const;

export interface State {
  rules: Rules;
  ties: Ties;
  picks: number[];
  asked: boolean; // the planner's answer for these rules is on show
  compared: number; // rule sets answered both ways with the full translation
  broken: { wrong: number; of: number } | null; // wrong answers with a part left out
  trial: { wrong: number; ties: Ties } | null;
  flags: number;
  seed: number;
  note: string;
  prediction: Prediction | null;
  revealed: boolean;
}
export const init = (): State => ({
  rules: START, ties: { flag: true, rule: true }, picks: [], asked: false, compared: 0, broken: null, trial: null, flags: 20, seed: 11,
  note: "Pick one job from every rule. A pick rules out the jobs it clashes with.", prediction: null, revealed: false,
});

export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "pick"; job: number }
  | { type: "edit"; rule: number; flag: number } // on, off, not mentioned
  | { type: "ask" } // let the planner do it
  | { type: "load"; which: "start" | "impossible" }
  | { type: "tie"; part: keyof Ties }
  | { type: "random" }
  | { type: "flags"; n: number }
  | { type: "reset" };

const whole = (t: Ties) => t.flag && t.rule;
const next = (v: Setting): Setting => (v === 1 ? -1 : v === -1 ? 0 : 1);

/** Count one answer for the closing sentence. */
function record(s: State): State {
  const a = answers(s.rules, s.ties), wrong = a.planner !== a.real ? 1 : 0;
  return whole(s.ties)
    ? { ...s, asked: true, revealed: true, compared: s.compared + (s.asked ? 0 : 1) }
    : { ...s, asked: true, revealed: true, broken: s.asked ? s.broken : { wrong: (s.broken?.wrong ?? 0) + wrong, of: (s.broken?.of ?? 0) + 1 } };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "pick": {
      if (!jobs(s.rules).includes(a.job)) return s;
      const name = jobName(s.rules, a.job);
      if (s.picks.includes(a.job)) return { ...s, picks: s.picks.filter((j) => j !== a.job), note: `Dropped ${name} of rule ${ruleOf(a.job) + 1}.` };
      const other = s.picks.find((j) => clash(s.rules, s.ties, a.job, j));
      if (other !== undefined) {
        const why = clash(s.rules, s.ties, a.job, other) === "rule" ? `rule ${ruleOf(a.job) + 1} already has a pick` : `rule ${ruleOf(other) + 1} needs ${jobName(s.rules, other)}`;
        return { ...s, note: `${name} clashes: ${why}. Drop that one first.` };
      }
      const picks = [...s.picks, a.job], done = picks.length >= s.rules.length;
      const t = { ...s, picks, note: `Picked ${name} for rule ${ruleOf(a.job) + 1}. ${picks.length} of ${s.rules.length}.` };
      return done ? record(t) : t;
    }
    case "edit": {
      const rules = s.rules.map((r, i) => (i === a.rule ? r.map((v, f) => (f === a.flag ? next(v) : v)) : r));
      return { ...s, rules, picks: [], asked: false, note: `Rule ${a.rule + 1} changed, so its jobs changed too.` };
    }
    case "ask": {
      const picks = plan(s.rules, s.ties);
      return record({ ...s, picks, note: `The planner found ${picks.length} jobs without a clash. More is not possible.` });
    }
    case "load": return { ...s, rules: a.which === "start" ? START : IMPOSSIBLE, picks: [], asked: false, note: a.which === "start" ? "The first rules again." : "New rules. Try to pick a job for each of them." };
    case "tie": {
      const ties = { ...s.ties, [a.part]: !s.ties[a.part] };
      return { ...s, ties, picks: [], asked: false, trial: null, note: whole(ties) ? "The translation is complete again." : `Left out: ${[!ties.flag && "on and off clash", !ties.rule && "one job per rule"].filter(Boolean).join(", ")}. Now ask the planner.` };
    }
    case "random": {
      const { wrong, seed } = trial(s.ties, s.seed);
      const t = { ...s, seed, revealed: true, trial: { wrong, ties: s.ties } };
      return whole(s.ties) ? { ...t, compared: s.compared + RUNS } : { ...t, broken: { wrong: (s.broken?.wrong ?? 0) + wrong, of: (s.broken?.of ?? 0) + RUNS } };
    }
    case "flags": return { ...s, flags: a.n };
    case "reset": return init();
  }
}

export const count = (n: number) => (n < 1e9 ? n.toLocaleString("en-US") : `about ${(n / 10 ** Math.floor(Math.log10(n))).toFixed(1)} × 10^${Math.floor(Math.log10(n))}`);

/** Compare the two answers in one line. */
export function verdict(s: State): string {
  if (!s.asked) return "";
  const { most, ways, planner, real } = answers(s.rules, s.ties);
  const left = `The planner finds ${most} jobs for ${s.rules.length} rules, so it says ${planner ? "yes" : "no"}.`;
  const right = ways ? `${ways} of the 8 ways to set the flags keep every rule` : "None of the 8 ways to set the flags keeps every rule";
  return planner === real ? `${left} ${right}. Same answer.` : `${left} ${right}. The translation is broken.`;
}

/** The closing sentence, from the reader's own runs. */
export function summary(s: State): string {
  if (!s.revealed) return "";
  const parts: string[] = [];
  if (s.compared) parts.push(`You turned ${count(s.compared)} rule ${s.compared === 1 ? "set" : "sets"} into jobs, and the planner's answer was right every time, though it knows nothing about flags.`);
  if (s.broken) parts.push(`With part of the translation left out, ${count(s.broken.wrong)} of ${count(s.broken.of)} answers ${s.broken.of === 1 ? "was" : "were"} wrong.`);
  const z = scale(s.flags);
  parts.push(`For ${s.flags} flags, the translation compares ${count(z.pairs)} pairs of jobs, and there are ${count(z.ways)} ways to set the flags. A planner that is always exact and quick would therefore settle flag rules quickly too. Nobody has found a way to do that, so do not expect to find that planner.`);
  return parts.join(" ");
}
