// A server imports a batch of six files. The reader picks where the files are closed, which
// goroutine runs the batch and where recover sits, breaks a file, and steps through the run.
//
// Purpose. After this, the reader can answer: "When does this deferred call run, and which panics can
// this recover stop?" A deferred call belongs to one function call on one goroutine. It runs when
// that call ends, last first. A recover reaches the panics of that call and what it called, and
// nothing in another goroutine.
//
// The order of events is that of a real program with these variants (go1.25.1, see the tests).
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Run = "handler" | "goroutine";
export type Close = "loop" | "own";
export type Rec = "none" | "Import" | "importAll" | "importOne";
export type Report = "arg" | "closure";
export interface Setup { run: Run; close: Close; rec: Rec; report: Report; bad: number }

export const FILES = 6;
/** Files the process may have open at once. Kept small so the reader can reach it. */
export const LIMIT = 4;
/** Other requests the server is working on. */
export const OTHERS = 40;

export type Guess = "file" | "batch" | "server";
export const ANSWER: Guess = "server";

export type Kind = "accept" | "open" | "parse" | "error" | "panic" | "close" | "report" | "recovered" | "caught" | "dead";
export type FileState = "waiting" | "imported" | "lost";
export interface Frame { fn: string; deferred: string[] }
export interface Ev {
  kind: Kind;
  /** The same short code the Go program prints, such as "open 1". */
  code: string;
  text: string;
  /** Functions still running on the batch's goroutine, outermost first, with their pending deferred calls. */
  frames: Frame[];
  open: number;
  files: FileState[];
}

type Deferred = { kind: "close"; n: number } | { kind: "report"; n: number | null } | { kind: "recover" };
const label = (d: Deferred) => (d.kind === "close" ? `close ${d.n}` : d.kind === "recover" ? "recover" : d.n === null ? "report(done)" : `report(${d.n})`);

export function trace(c: Setup, limit = LIMIT): Ev[] {
  const out: Ev[] = [];
  const stack: { fn: string; deferred: Deferred[] }[] = [];
  const files: FileState[] = Array(FILES).fill("waiting");
  let open = 0, done = 0, panicking = false;
  const ev = (kind: Kind, code: string, text: string) => {
    out.push({ kind, code, text, open, files: [...files], frames: stack.map((f) => ({ fn: f.fn, deferred: f.deferred.map(label) })) });
  };
  const top = () => stack[stack.length - 1];
  const enter = (fn: Exclude<Rec, "none">) => { stack.push({ fn, deferred: [] }); };
  const guard = (fn: Rec) => { if (c.rec === fn) top().deferred.push({ kind: "recover" }); };

  /** The top function ends, by returning or by a panic: run its deferred calls, last first. */
  const leave = () => {
    const f = top();
    while (f.deferred.length) {
      const d = f.deferred.pop()!;
      if (d.kind === "close") { open--; ev("close", `close ${d.n}`, `${f.fn} is ending. Its last deferred call runs: file ${d.n} is closed.`); }
      else if (d.kind === "report") {
        const n = d.n ?? done;
        ev("report", `report ${n}`, d.n === null || n === done
          ? `The deferred report runs and logs "imported ${n} files".`
          : `The deferred report logs "imported ${n} files", although ${done} were imported. Its argument was read when defer ran.`);
      } else if (panicking) { panicking = false; ev("recovered", `recovered ${f.fn}`, `recover runs in ${f.fn}'s deferred call and stops the panic. ${f.fn} returns to its caller as if nothing happened.`); }
    }
    stack.pop();
  };
  const tryOpen = (n: number) => {
    if (open >= limit) return false;
    open++;
    top().deferred.push({ kind: "close", n });
    ev("open", `open ${n}`, `File ${n} is open, and its close is deferred until ${top().fn} ends. Open files: ${open}.`);
    return true;
  };
  const parse = (n: number) => {
    if (n === c.bad) { panicking = true; files[n - 1] = "lost"; ev("panic", `panic ${n}`, `The parser panics on file ${n}. ${top().fn} ends here, and its deferred calls run.`); return; }
    files[n - 1] = "imported";
    ev("parse", `parse ${n}`, `File ${n} is imported.`);
  };
  const failed = (n: number, why: string) => { files[n - 1] = "lost"; ev("error", `error ${n}`, why); };

  if (c.run === "goroutine") {
    ev("accept", "accept", `Import starts the goroutine, answers 202 and returns.${c.rec === "Import" ? " Its deferred recover has run now, and there was nothing to recover." : ""}`);
  } else { enter("Import"); guard("Import"); }
  enter("importAll");
  top().deferred.push({ kind: "report", n: c.report === "arg" ? 0 : null });
  guard("importAll");
  for (let n = 1; n <= FILES && !panicking; n++) {
    const full = `Opening file ${n} fails: too many open files. The ${limit} files before it are still open.`;
    if (c.close === "loop") {
      if (!tryOpen(n)) { failed(n, full); continue; }
      parse(n);
      if (!panicking) done++;
    } else {
      enter("importOne"); guard("importOne");
      const ok = tryOpen(n);
      if (ok) parse(n);
      const hit = panicking;
      leave();
      if (!ok) failed(n, full);
      else if (hit && !panicking) failed(n, `importOne returned an error for file ${n}. importAll logs it and goes on with the next file.`);
      else if (!hit) done++;
    }
  }
  leave();
  if (c.run === "handler") leave();
  if (panicking && c.run === "handler") ev("caught", "server caught", "The panic reached the top of the request's goroutine. net/http recovers there, logs it and closes this connection.");
  if (panicking && c.run === "goroutine") ev("dead", "dead", `Nothing recovered in this goroutine. The whole process stops with exit status 2, and ${OTHERS} other requests go with it.`);
  return out;
}

export interface Result { imported: number; peak: number; dead: boolean; cut: number }
export function result(c: Setup): Result {
  const t = trace(c), dead = t.some((e) => e.kind === "dead");
  return { imported: t[t.length - 1].files.filter((f) => f === "imported").length, peak: Math.max(...t.map((e) => e.open)), dead, cut: dead ? OTHERS : 0 };
}
/** Only the broken file is lost and the server goes on. */
export const solved = (c: Setup) => { const r = result(c); return c.bad > 0 && c.run === "goroutine" && !r.dead && r.imported === FILES - 1; };

export interface CodeLine { text: string; at?: Kind[]; fn?: string }
/** The program for this setup. `at` says which events happen on a line, `fn` in which function. */
export function code(c: Setup): CodeLine[] {
  const rec = (fn: Rec): CodeLine[] => (c.rec === fn ? [{ text: fn === "importOne" ? "    defer caught(&err) // recover, then set err" : "    defer caught() // calls recover", at: ["recovered"], fn }] : []);
  const report: CodeLine = { text: c.report === "arg" ? "    defer report(done)" : "    defer func() { report(done) }()", at: ["report"] };
  return [
    { text: "func Import(w, r) {" }, ...rec("Import"),
    c.run === "goroutine" ? { text: "    go importAll(names)", at: ["accept"] } : { text: "    importAll(names)", at: ["caught"] }, { text: "}" },
    { text: "func importAll(names) {", at: ["dead"] }, { text: "    done := 0" }, report, ...rec("importAll"), { text: "    for _, name := range names {" },
    ...(c.close === "loop"
      ? [{ text: "        f, err := open(name) // if err: log, continue", at: ["open", "error"] as Kind[] }, { text: "        defer f.Close()", at: ["close"] as Kind[] }, { text: "        parse(f)", at: ["parse", "panic"] as Kind[] }]
      : [{ text: "        err := importOne(name) // if err: log, continue", at: ["error"] as Kind[] }]),
    { text: "        done++" }, { text: "    }" }, { text: "}" },
    ...(c.close === "own" ? [
      { text: "func importOne(name) (err error) {" }, ...rec("importOne"), { text: "    f, err := open(name) // if err: return err", at: ["open"] as Kind[] },
      { text: "    defer f.Close()", at: ["close"] as Kind[] }, { text: "    return parse(f)", at: ["parse", "panic"] as Kind[] }, { text: "}" },
    ] : []),
  ];
}

export interface State {
  setup: Setup;
  guess: Guess | null;
  /** Events shown so far. 0 = not started. */
  at: number;
  /** Setups that were run to the end, oldest first. */
  runs: Setup[];
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "set"; patch: Partial<Setup> }
  | { type: "next" }
  | { type: "end" }
  | { type: "rewind" }
  | { type: "reset" };

export const key = (c: Setup) => [c.run, c.close, c.rec, c.report, c.bad].join("/");
export const init = (): State => ({ setup: { run: "goroutine", close: "loop", rec: "Import", report: "arg", bad: 3 }, guess: null, at: 0, runs: [] });

export function step(s: State, a: Action): State {
  const total = () => trace(s.setup).length;
  const finish = (at: number): State => ({ ...s, at, runs: at < total() || s.runs.some((r) => key(r) === key(s.setup)) ? s.runs : [...s.runs, s.setup] });
  switch (a.type) {
    case "guess": return s.runs.length ? s : { ...s, guess: a.guess };
    case "set": {
      const setup = { ...s.setup, ...a.patch };
      if (setup.close === "loop" && setup.rec === "importOne") {
        // importOne only exists when each file has its own function. Keep the choice the reader just made.
        if (a.patch.rec) setup.close = "own"; else setup.rec = "importAll";
      }
      return { ...s, setup, at: 0 };
    }
    case "next": return s.at >= total() ? s : finish(s.at + 1);
    case "end": return finish(total());
    case "rewind": return { ...s, at: 0 };
    case "reset": return init();
  }
}
