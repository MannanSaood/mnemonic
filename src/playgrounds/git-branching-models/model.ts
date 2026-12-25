// Purpose: after this, the reader can answer "how long may our branches live, and which stay?"
// Insight: two changes clash only while both are unmerged. Shorter branches mean more merges and
// fewer conflicts.
//
// Simple rules, shown to the reader: each person finishes one piece of work per day. Two pieces that
// are open at the same time clash in 1 of 100 cases. A quarter has 60 working days.
export const DAYS = 60, CLASH = 0.01, LIVES = [1, 2, 5, 10, 20, 30];

export type Layout = "main" | "release" | "five";
export const LAYOUTS: { id: Layout; label: string }[] = [
  { id: "main", label: "main only" },
  { id: "release", label: "main and release branches" },
  { id: "five", label: "develop, main, release, hotfix" },
];
export type Prediction = "double" | "same" | "half";
export interface Run { people: number; life: number; merges: number; conflicts: number; perMerge: number; wait: number }
export interface State { people: number; life: number; old: number; layout: Layout; runs: Run[]; prediction: Prediction | null }
export type Action = { type: "people"; value: number } | { type: "life"; value: number } | { type: "old"; value: number } | { type: "layout"; value: Layout } | { type: "run" } | { type: "predict"; value: Prediction } | { type: "reset" };
export const init = (): State => ({ people: 8, life: 10, old: 0, layout: "main", runs: [], prediction: null });

export function quarter(people: number, life: number): Run {
  const merges = (people * DAYS) / life;
  // my `life` pieces meet the pieces that all others merged while my branch was open
  const perMerge = CLASH * life * (people - 1) * life;
  return { people, life, merges: Math.round(merges), perMerge, conflicts: Math.round(merges * perMerge), wait: life / 2 };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "people": return { ...s, people: a.value };
    case "life": return { ...s, life: a.value };
    case "old": return { ...s, old: a.value };
    case "layout": return { ...s, layout: a.value };
    case "run": return { ...s, runs: [quarter(s.people, s.life), ...s.runs.filter((r) => r.people !== s.people || r.life !== s.life)].slice(0, 4) };
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}
/** What one change goes through until customers have it, and whether old versions can get a fix. */
export function route(layout: Layout, old: number): { steps: string[]; fits: boolean; why: string } {
  if (layout === "main") return { steps: ["branch", "main", "customers"], fits: old === 0, why: old === 0 ? "One merge, and the change can ship. Nothing here is without a job." : "There is no place for a fix to an old version. main has moved on, and it contains new features." };
  if (layout === "release") return { steps: ["branch", "main", ...(old ? [`copied to ${old} release ${old === 1 ? "branch" : "branches"}`] : ["release branch"]), "customers"], fits: old > 0, why: old > 0 ? "Each version that customers run has a branch, and fixes are copied to it from main." : "You have one version. The release branch is a copy of main with a delay." };
  return { steps: ["branch", "develop", "release", "main", "back to develop", "customers"], fits: false, why: old > 0 ? "main holds only the newest release, so old versions need branches of their own on top of these four." : "Three more merges for each release. Until then, finished work waits in develop." };
}
