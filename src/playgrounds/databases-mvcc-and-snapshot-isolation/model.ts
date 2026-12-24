// One usage row, its versions, and a report that was left open.
//
// After this, the reader can answer: why does one forgotten transaction make a busy table grow?
// (Each update leaves an old version behind. Vacuum may remove an old version only if it ended
// before the oldest open snapshot began, so a single old snapshot protects every version replaced
// after it, including the ones no reader can see.)
//
// The rules follow PostgreSQL. An update writes a new version and stamps the old one with the id
// of the replacing transaction. At repeatable read the whole transaction keeps the snapshot of its
// first statement. At read committed each statement takes a new one, and an idle read-only
// transaction holds none. Vacuum removes a version when the id that replaced it is older than the
// oldest snapshot still held. Vacuum frees slots in the file and does not shrink it.
// Simplified: one row, every update commits at once, four versions fit on a page, and pruning
// outside vacuum is left out.

export type Level = "rr" | "rc";
export type Guess = "all" | "four" | "none";
export interface Version { value: number; xmin: number; xmax: number | null }
export interface Report { level: Level; snapshot: number; reads: number[] }
export interface State {
  slots: (Version | null)[];
  nextXid: number;
  level: Level;
  report: Report | null;
  guess: Guess | null;
  revealed: boolean;
  /** The last thing that happened, in words. */
  note: string;
  updates: number;
  /** The most old versions one vacuum had to leave in place. */
  mostKept: number;
  hours: number | null;
}

export const FIRST_VALUE = 100, STEP = 10, PER_PAGE = 4, MAX_SLOTS = 24;

export const init = (): State => ({
  slots: [{ value: FIRST_VALUE, xmin: 100, xmax: null }], nextXid: 101, level: "rr", report: null,
  guess: null, revealed: false, note: "One row, one version. Nothing is open.", updates: 0, mostKept: 0, hours: null,
});

export const current = (s: State) => s.slots.find((v) => v && v.xmax === null)!;
/** The oldest snapshot anyone holds. Versions replaced before it are safe to remove. */
export const horizon = (s: State) => (s.report?.level === "rr" ? s.report.snapshot : s.nextXid);
export const sees = (snapshot: number, v: Version) => v.xmin < snapshot && (v.xmax === null || v.xmax >= snapshot);
export const removable = (s: State, v: Version) => v.xmax !== null && v.xmax < horizon(s);
export const old = (s: State) => s.slots.filter((v): v is Version => v !== null && v.xmax !== null);
export const pages = (s: State) => Math.ceil(s.slots.length / PER_PAGE);

export type Seen = "new" | "report" | "nobody";
export function seenBy(s: State, v: Version): Seen {
  if (v.xmax === null) return "new";
  return s.report?.level === "rr" && sees(s.report.snapshot, v) ? "report" : "nobody";
}
export const reportSees = (s: State) =>
  s.report?.level === "rr" ? s.slots.find((v): v is Version => v !== null && sees(s.report!.snapshot, v))! : current(s);

function update(s: State): State {
  const free = s.slots.indexOf(null);
  if (free < 0 && s.slots.length >= MAX_SLOTS) return { ...s, note: "The file in this model is full. End the report and vacuum, or reset." };
  const xid = s.nextXid, now = current(s);
  const slots = s.slots.map((v) => (v === now ? { ...v, xmax: xid } : v));
  const next: Version = { value: now.value + STEP, xmin: xid, xmax: null };
  if (free >= 0) slots[free] = next; else slots.push(next);
  return { ...s, slots, nextXid: xid + 1, updates: s.updates + 1, note: `Transaction ${xid} wrote a new version with ${next.value}. The old one stays in the table, marked as replaced by ${xid}.` };
}

function vacuum(s: State): State {
  const before = old(s).length;
  const slots = s.slots.map((v) => (v && removable(s, v) ? null : v));
  const kept = slots.filter((v) => v && v.xmax !== null).length;
  const gone = before - kept;
  const note = before === 0 ? "Vacuum found no old versions."
    : kept === 0 ? `Vacuum removed ${gone} old ${gone === 1 ? "version" : "versions"}. The slots are free for later updates, and the file keeps its size.`
    : `Vacuum removed ${gone} and had to leave ${kept}. Each of them was replaced after the report's snapshot was taken.`;
  return { ...s, slots, note, mostKept: Math.max(s.mostKept, kept), revealed: s.revealed || kept >= 2 };
}

/* ---------------- the same thing at production size ---------------- */

export const LIVE = 200_000, ROW_BYTES = 200, PER_SECOND = 500;
/** autovacuum_vacuum_threshold + autovacuum_vacuum_scale_factor * rows, with the defaults. */
export const TRIGGER = 50 + 0.2 * LIVE;
export interface Load { updates: number; peakOld: number; megabytes: number; runs: number; useless: number }

/** Minute by minute: 500 updates a second, and autovacuum looks at the table once a minute. */
export function load(hours: number, held: boolean): Load {
  let dead = 0, peakOld = 0, runs = 0, useless = 0;
  for (let m = 0; m < hours * 60; m++) {
    dead += PER_SECOND * 60;
    peakOld = Math.max(peakOld, dead);
    if (dead > TRIGGER) { runs++; if (held) useless++; else dead = 0; }
  }
  return { updates: hours * 3600 * PER_SECOND, peakOld, megabytes: Math.round(((LIVE + peakOld) * ROW_BYTES) / 1e6), runs, useless };
}
export const size = (mb: number) => (mb >= 1000 ? `${(mb / 1000).toFixed(1)} GB` : `${mb} MB`);

export type Action =
  | { type: "guess"; guess: Guess } | { type: "level"; level: Level } | { type: "open" } | { type: "read" } | { type: "end" }
  | { type: "update"; times: number } | { type: "vacuum" } | { type: "hours"; hours: number } | { type: "reset" };

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.revealed ? s : { ...s, guess: a.guess };
    case "level": return s.report ? s : { ...s, level: a.level };
    case "open": {
      if (s.report) return s;
      const v = current(s).value;
      return { ...s, report: { level: s.level, snapshot: s.nextXid, reads: [v] }, note: `The report began, read ${v}, and is still open.` };
    }
    case "read": {
      if (!s.report) return s;
      const v = reportSees(s).value;
      const same = v === s.report.reads[0];
      return { ...s, report: { ...s.report, reads: [...s.report.reads, v] }, note: same ? `The report read ${v}, the same as its first read.` : `The report read ${v}. Its first read said ${s.report.reads[0]}, so its numbers no longer come from one moment.` };
    }
    case "end": return s.report ? { ...s, report: null, note: "The report ended. Nobody holds an old snapshot now." } : s;
    case "update": { let n = s; for (let i = 0; i < a.times; i++) n = update(n); return n; }
    case "vacuum": return vacuum(s);
    case "hours": return { ...s, hours: a.hours };
    case "reset": return init();
  }
}

export function summary(s: State): string | null {
  if (!s.revealed) return null;
  const small = `One open report made vacuum leave ${s.mostKept} old versions of a single row, and the report could read only one of them.`;
  if (s.hours === null) return small;
  const held = load(s.hours, true), freed = load(s.hours, false);
  return `${small} At 500 updates a second for ${s.hours} ${s.hours === 1 ? "hour" : "hours"}, that is ${held.peakOld.toLocaleString("en-US")} old versions and a ${size(held.megabytes)} table. With the report ended early, it is ${size(freed.megabytes)}.`;
}
