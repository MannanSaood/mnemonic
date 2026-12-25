// Purpose: after this, the reader can answer "what will the next commit contain, and which of the
// three versions did my last command change?"
// Insight: git add copies the content at that moment. A later edit is not in the commit.
//
// One file of four lines, kept three times: working files, index and last commit. Every command
// copies lines between them, and the three diffs compare them two by two.

export type Line = 0 | 1 | 2 | 3;
export const LINES: Line[] = [0, 1, 2, 3];
/** The texts each line can have; index 0 is what the first commit holds. */
export const TEXTS: string[][] = [
  ["retries: 3", "retries: 5", "retries: 4"],
  ["timeout: 5s", "timeout: 8s"],
  ["log: off", "log: tokens   # debugging"],
  ["", "# ask Finance about the limit"],
];
export const DEBUG: Line = 2;
export type Tree = number[];
export type Prediction = "added" | "latest" | "refused";
export interface Entry { cmd: string; touched: ("files" | "index" | "head")[]; text: string }
export interface State {
  files: Tree; index: Tree; head: Tree;
  commits: { lines: Tree; changed: Line[]; all: boolean }[];
  last: Entry | null;
  surprise: { committed: string; edited: string } | null;
  prediction: Prediction | null;
}
export type Action =
  | { type: "edit"; line: Line }
  | { type: "add"; line: Line }
  | { type: "unstage"; line: Line }
  | { type: "restore"; line: Line }
  | { type: "commit"; all: boolean }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

export const init = (): State => ({ files: [0, 0, 0, 0], index: [0, 0, 0, 0], head: [0, 0, 0, 0], commits: [], last: null, surprise: null, prediction: null });

export const changed = (a: Tree, b: Tree): Line[] => LINES.filter((i) => a[i] !== b[i]);
export const diffs = (s: State) => [
  { cmd: "git diff", what: "index → your files", from: s.index, to: s.files },
  { cmd: "git diff --staged", what: "last commit → index", from: s.head, to: s.index },
  { cmd: "git diff HEAD", what: "last commit → your files", from: s.head, to: s.files },
].map((d) => ({ ...d, lines: changed(d.from, d.to).map((i) => ({ minus: TEXTS[i][d.from[i]], plus: TEXTS[i][d.to[i]] })) }));

const put = (t: Tree, i: Line, v: number): Tree => t.map((x, k) => (k === i ? v : x));
const name = (i: Line, v: number) => TEXTS[i][v] || "(no line)";

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "edit": {
      const v = (s.files[a.line] + 1) % TEXTS[a.line].length;
      return { ...s, files: put(s.files, a.line, v), last: { cmd: "edit the file", touched: ["files"], text: `Your file now has "${name(a.line, v)}". Git has not noticed.` } };
    }
    case "add":
      if (s.files[a.line] === s.index[a.line]) return s;
      return { ...s, index: put(s.index, a.line, s.files[a.line]), last: { cmd: "git add -p", touched: ["index"], text: `"${name(a.line, s.files[a.line])}" was copied into the index.` } };
    case "unstage":
      if (s.index[a.line] === s.head[a.line]) return s;
      return { ...s, index: put(s.index, a.line, s.head[a.line]), last: { cmd: "git restore --staged -p", touched: ["index"], text: "The index has the line of the last commit again. Your file was not touched." } };
    case "restore":
      if (s.files[a.line] === s.index[a.line]) return s;
      return { ...s, files: put(s.files, a.line, s.index[a.line]), last: { cmd: "git restore -p", touched: ["files"], text: `Your edit "${name(a.line, s.files[a.line])}" was overwritten from the index. Git has no copy of it.` } };
    case "commit": {
      const index = a.all ? s.files : s.index;
      const lines = changed(s.head, index);
      if (!lines.length) return { ...s, last: { cmd: a.all ? "git commit -a" : "git commit", touched: [], text: a.all ? "Nothing to commit." : "Nothing is staged, so there is nothing to commit." } };
      const later = lines.find((i) => s.files[i] !== index[i]);
      return {
        ...s, index, head: index, commits: [...s.commits, { lines: index, changed: lines, all: a.all }],
        surprise: later !== undefined ? { committed: name(later, index[later]), edited: name(later, s.files[later]) } : s.surprise,
        last: { cmd: a.all ? "git commit -a" : "git commit", touched: a.all ? ["index", "head"] : ["head"], text: `The commit changes ${lines.length} line${lines.length > 1 ? "s" : ""}: ${lines.map((i) => `"${name(i, index[i])}"`).join(", ")}.` },
      };
    }
    case "predict": return { ...s, prediction: a.value };
    case "reset": return init();
  }
}

/** Did a commit so far carry the debug line? And is there one with exactly the two real changes? */
export const leaked = (s: State) => s.commits.some((c) => c.lines[DEBUG] === 1);
export const cleanPick = (s: State) => s.commits.some((c) => c.changed.length === 2 && c.changed[0] === 0 && c.changed[1] === 1 && c.lines[DEBUG] === 0) && s.files[DEBUG] === 1 && s.files[3] === 1;
