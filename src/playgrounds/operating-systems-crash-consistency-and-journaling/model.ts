// Purpose: after this, the reader can answer "What can one append leave behind if the power
// fails, and why does writing it twice fix that?"
// Insight: an append changes three blocks, and the disk can only do one at a time. Most of the
// subsets that can survive a crash are wrong. With a journal, a crash before the commit mark
// means nothing happened, and a crash after it means everything will.
//
// payments.log has one block (4) and gets a second one (5). Block 5 used to belong to a file
// that was deleted, so its old contents are still there.

export type Part = "inode" | "bitmap" | "data";
export const PARTS: Part[] = ["inode", "bitmap", "data"];
export type Set3 = Record<Part, boolean>;
export type Mode = "plain" | "journal";
export const none = (): Set3 => ({ inode: false, bitmap: false, data: false });
export const all = (): Set3 => ({ inode: true, bitmap: true, data: true });
export const full = (s: Set3) => PARTS.every((p) => s[p]);
export const subsets = (): Set3[] => Array.from({ length: 8 }, (_, i) => ({ inode: !!(i & 1), bitmap: !!(i & 2), data: !!(i & 4) }));

/** What is on the disk when the power fails. */
export interface Crash { mode: Mode; log: Set3; commit: boolean; place: Set3 }

/** The three blocks after the reboot. "junk" is an unwritten journal block that recovery copied. */
export interface Disk { inode: "old" | "new" | "junk"; bitmap: "old" | "new" | "junk"; data: "old" | "new" | "junk"; replayed: boolean }

export function reboot(c: Crash): Disk {
  const inPlace = (p: Part) => (c.place[p] ? "new" : "old") as "new" | "old";
  if (c.mode === "plain" || !c.commit) return { inode: inPlace("inode"), bitmap: inPlace("bitmap"), data: inPlace("data"), replayed: false };
  // the mark is there, so recovery trusts the record and copies all of it
  const copy = (p: Part) => (c.log[p] ? "new" : "junk") as "new" | "junk";
  return { inode: copy("inode"), bitmap: copy("bitmap"), data: copy("data"), replayed: true };
}

export type Reads = "one" | "both" | "stale" | "broken";
export interface Verdict { good: boolean; reads: Reads; agree: boolean; title: string; why: string; next: string }

export function judge(d: Disk): Verdict {
  if (d.inode === "junk" || d.bitmap === "junk" || d.data === "junk") {
    const bad = PARTS.filter((p) => d[p] === "junk").map((p) => (p === "data" ? "data block" : p)).join(" and the ");
    return {
      good: false, reads: d.inode === "junk" ? "broken" : d.data === "junk" ? "stale" : "both", agree: d.inode !== "junk" && d.bitmap !== "junk",
      title: "Recovery made it worse", why: `The commit mark reached the disk before the log did. Recovery trusted it and copied leftovers from the journal over the ${bad}.`,
      next: "Another file now builds on a damaged disk.",
    };
  }
  const i = d.inode === "new", b = d.bitmap === "new", x = d.data === "new";
  if (i && b && x) return { good: true, reads: "both", agree: true, title: "The append happened", why: d.replayed ? "The mark was there, so recovery copied all three blocks into place." : "All three writes made it before the power failed.", next: "Another file gets block 6. Both files are fine." };
  if (!i && !b) return { good: true, reads: "one", agree: true, title: "The append never happened", why: x ? "The data is in block 5, but nothing points to it. The file is as it was." : "Nothing on the disk has changed.", next: "Another file gets block 5. Both files are fine." };
  if (i && b) return { good: false, reads: "stale", agree: true, title: "The file shows someone else's old data", why: "The inode and the bitmap agree, so a checker finds nothing wrong. Block 5 still holds what a deleted file left there.", next: "Another file gets block 6. The wrong data stays in payments.log." };
  if (i) return { good: false, reads: x ? "both" : "stale", agree: false, title: x ? "It looks right, and block 5 is up for grabs" : "Old data, and block 5 is up for grabs", why: "The file uses block 5, and the bitmap says it is free.", next: "Another file gets block 5 as well. Its data now shows up inside payments.log." };
  return { good: false, reads: "one", agree: false, title: "Block 5 is lost", why: "The bitmap says it is used, and no file has it.", next: "Another file gets block 6. Nobody can ever use block 5 until a checker finds it." };
}

/** Every state the disk can be in when the power fails. */
export function crashes(mode: Mode, wait: boolean): Crash[] {
  if (mode === "plain") return subsets().map((place) => ({ mode, log: none(), commit: false, place }));
  return [
    ...subsets().map((log) => ({ mode, log, commit: false, place: none() })),
    ...(wait ? [] : subsets().filter((l) => !full(l)).map((log) => ({ mode, log, commit: true, place: none() }))),
    ...subsets().map((place) => ({ mode, log: all(), commit: true, place })),
  ];
}
export interface Sweep { total: number; good: number }
export function sweep(mode: Mode, wait: boolean): Sweep {
  const cs = crashes(mode, wait);
  return { total: cs.length, good: cs.filter((c) => judge(reboot(c)).good).length };
}

export type Guess = "old" | "new" | "stale";
export interface State {
  mode: Mode; wait: boolean; log: Set3; commit: boolean; place: Set3;
  crashed: boolean; next: boolean; sweeps: { plain?: Sweep; wait?: Sweep; nowait?: Sweep }; sawInode: boolean; guess: Guess | null;
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "mode"; mode: Mode }
  | { type: "wait"; on: boolean }
  | { type: "place"; part: Part }
  | { type: "log"; part: Part }
  | { type: "commit" }
  | { type: "crash" }
  | { type: "next" }
  | { type: "sweep" }
  | { type: "reset" };

export const init = (): State => ({ mode: "plain", wait: true, log: none(), commit: false, place: none(), crashed: false, next: false, sweeps: {}, sawInode: false, guess: null });
export const crashOf = (s: State): Crash => ({ mode: s.mode, log: s.log, commit: s.commit, place: s.place });
/** The order rules that the file system keeps by waiting for the disk. */
export const canCommit = (s: State) => !s.wait || full(s.log);
export const canPlace = (s: State) => s.mode === "plain" || (s.commit && full(s.log));

export function step(s: State, a: Action): State {
  const live = { ...s, crashed: false, next: false };
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "mode": return { ...live, mode: a.mode, log: none(), commit: false, place: none() };
    case "wait": return { ...live, wait: a.on, log: none(), commit: false, place: none() };
    case "place": return canPlace(s) ? { ...live, place: { ...s.place, [a.part]: !s.place[a.part] } } : s;
    case "log": {
      const log = { ...s.log, [a.part]: !s.log[a.part] };
      // taking a copy away also takes back what had to wait for it
      return { ...live, log, commit: s.commit && (!s.wait || full(log)), place: full(log) ? s.place : none() };
    }
    case "commit": return canCommit(s) ? { ...live, commit: !s.commit, place: s.commit ? none() : s.place } : s;
    case "crash": return { ...s, crashed: true, next: false, sawInode: s.sawInode || (s.mode === "plain" && s.place.inode && !s.place.bitmap && !s.place.data) };
    case "next": return s.crashed ? { ...s, next: true } : s;
    case "sweep": {
      const k = s.mode === "plain" ? "plain" : s.wait ? "wait" : "nowait";
      return { ...s, sweeps: { ...s.sweeps, [k]: sweep(s.mode, s.wait) } };
    }
    case "reset": return init();
  }
}
