// Data-flow playground: a payment flow with a retry loop, and a checker that never runs it.
//
// Purpose. After this, the reader can answer: "Why does the checker go round more than once, and
// what does it do where two paths meet?" The loop brings a fact back to a block that was already
// worked out. Where paths meet, "is it checked on every way in?" keeps what all agree on, and
// "can the card number be in here?" gathers what any of them brings.
//
// The reader works out one block at a time from the blocks before it. The flow can also be run
// for real, along every path up to a length, and that is what the checker's answer is held against.

export type Question = "checked" | "card";
export type Merge = "all" | "any";
export type Fix = "recheck" | "mask";
export interface Block { name: string; code: string[]; next: number[]; makes: Question[]; breaks: Question[] }

export function flow(fixes: Record<Fix, boolean>): Block[] {
  return [
    { name: "new order", code: ["amount = total", "check(amount)", "note = \"\""], next: [1], makes: ["checked"], breaks: ["card"] },
    { name: "charge", code: ["charge(amount)"], next: [2, 4], makes: [], breaks: [] },
    { name: "declined", code: [fixes.mask ? "note = last 4 digits" : "note = card number"], next: [3, 4], makes: fixes.mask ? [] : ["card"], breaks: fixes.mask ? ["card"] : [] },
    { name: "retry", code: ["amount = amount + fee", ...(fixes.recheck ? ["check(amount)"] : [])], next: [1], makes: fixes.recheck ? ["checked"] : [], breaks: fixes.recheck ? [] : ["checked"] },
    { name: "finish", code: ["log(note)"], next: [], makes: [], breaks: [] },
  ];
}
/** The block each question is about, and the merge that answers it safely. */
export const ASK: Record<Question, { at: number; right: Merge }> = { checked: { at: 1, right: "all" }, card: { at: 4, right: "any" } };

const after = (b: Block, q: Question, before: boolean) => b.makes.includes(q) ? true : b.breaks.includes(q) ? false : before;
export const into = (blocks: Block[], i: number) => blocks.flatMap((b, j) => b.next.includes(i) ? [j] : []);

/** What holds before block i, worked out from the blocks before it. Null when none is known yet. */
export function before(blocks: Block[], known: (boolean | null)[], i: number, q: Question, merge: Merge): boolean | null {
  if (i === 0) return false; // the flow starts here with nothing
  const ways = into(blocks, i).filter((j) => known[j] !== null).map((j) => after(blocks[j], q, known[j]!));
  if (!ways.length) return null;
  return merge === "all" ? ways.every(Boolean) : ways.some(Boolean);
}

/** Really follows the arrows. Returns the shortest run on which the thing we fear happens. */
export function badRun(blocks: Block[], q: Question): number[] | null {
  let runs: { path: number[]; fact: boolean }[] = [{ path: [0], fact: false }];
  for (let length = 0; length < 10; length++) {
    for (const r of runs) if (r.path.at(-1) === ASK[q].at && r.fact === (q === "card")) return r.path;
    runs = runs.flatMap((r) => { const b = blocks[r.path.at(-1)!]; return b.next.map((n) => ({ path: [...r.path, n], fact: after(b, q, r.fact) })); });
  }
  return null;
}

/* ---------------- playground state ---------------- */
export type Goal = "early" | "settled" | "merge" | "fix";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "early", text: "Ask after one pass, and see the run it missed" },
  { id: "settled", text: "Repeat until nothing changes, then ask again" },
  { id: "merge", text: "Answer the card question with each merge" },
  { id: "fix", text: "Repair the flow, so that both answers are safe" },
];
export interface Answer { q: Question; merge: Merge; says: "safe" | "warn"; settled: boolean; bad: number[] | null; visits: number }
export interface State {
  q: Question; merge: Merge; fixes: Record<Fix, boolean>;
  known: (boolean | null)[]; visits: number; passes: number;
  last: { i: number; was: boolean | null; now: boolean | null } | null;
  answer: Answer | null; answers: Answer[]; goals: Record<Goal, boolean>;
}
export type Action =
  | { type: "visit"; i: number } | { type: "pass" } | { type: "settle" } | { type: "ask" }
  | { type: "question"; q: Question } | { type: "merge"; merge: Merge } | { type: "fix"; fix: Fix } | { type: "reset" };

const fresh = { known: [null, null, null, null, null] as (boolean | null)[], visits: 0, passes: 0, last: null, answer: null };
export const init = (): State => ({
  q: "checked", merge: "all", fixes: { recheck: false, mask: false }, ...fresh, answers: [],
  goals: { early: false, settled: false, merge: false, fix: false },
});

/** True when working out any block again would change nothing. */
export const settled = (s: State) => {
  const blocks = flow(s.fixes);
  return s.known.every((k, i) => k !== null && k === before(blocks, s.known, i, s.q, s.merge));
};

function visit(s: State, i: number): State {
  const now = before(flow(s.fixes), s.known, i, s.q, s.merge);
  if (now === null) return { ...s, last: { i, was: null, now: null } };
  return { ...s, known: s.known.map((k, j) => j === i ? now : k), visits: s.visits + 1, last: { i, was: s.known[i], now }, answer: null };
}
const pass = (s: State): State => ({ ...s.known.reduce((t: State, _, i) => visit(t, i), s), passes: s.passes + 1, last: null });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "visit": return visit(s, a.i);
    case "pass": return pass(s);
    case "settle": {
      let t = s;
      for (let changed = true; changed;) { const was = t.known; t = pass(t); changed = t.known.some((k, i) => k !== was[i]); }
      return t;
    }
    case "ask": {
      const fact = s.known[ASK[s.q].at];
      if (fact === null) return s;
      const says = fact === (s.q === "checked") ? "safe" as const : "warn" as const;
      const answer: Answer = { q: s.q, merge: s.merge, says, settled: settled(s), bad: badRun(flow(s.fixes), s.q), visits: s.visits };
      const answers = [...s.answers, answer], goals = { ...s.goals }, plain = !s.fixes.recheck && !s.fixes.mask;
      if (!answer.settled && says === "safe" && answer.bad) goals.early = true;
      if (s.q === "checked" && s.merge === "all" && answer.settled && says === "warn") goals.settled = true;
      if (plain && answer.settled && s.q === "card" && (["all", "any"] as const).every((m) => answers.some((x) => x.q === "card" && x.settled && x.merge === m))) goals.merge = true;
      if (s.fixes.recheck && s.fixes.mask && (["checked", "card"] as const).every((q) => answers.some((x) => x.q === q && x.settled && x.merge === ASK[q].right && x.says === "safe" && !x.bad))) goals.fix = true;
      return { ...s, answer, answers, goals };
    }
    case "question": return { ...s, ...fresh, q: a.q };
    case "merge": return { ...s, ...fresh, merge: a.merge };
    case "fix": return { ...s, ...fresh, fixes: { ...s.fixes, [a.fix]: !s.fixes[a.fix] } };
    case "reset": return init();
  }
}
