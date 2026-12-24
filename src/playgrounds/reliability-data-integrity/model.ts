// After this, the reader can answer: which protection still helps when data was changed by mistake,
// how far back can I go, and how long until customers have their data again?
// One orders database. A mistake happens at hour 0 (14:00) and is noticed later. The model lists
// the backups that still exist at that moment and works out what they give back.

export type Mistake = "delete" | "overwrite" | "disk";
export type Backups = "none" | "nightly" | "log"; // log: nightly plus an archive of every change
export type Drill = "never" | "weekly";
export interface Setup { replica: boolean; trash: boolean; backups: Backups; keepDays: number; drill: Drill }
export interface Event { mistake: Mistake; noticed: number; sizeGb: number } // noticed: hours after the mistake

export const BACKUP_BEFORE = 12; // the 02:00 backup is 12 hours before the mistake
export const TRASH_DAYS = 14;
export const BROKEN_DAYS = 10; // the backup job has written empty files since an upgrade 10 days ago
export const FIXED_DAYS = 7; // the weekly restore found the empty files three days later
export const GB_PER_HOUR = 150;
export const LOG_REPLAY = 12; // hours of changes replayed per hour of work
export const COPY_HOURS = 1; // compare, copy the good rows back, check
export const FAILOVER_HOURS = 0.1;
export const UNDELETE_HOURS = 0.5;
export const GOAL = { lose: 1, back: 8 }; // hours

/** A dead disk is noticed at once, whatever the reader chose for the other mistakes. */
export const actual = (e: Event): Event => (e.mistake === "disk" ? { ...e, noticed: 0 } : e);

export type BackupState = "good" | "empty" | "damaged";
export interface Backup { at: number; state: BackupState }
/** Nightly backups that still exist when the mistake is noticed. Hours, relative to the mistake. */
export function backupsKept(s: Setup, event: Event): Backup[] {
  const e = actual(event);
  if (s.backups === "none") return [];
  const out: Backup[] = [];
  for (let at = -BACKUP_BEFORE - 40 * 24; at <= e.noticed; at += 24) {
    if (at < e.noticed - s.keepDays * 24) continue;
    const empty = at > -BROKEN_DAYS * 24 && (s.drill === "never" || at < -FIXED_DAYS * 24);
    out.push({ at, state: empty ? "empty" : at > 0 && e.mistake !== "disk" ? "damaged" : "good" });
  }
  return out;
}

export type Source = "replica" | "trash" | "backup" | "log" | "nothing";
export interface Result { source: Source; from: number | null; lost: number | null; restore: number | null; back: number | null; kept: Backup[]; meets: boolean }

export function recover(s: Setup, event: Event): Result {
  const e = actual(event);
  const kept = backupsKept(s, e);
  const done = (source: Source, from: number | null, lost: number, restore: number): Result => {
    const back = e.noticed + restore;
    return { source, from, lost, restore, back, kept, meets: lost <= GOAL.lose && restore <= GOAL.back };
  };
  // A dead disk leaves the replica healthy. A wrong change was copied to it within seconds.
  if (e.mistake === "disk" && s.replica) return done("replica", null, 0, FAILOVER_HOURS);
  if (e.mistake === "delete" && s.trash && e.noticed < TRASH_DAYS * 24) return done("trash", null, 0, UNDELETE_HOURS);
  const good = kept.filter((b) => b.state === "good" && b.at <= 0);
  const base = good[good.length - 1];
  if (!base) return { source: "nothing", from: null, lost: null, restore: null, back: null, kept, meets: false };
  const load = e.sizeGb / GB_PER_HOUR + COPY_HOURS;
  if (s.backups === "log") return done("log", base.at, 0, load + -base.at / LOG_REPLAY);
  return done("backup", base.at, -base.at, load);
}

export interface Run { id: number; setup: Setup; event: Event; result: Result }
export interface State { setup: Setup; event: Event; prediction: string | null; runs: Run[] }
export type Action =
  | { type: "predict"; value: string }
  | { type: "setup"; set: Partial<Setup> }
  | { type: "event"; set: Partial<Event> }
  | { type: "run" }
  | { type: "reset" };
export const init = (): State => ({
  setup: { replica: true, trash: false, backups: "none", keepDays: 7, drill: "never" },
  event: { mistake: "overwrite", noticed: 6, sizeGb: 600 }, prediction: null, runs: [],
});
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.runs.length ? s : { ...s, prediction: a.value };
    case "setup": return { ...s, setup: { ...s.setup, ...a.set } };
    case "event": return { ...s, event: { ...s.event, ...a.set } };
    case "run": return { ...s, runs: [{ id: (s.runs[0]?.id ?? 0) + 1, setup: s.setup, event: s.event, result: recover(s.setup, s.event) }, ...s.runs].slice(0, 6) };
    case "reset": return init();
  }
}
