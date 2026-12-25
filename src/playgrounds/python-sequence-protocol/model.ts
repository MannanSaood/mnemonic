// Sequence-protocol playground: ten orders in pages of four, and three ways to write __getitem__.
//
// Purpose. After this, the reader can answer: "What does my __getitem__ get, and what does its
// answer cost?"
// The key arrives as it was written: -1 stays -1, a slice is one object. A slice that returns the
// class itself loads nothing. Loops, in and reversed are built from plain integer keys.
//
// Keys, pages, results and error texts were compared with the same three classes in CPython 3.13.
// Plain state + a pure step function, so it can be tested without a browser.

export const COUNT = 10;
export const PAGE = 4;
export const PAGES = Math.ceil(COUNT / PAGE);
export const row = (i: number) => `#${i}`;

export type Version = "naive" | "list" | "view";
export const VERSIONS: Version[] = ["naive", "list", "view"];
export const SOURCE: Record<Version, string[]> = {
  naive: ["def __getitem__(self, i):", "    page, offset = divmod(i, 4)", "    return self.pages.load(page)[offset]"],
  list: [
    "def __getitem__(self, key):",
    "    if isinstance(key, slice):",
    "        wanted = range(*key.indices(len(self)))",
    "        return [self.pages.row(i) for i in wanted]",
    "    if key < 0:",
    "        key += len(self)",
    "    page, offset = divmod(key, 4)",
    "    return self.pages.load(page)[offset]",
  ],
  view: [
    "def __getitem__(self, key):",
    "    rows = self.rows[key]    # rows is a range",
    "    if isinstance(key, slice):",
    "        return Orders(self.pages, rows)",
    "    return self.pages.row(rows)",
  ],
};

export type LineId = "last" | "slice" | "first" | "loop" | "in" | "reversed" | "past";
export const LINES: { id: LineId; code: string }[] = [
  { id: "last", code: "orders[-1]" },
  { id: "slice", code: "orders[1:9]" },
  { id: "first", code: "orders[1:9][0]" },
  { id: "loop", code: "for order in orders: ..." },
  { id: "in", code: "order_5 in orders" },
  { id: "reversed", code: "next(reversed(orders))" },
  { id: "past", code: "orders[10]" },
];
export const codeOf = (id: LineId) => LINES.find((l) => l.id === id)!.code;

export interface Run {
  line: LineId;
  version: Version;
  /** the keys in the order in which __getitem__ got them */
  keys: string[];
  /** pages in the order in which they were loaded */
  pages: number[];
  /** rows that were handed to the caller */
  rows: number[];
  ok: boolean;
  result: string;
}

const upto = (n: number) => Array.from({ length: n }, (_, i) => i);
const pagesOf = (rows: number[]) => [...new Set(rows.map((r) => Math.floor(r / PAGE)))];

export function run(line: LineId, version: Version): Run {
  const done = (keys: string[], rows: number[], result: string, pages = pagesOf(rows)): Run => ({ line, version, keys, pages, rows, ok: true, result });
  const fail = (keys: string[], result: string, pages: number[] = []): Run => ({ line, version, keys, pages, rows: [], ok: false, result });
  const slice = "slice(1, 9, None)";
  const wanted = upto(8).map((i) => i + 1);
  switch (line) {
    case "last":
      return version === "naive"
        ? fail(["-1"], "divmod(-1, 4) is (-1, 3). The class asks for page -1, and the database refuses a negative offset.")
        : done(["-1"], [9], `Order ${row(9)}, the last one.`);
    case "slice":
    case "first":
      if (version === "naive") return fail([slice], "TypeError: unsupported operand type(s) for divmod(): 'slice' and 'int'");
      if (version === "list") return done([slice], wanted, line === "slice" ? "A list with 8 orders, all of them loaded." : `Order ${row(1)}, taken from a list of 8 loaded orders.`);
      return line === "slice"
        ? done([slice], [], "An Orders object for rows 1 to 8. Nothing is loaded yet.")
        : done([slice, "0"], [1], `Order ${row(1)}. The second key went to the smaller Orders object.`);
    case "loop":
      // the call with 10 ends the loop. Page 2 is in memory by then, and its list has two rows.
      return done(upto(COUNT + 1).map(String), upto(COUNT), "All 10 orders. The key 10 raised IndexError, and that ended the loop.");
    case "in":
      return done(upto(6).map(String), upto(6), `True. Order ${row(5)} matched, and the search stopped.`);
    case "reversed":
      return done([String(COUNT - 1)], [9], `Order ${row(9)}. reversed() took the length and began one below it.`);
    case "past":
      return version === "view"
        ? fail(["10"], "IndexError: range object index out of range")
        : fail(["10"], "IndexError: list index out of range. The last page had to be loaded to find out.", [2]);
  }
}

export type Guess = "minus" | "nine" | "slice";
export interface State {
  version: Version;
  line: LineId;
  guess: Guess | null;
  revealed: boolean;
  /** the run on screen, for the chosen line and version */
  last: Run | null;
  /** every combination that was run once */
  runs: Run[];
}
export type Action =
  | { type: "version"; version: Version }
  | { type: "line"; line: LineId }
  | { type: "run" }
  | { type: "guess"; guess: Guess }
  | { type: "reset" };

export const init = (): State => ({ version: "naive", line: "last", guess: null, revealed: false, last: null, runs: [] });

export function step(st: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "guess": return st.guess || st.revealed ? st : { ...st, guess: a.guess };
    case "version": return { ...st, version: a.version, last: null };
    case "line": return { ...st, line: a.line, last: null };
    case "run": {
      const last = run(st.line, st.version);
      const known = st.runs.some((r) => r.line === last.line && r.version === last.version);
      return { ...st, last, runs: known ? st.runs : [...st.runs, last], revealed: st.revealed || st.line === "last" };
    }
  }
}

const find = (st: State, line: LineId, version: Version) => st.runs.find((r) => r.line === line && r.version === version);

export interface Challenge { id: string; text: string; met: (st: State) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: "free", text: "Find a line that works in the class as written, though it uses no index of yours.", met: (st) => st.runs.some((r) => r.version === "naive" && r.ok) },
  { id: "both", text: "Make orders[-1] return the last order.", met: (st) => st.runs.some((r) => r.line === "last" && r.ok) },
  { id: "one", text: "Read orders[1:9][0] with one page loaded.", met: (st) => st.runs.some((r) => r.line === "first" && r.pages.length === 1) },
];

/** The summary needs the same slice in both versions that can answer it. */
export function compare(st: State): { list: number; view: number; keys: number } | null {
  const list = find(st, "first", "list"), view = find(st, "first", "view");
  return list && view ? { list: list.pages.length, view: view.pages.length, keys: st.runs.reduce((n, r) => n + r.keys.length, 0) } : null;
}
