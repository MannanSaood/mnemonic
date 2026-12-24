// Pull the plug: two transactions, a log, pages in memory and pages on disk.
//
// After this, the reader can answer: how can a database rebuild the right state after a crash at
// any moment, when its data pages reach the disk in any order? (The log describing a change is
// on disk before the page that holds the change. So recovery can redo every change it finds in
// the log, and then undo those of transactions without a commit record.)
//
// This is the general scheme (steal, no-force, as in ARIES), which InnoDB follows closely:
// COMMIT flushes the log and not the pages; a page may be written at any time, even with
// uncommitted changes; before a page is written, the log is flushed up to that page's last change
// (the write-ahead rule); recovery reads the log for winners, repeats every change a page is
// missing, then restores the old values of the losers, newest first.
// PostgreSQL has the same log and redo and no undo pass: rows of an unfinished transaction stay
// in the pages and are ignored. Left out here: checkpoints, torn pages, and logging the undo.
//
// Money: Ana 500, Ben 200, Cara 300, always 1,000 in total.

export type Page = "ana" | "ben" | "cara";
export type Tx = "T1" | "T2";
export type Guess = "disk" | "t1" | "neither";
export const PAGES: Page[] = ["ana", "ben", "cara"];
export const NAME: Record<Page, string> = { ana: "Ana", ben: "Ben", cara: "Cara" };
export const TOTAL = 1000;

export type Rec = { lsn: number; tx: Tx; kind: "change"; page: Page; before: number; after: number } | { lsn: number; tx: Tx; kind: "commit" };
/** T1 pays Ben 100 from Ana. T2 pays Ben 50 from Cara. */
export const SCRIPT: Rec[] = [
  { lsn: 1, tx: "T1", kind: "change", page: "ana", before: 500, after: 400 },
  { lsn: 2, tx: "T2", kind: "change", page: "cara", before: 300, after: 250 },
  { lsn: 3, tx: "T1", kind: "change", page: "ben", before: 200, after: 300 },
  { lsn: 4, tx: "T1", kind: "commit" },
  { lsn: 5, tx: "T2", kind: "change", page: "ben", before: 300, after: 350 },
  { lsn: 6, tx: "T2", kind: "commit" },
];
export const describe = (r: Rec) => (r.kind === "commit" ? `${r.tx} COMMIT` : `${r.tx} ${NAME[r.page]} ${r.before} → ${r.after}`);

export interface Cell { value: number; lsn: number }
export type Cells = Record<Page, Cell>;
const START: Cells = { ana: { value: 500, lsn: 0 }, ben: { value: 200, lsn: 0 }, cara: { value: 300, lsn: 0 } };
export const total = (c: Cells) => PAGES.reduce((n, p) => n + c[p].value, 0);

/** The part of the world a crash can touch. */
export interface Machine { done: number; flushed: number; mem: Cells; disk: Cells }
export const machine = (): Machine => ({ done: 0, flushed: 0, mem: START, disk: START });

export function runNext(m: Machine): Machine {
  const r = SCRIPT[m.done];
  if (!r) return m;
  if (r.kind === "commit") return { ...m, done: m.done + 1, flushed: r.lsn };
  return { ...m, done: m.done + 1, mem: { ...m.mem, [r.page]: { value: r.after, lsn: r.lsn } } };
}
export const isDirty = (m: Machine, p: Page) => m.mem[p].lsn !== m.disk[p].lsn;
/** Write one page to disk. With the rule on, the log goes first. */
export function writePage(m: Machine, p: Page, rule: boolean): Machine {
  return { ...m, flushed: rule ? Math.max(m.flushed, m.mem[p].lsn) : m.flushed, disk: { ...m.disk, [p]: m.mem[p] } };
}

export interface Recovery {
  log: Rec[];
  winners: Tx[];
  losers: Tx[];
  redone: number[];
  undone: number[];
  /** Pages as found, after redo, after undo. */
  found: Cells;
  afterRedo: Cells;
  final: Cells;
  expected: Record<Page, number>;
  right: boolean;
}

/** Only the flushed log and the disk survive. */
export function recover(m: Machine): Recovery {
  const log = SCRIPT.slice(0, m.flushed);
  const winners = log.filter((r) => r.kind === "commit").map((r) => r.tx);
  const losers = [...new Set(log.map((r) => r.tx))].filter((t) => !winners.includes(t));
  const redone: number[] = [], undone: number[] = [];
  const cells: Cells = { ...m.disk };
  for (const r of log) if (r.kind === "change" && cells[r.page].lsn < r.lsn) { cells[r.page] = { value: r.after, lsn: r.lsn }; redone.push(r.lsn); }
  const afterRedo = { ...cells };
  for (const r of [...log].reverse()) if (r.kind === "change" && losers.includes(r.tx)) { cells[r.page] = { value: r.before, lsn: r.lsn }; undone.push(r.lsn); }
  const committed = SCRIPT.slice(0, m.done).filter((r) => r.kind === "commit").map((r) => r.tx);
  const expected = { ana: 500, ben: 200, cara: 300 };
  for (const r of SCRIPT) if (r.kind === "change" && committed.includes(r.tx)) expected[r.page] = r.after;
  return { log, winners, losers, redone, undone, found: m.disk, afterRedo, final: cells, expected, right: PAGES.every((p) => cells[p].value === expected[p]) };
}

export interface Sweep { crashes: number; right: number }
/** Every moment in the script, with every set of dirty pages written at that moment. */
export function sweep(rule: boolean): Sweep {
  let crashes = 0, right = 0;
  let m = machine();
  for (let k = 0; k <= SCRIPT.length; k++) {
    const dirty = PAGES.filter((p) => isDirty(m, p));
    for (let set = 0; set < 1 << dirty.length; set++) {
      let c = m;
      dirty.forEach((p, i) => { if (set & (1 << i)) c = writePage(c, p, rule); });
      crashes++;
      if (recover(c).right) right++;
    }
    m = runNext(m);
  }
  return { crashes, right };
}

export type Phase = "running" | "crashed" | "redo" | "undo";
export interface State {
  m: Machine;
  rule: boolean;
  phase: Phase;
  guess: Guess | null;
  revealed: boolean;
  crashes: number;
  redone: number;
  undone: number;
  /** Crashes that recovery could not put right. */
  broke: number;
  swept: boolean;
}
export const init = (): State => ({ m: machine(), rule: true, phase: "running", guess: null, revealed: false, crashes: 0, redone: 0, undone: 0, broke: 0, swept: false });

/** T1 has committed and is only in the log. T2 has not, and its change to Cara is on disk. */
export function setup(): Machine {
  let m = machine();
  for (let i = 0; i < 4; i++) m = runNext(m);
  return writePage(m, "cara", true);
}

export type Action =
  | { type: "guess"; guess: Guess } | { type: "next" } | { type: "write"; page: Page } | { type: "setup" }
  | { type: "crash" } | { type: "recover" } | { type: "again" } | { type: "rule"; on: boolean } | { type: "sweep" } | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "next": return s.phase === "running" ? { ...s, m: runNext(s.m) } : s;
    case "write": return s.phase === "running" && isDirty(s.m, a.page) ? { ...s, m: writePage(s.m, a.page, s.rule) } : s;
    case "setup": return { ...s, m: setup(), rule: true, phase: "running" };
    case "crash": return s.phase === "running" ? { ...s, phase: "crashed", crashes: s.crashes + 1 } : s;
    case "recover": {
      if (s.phase === "crashed") return { ...s, phase: "redo" };
      if (s.phase !== "redo") return s;
      const r = recover(s.m);
      return {
        ...s, phase: "undo", redone: s.redone + r.redone.length, undone: s.undone + r.undone.length, broke: s.broke + (r.right ? 0 : 1),
        revealed: s.revealed || (r.redone.length > 0 && r.undone.length > 0),
      };
    }
    case "again": return { ...s, m: machine(), phase: "running" };
    case "rule": return { ...s, rule: a.on, m: machine(), phase: "running" };
    case "sweep": return { ...s, swept: true };
    case "reset": return init();
  }
}

/** What each phase of recovery did, in words. */
export function explain(s: State): string {
  if (s.phase === "running") return s.m.done === 0 ? "Nothing has run yet." : `Log records 1 to ${s.m.done} are written. ${s.m.flushed === 0 ? "None" : s.m.flushed === s.m.done ? "All" : `${s.m.flushed}`} of them ${s.m.flushed === 1 ? "is" : "are"} on disk.`;
  const r = recover(s.m);
  if (s.phase === "crashed") return `Memory is gone, and so are ${s.m.done - s.m.flushed} log records that were not on disk. The data file adds up to ${total(r.found)}.`;
  if (s.phase === "redo") return r.redone.length
    ? `Redo: ${r.redone.length} logged ${r.redone.length === 1 ? "change was" : "changes were"} missing from the pages and ${r.redone.length === 1 ? "is" : "are"} there now, committed or not.`
    : "Redo: no page was missing a logged change.";
  const fate = r.losers.length ? `Undo: ${r.losers.join(" and ")} has no commit record, so ${r.undone.length} ${r.undone.length === 1 ? "change was" : "changes were"} taken back.` : "Undo: every transaction in the log has committed, so there is nothing to take back.";
  return `${fate} ${r.right ? "The data is exactly what was committed." : "One change reached the data file without a log record, so nothing could take it back."}`;
}

export function summary(s: State): string | null {
  if (!s.revealed) return null;
  const parts = [`You crashed the database ${s.crashes} ${s.crashes === 1 ? "time" : "times"}. Recovery redid ${s.redone} ${s.redone === 1 ? "change" : "changes"} and undid ${s.undone}.`];
  if (s.broke > 0) parts.push(`${s.broke === 1 ? "Once" : `${s.broke} times`} a page had gone to disk before its log record, and recovery could not put it right.`);
  if (s.swept) { const on = sweep(true), off = sweep(false); parts.push(`Over all ${on.crashes} possible crashes, log first is right ${on.right} times and page first ${off.right} times.`); }
  return parts.join(" ");
}
