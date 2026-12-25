// Purpose: after this, the reader can answer "what may I leave out of a clone, and which command
// will miss it?"
// Insight: contents are heavy and commits are light. Leaving out old contents saves nearly as much
// as cutting the history, and the history stays true.
//
// Rules: a commit with its folder lists takes 1 KB, the text it adds takes 4 KB. A large file does
// not get smaller by packing. All sizes in MB.
export type Kind = "full" | "shallow" | "partial" | "sparse";
export const KINDS: { id: Kind; label: string; command: string }[] = [
  { id: "full", label: "Full", command: "git clone URL" },
  { id: "shallow", label: "Shallow", command: "git clone --depth 1 URL" },
  { id: "partial", label: "Partial", command: "git clone --filter=blob:none URL" },
  { id: "sparse", label: "Partial and sparse", command: "git clone --filter=blob:none --sparse URL" },
];
export type Command = "log" | "blame" | "base" | "old";
export const COMMANDS: { id: Command; label: string }[] = [
  { id: "log", label: "git log FILE" }, { id: "blame", label: "git blame FILE" }, { id: "base", label: "git diff main...HEAD" }, { id: "old", label: "open last year's version, offline" },
];
export interface Repo { commits: number; files: number; big: number; versions: number; share: number }
export type Prediction = "authors" | "newest" | "error";
export interface State { repo: Repo; kind: Kind; ran: Partial<Record<Command, true>>; seen: Kind[]; blamedShallow: boolean; mbit: number; prediction: Prediction | null }
export type Action = { type: "repo"; key: keyof Repo; value: number } | { type: "kind"; value: Kind } | { type: "run"; command: Command } | { type: "mbit"; value: number } | { type: "predict"; value: Prediction } | { type: "reset" };
export const init = (): State => ({ repo: { commits: 50000, files: 200, big: 40, versions: 30, share: 10 }, kind: "full", ran: {}, seen: ["full"], blamedShallow: false, mbit: 50, prediction: null });

export function size(r: Repo, kind: Kind): number {
  const lists = r.commits / 1000, now = r.files + r.big;
  switch (kind) {
    case "full": return lists + r.files + (r.commits * 4) / 1000 + r.big * r.versions;
    case "shallow": return now;
    case "partial": return lists + now;
    // the large file lies in a folder that you do not check out
    case "sparse": return lists + (r.files * r.share) / 100;
  }
}
export interface Answer { state: "ok" | "wrong" | "fails"; text: string }
export function answer(kind: Kind, c: Command): Answer {
  const partial = kind === "partial" || kind === "sparse";
  if (kind === "shallow") return {
    log: { state: "wrong", text: "One commit. It looks as if the file had been created yesterday." },
    blame: { state: "wrong", text: "Every line belongs to the newest commit. There is no warning." },
    base: { state: "fails", text: "fatal: no merge base. The common start is not in this clone." },
    old: { state: "fails", text: "The old version is not here, and there is no network." },
  }[c] as Answer;
  return {
    log: { state: "ok", text: "All commits that touched the file." },
    blame: { state: "ok", text: partial ? "The right commits. The old versions are fetched first, so it takes longer the first time." : "The right commits." },
    base: { state: "ok", text: "The files that your branch changed." },
    old: partial ? { state: "fails", text: "The commit is here, its contents are not. With a connection, Git would fetch them now." } : { state: "ok", text: "Opened. Everything is on your disk." },
  }[c] as Answer;
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "repo": return { ...s, repo: { ...s.repo, [a.key]: a.value } };
    case "kind": return { ...s, kind: a.value, ran: {}, seen: s.seen.includes(a.value) ? s.seen : [...s.seen, a.value] };
    case "run": return { ...s, ran: { ...s.ran, [a.command]: true }, blamedShallow: s.blamedShallow || (s.kind === "shallow" && a.command === "blame") };
    case "mbit": return { ...s, mbit: a.value };
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}
export const seconds = (mb: number, mbit: number) => (mb * 8) / mbit;
