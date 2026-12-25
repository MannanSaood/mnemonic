// Purpose: after this, the reader can answer "which undo fits this mistake, and what does it cost?"
// Insight: ask which version is wrong and whether others have the commit. The modes of reset are
// one movement, stopped after one, two or three versions.
//
// Each version (files, index, commit) is a set of changes. The commands work on these sets.

export type Mode = "soft" | "mixed" | "hard";
export type Cmd = "restoreStaged" | "restore" | "amend" | "soft" | "mixed" | "hard" | "revert" | "branch";
export interface Repo {
  commits: { id: string; adds: string[]; removes?: string[] }[];
  index: string[]; files: string[];
  /** How many of the commits the server, and so everyone else, already has. */
  pushed: number;
  side: string | null;
}
export interface Accident { id: string; title: string; story: string; target: string | null; start: Repo; right: Cmd; goal: string; why: string }

const base = { id: "A", adds: ["billing"] };
const both = [base, { id: "B", adds: ["mail"] }];
const repo = (commits: Repo["commits"], index: string[], files: string[], pushed: number): Repo => ({ commits, index, files, pushed, side: null });

export const COMMANDS: { cmd: Cmd; text: (target: string | null) => string }[] = [
  { cmd: "restoreStaged", text: (t) => `git restore --staged ${t ?? "."}` },
  { cmd: "restore", text: (t) => `git restore ${t ?? "."}` },
  { cmd: "amend", text: () => "git commit --amend" },
  { cmd: "soft", text: () => "git reset --soft HEAD~1" },
  { cmd: "mixed", text: () => "git reset HEAD~1" },
  { cmd: "hard", text: () => "git reset --hard HEAD~1" },
  { cmd: "revert", text: () => "git revert HEAD" },
  { cmd: "branch", text: () => "git branch fix, then git reset --hard HEAD~1" },
];

export const ACCIDENTS: Accident[] = [
  { id: "staged", title: "Wrong file staged", story: "You ran git add . and your notes went in as well. The notes should stay on your disk and out of the commit.", target: "notes",
    start: repo(both, ["billing", "mail", "fee", "notes"], ["billing", "mail", "fee", "notes"], 2), right: "restoreStaged",
    goal: "notes only in your files, fee still staged", why: "Only the index was wrong, so only the index changes." },
  { id: "rubbish", title: "A bad idea in one file", story: "The edit in cache is rubbish and was never staged. The edit in fee is good.", target: "cache",
    start: repo(both, ["billing", "mail"], ["billing", "mail", "cache", "fee"], 2), right: "restore",
    goal: "cache gone, fee kept", why: "The file was wrong, so the index is copied over that one file." },
  { id: "forgot", title: "A file missing in the commit", story: "You committed fee without its test. Nobody has the commit. The test is staged now.", target: "test",
    start: repo([base, { id: "B", adds: ["fee"] }], ["billing", "fee", "test"], ["billing", "fee", "test"], 1), right: "amend",
    goal: "one commit with fee and test", why: "The last commit is replaced by one that also has the test." },
  { id: "early", title: "Committed too early", story: "The commit holds two topics. Nobody has it. You want both changes back in your files, unstaged, to build two commits.", target: null,
    start: repo([base, { id: "B", adds: ["fee", "report"] }], ["billing", "fee", "report"], ["billing", "fee", "report"], 1), right: "mixed",
    goal: "no commit B, both changes in your files, nothing staged", why: "The branch and the index step back, and your files stay." },
  { id: "pushed", title: "A bad commit, pushed", story: "The new tax code is wrong. It is on main, and three colleagues have pulled it.", target: null,
    start: repo([base, { id: "B", adds: ["tax"] }], ["billing", "tax"], ["billing", "tax"], 2), right: "revert",
    goal: "tax gone for everyone, without a forced push", why: "A new commit does the opposite. The others get it with their next pull." },
  { id: "branch", title: "Right commit, wrong branch", story: "You committed fee on main. It belongs on a branch of its own. Nobody has it yet.", target: null,
    start: repo([base, { id: "B", adds: ["fee"] }], ["billing", "fee"], ["billing", "fee"], 1), right: "branch",
    goal: "main back at A, B kept under the name fix", why: "First a name for the commit, then main can step back." },
  { id: "squash", title: "One more look", story: "You committed fee and want to reword it and add nothing else. Keep it staged, and take the commit back.", target: null,
    start: repo([base, { id: "B", adds: ["fee"] }], ["billing", "fee"], ["billing", "fee"], 1), right: "soft",
    goal: "no commit B, fee still staged", why: "Only the branch steps back. The index still holds the next commit." },
  { id: "trash", title: "An experiment to forget", story: "The commit and the edits after it were an experiment. Nobody has it, and nothing is worth keeping.", target: null,
    start: repo([base, { id: "B", adds: ["idea"] }], ["billing", "idea"], ["billing", "idea", "idea2"], 1), right: "hard",
    goal: "everything as in A", why: "All three versions go back to A. This is the job of hard." },
];

const uniq = (a: string[]) => [...new Set(a)];
export const tree = (r: Repo): string[] => r.commits.reduce<string[]>((t, c) => uniq([...t, ...c.adds]).filter((x) => !c.removes?.includes(x)), []);
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

export function run(r: Repo, cmd: Cmd, target: string | null): Repo {
  const head = tree(r), last = r.commits.at(-1)!;
  const copy = (from: string[], to: string[]) => target ? (from.includes(target) ? uniq([...to, target]) : to.filter((x) => x !== target)) : [...from];
  const back = (mode: Mode): Repo => {
    if (r.commits.length < 2) return r; // HEAD~1 does not exist
    const next = { ...r, commits: r.commits.slice(0, -1) }, t = tree(next);
    return { ...next, index: mode === "soft" ? r.index : t, files: mode === "hard" ? t : r.files };
  };
  switch (cmd) {
    case "restoreStaged": return { ...r, index: copy(head, r.index) };
    case "restore": return { ...r, files: copy(r.index, r.files) };
    case "amend": return { ...r, commits: [...r.commits.slice(0, -1), { id: `${last.id}'`, adds: uniq([...last.adds, ...r.index.filter((x) => !head.includes(x))]) }] };
    case "soft": case "mixed": case "hard": return back(cmd);
    case "branch": return { ...back("hard"), side: last.id };
    case "revert": {
      const commits = [...r.commits, { id: `-${last.id}`, adds: [], removes: last.adds }], gone = (t: string[]) => t.filter((x) => !last.adds.includes(x));
      return { ...r, commits, index: gone(r.index), files: gone(r.files) };
    }
  }
}

export interface Outcome { after: Repo; ok: boolean; lost: string[]; rewrote: boolean; text: string }
export function outcome(a: Accident, cmd: Cmd): Outcome {
  const r = a.start, after = run(r, cmd, a.target), want = run(r, a.right, a.target);
  // text that no commit ever held and that is now nowhere
  const committed = r.commits.flatMap((c) => c.adds);
  const lost = r.files.filter((x) => !committed.includes(x) && !after.files.includes(x) && !after.index.includes(x) && !after.commits.some((c) => c.adds.includes(x)));
  const rewrote = r.pushed > 0 && after.commits.slice(0, r.pushed).map((c) => c.id).join() !== r.commits.slice(0, r.pushed).map((c) => c.id).join();
  const ok = !rewrote && cmd !== "branch" === (a.right !== "branch") && same(after.index, want.index) && same(after.files, want.files) && after.commits.length === want.commits.length && same(tree(after), tree(want));
  const text = ok ? a.why
    : lost.length && a.id !== "trash" ? `${lost.join(" and ")} ${lost.length > 1 ? "are" : "is"} gone from your files, and no commit ever had ${lost.length > 1 ? "them" : "it"}.`
    : rewrote ? "Your copy has changed a commit that others already have. Your next push will be refused, and forcing it would hurt them."
    : same(after.index, r.index) && same(after.files, r.files) && after.commits.length === r.commits.length && cmd !== "amend" ? "Nothing changed. This command copies between two versions that are already equal here."
    : `Not what you wanted yet. The goal was: ${a.goal}.`;
  return { after, ok, lost: ok || a.id === "trash" ? [] : lost, rewrote, text };
}

export type Prediction = "same" | "further" | "random";
export interface State { at: number; tried: Record<string, Cmd[]>; shown: Cmd | null; modes: Mode[]; prediction: Prediction | null }
export type Action = { type: "open"; at: number } | { type: "try"; cmd: Cmd } | { type: "predict"; value: Prediction } | { type: "reset" };
export const init = (): State => ({ at: 0, tried: {}, shown: null, modes: [], prediction: null });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "open": return ACCIDENTS[a.at] ? { ...s, at: a.at, shown: null } : s;
    case "try": {
      const acc = ACCIDENTS[s.at], isMode = (["soft", "mixed", "hard"] as Cmd[]).includes(a.cmd) && acc.start.commits.length > 1;
      return { ...s, shown: a.cmd, tried: { ...s.tried, [acc.id]: [...(s.tried[acc.id] ?? []), a.cmd] }, modes: isMode ? [...new Set([...s.modes, a.cmd as Mode])] : s.modes };
    }
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}
export const revealed = (s: State) => s.modes.length >= 2;
export function score(s: State) {
  const all = ACCIDENTS.map((a) => ({ a, cmds: s.tried[a.id] ?? [] }));
  const solved = all.filter(({ a, cmds }) => cmds.some((c) => outcome(a, c).ok));
  return {
    solved: solved.length, first: all.filter(({ a, cmds }) => cmds.length && outcome(a, cmds[0]).ok).length,
    lost: all.flatMap(({ a, cmds }) => cmds.flatMap((c) => outcome(a, c).lost)).length,
    rewrote: all.some(({ a, cmds }) => cmds.some((c) => outcome(a, c).rewrote)),
  };
}
