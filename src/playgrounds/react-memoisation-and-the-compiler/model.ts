// Purpose: after this, the reader can answer: "Typing is slow because a big table renders each
// time. What do I try first, and why did my memo not help?"
//
// One insight: memo compares props by identity, so one object created during render defeats it.
// Moving the state away from the table needs no promise about props at all.
//
// The View renders a real table whose rows work for a moment on purpose, and measures each update
// on the reader's own machine. This model says how many rows should render.

export type Fix = "none" | "memo" | "stable" | "move" | "compiled";
export const FIX: Record<Fix, string> = {
  none: "Nothing", memo: "memo only", stable: "memo and stable props", move: "Move the note out", compiled: "What the compiler does",
};
export type Size = 200 | 40;
export interface Setup { fix: Fix; extra: boolean; size: Size }
export type What = "letter" | "sort";

/** How many rows render. extra: a colleague passed one more object that is created in the page. */
export function rowsFor(what: What, { fix, extra, size }: Setup): number {
  if (what === "sort") return size; // the table really has something new to show
  if (fix === "move" || fix === "compiled") return 0;
  return fix === "stable" && !extra ? 0 : size;
}

/** The page as code. The reader sees it change, and the number of added lines is counted from it. */
export function code({ fix, extra }: Setup): string[] {
  const badges = extra ? " badges={{ late: true }}" : "";
  const table = (name: string, options: string) => `<${name} orders={orders} options={${options}}${badges} />`;
  if (fix === "move") return ["function NoteBox() {", "  const [note, setNote] = useState(\"\");", "  return <Note value={note} onChange={setNote} />;", "}", "", "function OrdersPage({ orders }) {", "  return <><NoteBox />", `    ${table("Table", "{ currency: \"EUR\" }")}</>;`, "}"];
  const body = (t: string, before: string[] = []) => ["function OrdersPage({ orders }) {", "  const [note, setNote] = useState(\"\");", ...before, "  return <><Note value={note} onChange={setNote} />", `    ${t}</>;`, "}"];
  if (fix === "none") return body(table("Table", "{ currency: \"EUR\" }"));
  if (fix === "memo") return ["const MemoTable = memo(Table);", ...body(table("MemoTable", "{ currency: \"EUR\" }"))];
  if (fix === "stable") return ["const MemoTable = memo(Table);", "const OPTIONS = { currency: \"EUR\" };", ...body(table("MemoTable", "OPTIONS"))];
  return ["// Written by a tool. You write the version without a fix.", ...body("{table}", ["  const table = useMemo(() =>", `    ${table("Table", "{ currency: \"EUR\" }")},`, "    [orders]);"])];
}
const lines = (s: Setup) => code(s).filter((l) => l !== "").length;
/** Lines that somebody has to write and keep right, compared with the page without a fix. */
export const added = (s: Setup) => (s.fix === "compiled" ? 0 : lines(s) - lines({ ...s, fix: "none" }));

export interface Run { what: What; setup: Setup; rows: number; ms: number }
export type Goal = "useless" | "zero" | "broken" | "needed";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "useless", text: "Add memo and see all rows render anyway." },
  { id: "zero", text: "Type a letter without a single row rendering." },
  { id: "broken", text: "Break a memo that works by adding one prop." },
  { id: "needed", text: "Sort the table with a fix in place, and make that faster too." },
];
export type Predict = "all" | "none" | "half";
export const PREDICT_ANSWER: Predict = "all";

export interface State { setup: Setup; last: Run | null; worst: Run | null; best: Run | null; sorted: Size[]; done: Goal[]; predict: Predict | null }
export type Action =
  | { type: "setup"; value: Partial<Setup> }
  | { type: "ran"; what: What; rows: number; ms: number }
  | { type: "predict"; value: Predict }
  | { type: "reset" };
export const init = (): State => ({ setup: { fix: "none", extra: false, size: 200 }, last: null, worst: null, best: null, sorted: [], done: [], predict: null });
export const revealed = (s: State) => s.done.includes("useless");

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "setup": return { ...s, setup: { ...s.setup, ...a.value }, last: null };
    case "ran": {
      const run: Run = { what: a.what, setup: s.setup, rows: a.rows, ms: a.ms };
      const now: Goal[] = [], { fix, extra } = s.setup;
      const sorted = a.what === "sort" && fix !== "none" ? [...new Set([...s.sorted, s.setup.size])] : s.sorted;
      if (a.what === "letter") {
        if (fix === "memo" && a.rows > 0) now.push("useless");
        if (a.rows === 0) now.push("zero");
        if (fix === "stable" && extra && a.rows > 0) now.push("broken");
      }
      if (sorted.length === 2) now.push("needed");
      const letter = a.what === "letter";
      return {
        ...s, last: run, sorted, done: [...new Set([...s.done, ...now])],
        worst: letter && (!s.worst || a.ms > s.worst.ms) ? run : s.worst,
        best: letter && (!s.best || a.ms < s.best.ms) ? run : s.best,
      };
    }
  }
}
export function verdict(r: Run): string {
  const { fix, extra } = r.setup;
  if (r.what === "sort") return "The table had something new to show, so every row had to render. No kind of remembering changes that. Only fewer rows do.";
  if (fix === "none") return "The note lives in the page. The page rendered, and everything below it did too.";
  if (fix === "memo") return "memo compared the props and found a new options object. It has the same contents and is another object.";
  if (fix === "stable") return extra ? "One more object that is created in the page, and memo is off again. No error, no warning." : "All props were the same as before, so React skipped the table.";
  if (fix === "move") return `The page did not render at all.${extra ? " The extra prop does no harm, because nobody compares anything." : ""}`;
  return "The page rendered and handed React the very same table element. React skips an element that it already knows.";
}
