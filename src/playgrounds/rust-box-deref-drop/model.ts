// Drop playground: an export writes rows to a file and uploads it. Three values clean up after
// themselves: a lease, a spool directory and a buffered writer in a Box.
//
// Purpose. After this, the reader can answer: "At which line does this value's cleanup run, and
// what goes wrong if that is one line too late?" The writer flushes when it is dropped, so an
// upload that runs before that line sees a file without its last rows, or an empty one.
//
// The buffer follows std's BufWriter: 8 KiB, written out when the next row does not fit. The
// byte counts were compared with a real program (rustc 1.90) for 120 to 1,000 rows of 40 bytes.
//
// Plain state + a pure step function, so it can be tested without a browser.

export const BUFFER = 8192;
export const ROW = 40;
export const PER_FLUSH = Math.floor(BUFFER / ROW);
export const MIN_ROWS = 20;
export const MAX_ROWS = 1000;

export type OutEnd = "scope" | "drop" | "flush";
export type LeaseAt = "first" | "last" | "underscore";
export type Guess = "all" | "none" | "error";
export const ANSWER: Guess = "none";
export type ValueId = "lease" | "dir" | "out";

export interface Config { rows: number; outEnd: OutEnd; lease: LeaseAt; diskFull: boolean }
export interface Line { id: string; text: string; /** a drop the compiler adds, not written in the source */ hidden?: boolean; drops?: ValueId; makes?: ValueId }
export interface Row { line: Line; alive: ValueId[]; note: string; tone: "plain" | "bad" | "good"; skipped: boolean }
export interface Outcome { trace: Row[]; uploaded: number | null; error: string | null; exposed: boolean; order: ValueId[]; swallowed: boolean }
export interface State extends Config {
  guess: Guess | null;
  revealed: boolean;
  outcome: Outcome | null;
  runs: number;
  sent: number;
  lost: number;
  quiet: number;
  done: string[];
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "rows"; rows: number }
  | { type: "outEnd"; outEnd: OutEnd }
  | { type: "lease"; lease: LeaseAt }
  | { type: "disk"; full: boolean }
  | { type: "run" }
  | { type: "reset" };

const LEASE: Line = { id: "lease", text: `let _lease = leases.take("settlement")?;`, makes: "lease" };

/** The source, with the drops the compiler adds shown at the lines where they happen. */
export function lines(c: Config): Line[] {
  const out: Line[] = [];
  if (c.lease === "first") out.push(LEASE);
  if (c.lease === "underscore") {
    out.push({ id: "lease", text: `let _ = leases.take("settlement")?;`, makes: "lease" });
    out.push({ id: "drop-lease", text: "drops the lease", hidden: true, drops: "lease" });
  }
  out.push({ id: "dir", text: `let dir = SpoolDir::create("/spool/settlement")?;`, makes: "dir" });
  if (c.lease === "last") out.push(LEASE);
  out.push({ id: "out", text: "let mut out: Box<dyn RowWriter> = open(&path, format)?;", makes: "out" });
  out.push({ id: "loop", text: "for row in rows { out.write_row(row)?; }" });
  if (c.outEnd === "flush") out.push({ id: "flush", text: "out.flush()?;" });
  if (c.outEnd !== "scope") out.push({ id: "drop-out", text: "drop(out);", drops: "out" });
  out.push({ id: "upload", text: "store.upload(&path)?;" });
  out.push({ id: "end", text: "} // end of the function" });
  const live: ValueId[] = [];
  for (const l of out) {
    if (l.makes) live.push(l.makes);
    if (l.drops) live.splice(live.indexOf(l.drops), 1);
  }
  for (const v of live.reverse()) out.push({ id: `drop-${v}`, text: `drops ${v === "lease" ? "the lease" : v}`, hidden: true, drops: v });
  return out;
}

/** Rows that have left the buffer after n writes. */
export const flushed = (n: number) => (n === 0 ? 0 : Math.floor((n - 1) / PER_FLUSH) * PER_FLUSH);
export const kb = (rows: number) => (rows * ROW).toLocaleString("en-US");

export function run(c: Config): Outcome {
  const trace: Row[] = [];
  const alive: ValueId[] = [];
  const order: ValueId[] = [];
  let onDisk = 0, buffered = 0;
  let uploaded: number | null = null;
  let error: string | null = null;
  let swallowed = false, exposed = false;
  for (const line of lines(c)) {
    let note = "", tone: Row["tone"] = "plain";
    // After an error the function returns early: written lines are skipped, drops still run.
    const early = error !== null && !(line.drops && alive.includes(line.drops));
    if (early) { trace.push({ line, alive: [...alive], note: line.id === "end" ? "The ? returned early. The drops below still run." : "skipped", tone, skipped: line.id !== "end" }); continue; }
    if (line.makes) alive.push(line.makes);
    if (line.id === "loop") {
      const out = c.diskFull ? 0 : flushed(c.rows);
      if (c.diskFull && c.rows > PER_FLUSH) { error = "no space left on device"; note = `Row ${PER_FLUSH + 1} does not fit in the buffer. Writing it out fails, and ? returns the error.`; tone = "bad"; buffered = PER_FLUSH; }
      else { onDisk = out; buffered = c.rows - out; note = `${kb(onDisk)} bytes in the file, ${kb(buffered)} still in the buffer.`; }
    } else if (line.id === "flush") {
      if (c.diskFull) { error = "no space left on device"; note = "The disk is full. You get the error here, before the upload."; tone = "good"; }
      else { onDisk += buffered; buffered = 0; note = `${kb(onDisk)} bytes in the file, 0 in the buffer.`; tone = "good"; }
    } else if (line.id === "upload") {
      uploaded = onDisk;
      note = onDisk === c.rows ? `Uploads ${kb(onDisk)} bytes. Every row is there.` : `Uploads ${kb(onDisk)} bytes. ${buffered > 0 ? `${buffered} rows are still in the buffer.` : `${c.rows} rows were lost.`}`;
      tone = onDisk === c.rows ? "good" : "bad";
    } else if (line.drops) {
      alive.splice(alive.indexOf(line.drops), 1);
      order.push(line.drops);
      if (line.drops === "out") {
        if (c.diskFull && buffered > 0) { swallowed = error === null; note = "Tries to flush, fails, and cannot tell you. drop returns nothing."; tone = swallowed ? "bad" : "plain"; }
        else { note = `${buffered > 0 ? `Flushes ${kb(buffered)} bytes, closes` : "Closes"} the file, frees the Box.${buffered > 0 && uploaded !== null ? " Too late for the upload." : ""}`; if (buffered > 0 && uploaded !== null) tone = "bad"; }
        onDisk += c.diskFull ? 0 : buffered;
        buffered = 0;
      } else if (line.drops === "dir") note = "Deletes the directory and the file in it.";
      else {
        const early2 = c.lease === "underscore" || alive.includes("dir");
        exposed = exposed || early2;
        note = c.lease === "underscore" ? "_ does not keep the value. The lease is given back at once." : early2 ? "Given back while the directory still exists. The next export may start in it, and we delete it." : "The next export may start.";
        if (early2) tone = "bad";
      }
    }
    trace.push({ line, alive: [...alive], note, tone, skipped: false });
  }
  return { trace, uploaded, error, exposed, order, swallowed };
}

export const CHALLENGES = [
  { id: "empty", text: "Upload an empty file and get Ok back." },
  { id: "tail", text: "Upload a file that is missing only its last rows." },
  { id: "all", text: "Get every row to the partner." },
  { id: "race", text: "Give the lease back before the directory is gone." },
  { id: "silent", text: "Lose rows to a full disk without an error, then make the same run report it." },
];

export const init = (): State => ({
  rows: 120, outEnd: "scope", lease: "first", diskFull: false, guess: null, revealed: false,
  outcome: null, runs: 0, sent: 0, lost: 0, quiet: 0, done: [],
});

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "rows": return { ...s, rows: Math.min(MAX_ROWS, Math.max(MIN_ROWS, Math.round(a.rows) || MIN_ROWS)), outcome: null };
    case "outEnd": return { ...s, outEnd: a.outEnd, outcome: null };
    case "lease": return { ...s, lease: a.lease, outcome: null };
    case "disk": return { ...s, diskFull: a.full, outcome: null };
    case "run": {
      const o = run(s);
      const got = o.uploaded ?? 0;
      const quiet = o.error === null && got < s.rows;
      const silent = s.diskFull && quiet;
      const quietBefore = s.done.includes("silent") || s.done.includes("silent-half");
      const won = [
        quiet && got === 0 && "empty",
        quiet && got > 0 && "tail",
        got === s.rows && "all",
        o.exposed && "race",
        silent && "silent-half",
        s.diskFull && o.error !== null && quietBefore && "silent",
      ].filter((x): x is string => !!x);
      return {
        ...s, outcome: o, revealed: s.revealed || (s.outEnd === "scope" && !s.diskFull && s.rows <= PER_FLUSH),
        runs: s.runs + 1, sent: s.sent + got, lost: s.lost + s.rows - got, quiet: s.quiet + (quiet ? 1 : 0),
        done: [...new Set([...s.done, ...won])],
      };
    }
    case "reset": return init();
  }
}
