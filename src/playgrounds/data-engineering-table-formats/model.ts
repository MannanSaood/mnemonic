// After this, the reader can answer: two jobs change one table of files at the same time, so what does
// each of them do and what does a query see? (Each writes new files and then asks to swap one pointer.
// The second is refused and tries again, and a query always sees a complete version.)
//
// A small simulation. The load adds file d. The correction replaces file b by b2. The reader decides
// the order of the steps.

export type Mode = "swap" | "last" | "folder";
export type Job = "load" | "fix";
export const EUROS: Record<string, number> = { a: 100, b: 200, c: 150, "half d": 60, d: 120, b2: 180 };
/** Every total that is true at some time: neither job, one of them, or both. */
export const TRUE_TOTALS = [450, 570, 430, 550];

export interface Snapshot { id: number; files: string[]; by: string }
export interface State {
  mode: Mode; disk: string[]; snaps: Snapshot[]; look: number; base: Record<Job, number>; at: Record<Job, number>;
  refused: number; log: string[]; wrong: boolean; guess: string | null; byHand: boolean;
}
export type Action =
  | { type: "guess"; value: string } | { type: "mode"; value: Mode } | { type: "next"; job: Job } | { type: "look"; id: number }
  | { type: "expire" } | { type: "hand" } | { type: "reset" };
const START = ["a", "b", "c"];
export const init = (mode: Mode = "swap"): State => ({
  mode, disk: START, snaps: [{ id: 1, files: START, by: "start" }], look: 0, base: { load: 0, fix: 0 }, at: { load: 0, fix: 0 },
  refused: 0, log: [], wrong: false, guess: null, byHand: false,
});
const NAME: Record<Job, string> = { load: "The load", fix: "The correction" };
export const current = (s: State) => s.snaps[s.snaps.length - 1];
/** The steps are 0 not started, 1 files written, 2 done. A refused commit goes back to "look again". */
export const label = (s: State, j: Job): string => {
  if (s.at[j] === 2) return "done";
  if (s.mode === "folder") return j === "load" ? (s.at.load ? "write the rest of d" : "write half of d") : s.at.fix ? "write b2" : "delete b";
  if (!s.at[j]) return `look at the table, write ${j === "load" ? "d" : "b2"}`;
  return s.base[j] === -1 ? "look again" : "commit";
};
/** What a query reports if it starts now, or null when a file it needs is gone. */
export function total(s: State, id = 0): number | null {
  const files = s.mode === "folder" ? s.disk : (s.snaps.find((x) => x.id === id) ?? current(s)).files;
  if (files.some((f) => !s.disk.includes(f))) return null;
  return files.reduce((n, f) => n + EUROS[f], 0);
}
const say = (s: State, text: string): State => ({ ...s, log: [text, ...s.log].slice(0, 8) });

function next(s: State, j: Job): State {
  if (s.at[j] === 2) return s;
  const done = { ...s.at, [j]: s.at[j] + 1 };
  if (s.mode === "folder") {
    let disk = s.disk;
    if (j === "load") disk = s.at.load ? [...disk.filter((f) => f !== "half d"), "d"] : [...disk, "half d"];
    else disk = s.at.fix ? [...disk, "b2"] : disk.filter((f) => f !== "b");
    const out = { ...s, disk, at: done };
    return say({ ...out, wrong: s.wrong || !TRUE_TOTALS.includes(total(out)!) }, `${NAME[j]}: ${label(s, j)}.`);
  }
  const now = current(s), file = j === "load" ? "d" : "b2";
  if (!s.at[j]) return say({ ...s, disk: [...s.disk, file], base: { ...s.base, [j]: now.id }, at: done }, `${NAME[j]} looks at snapshot ${now.id} and writes ${file}. No list names it yet.`);
  if (s.base[j] === -1) return say({ ...s, base: { ...s.base, [j]: now.id } }, `${NAME[j]} looks again and now starts from snapshot ${now.id}.`);
  if (s.mode === "swap" && s.base[j] !== now.id)
    return say({ ...s, base: { ...s.base, [j]: -1 }, refused: s.refused + 1 }, `Refused: ${NAME[j].toLowerCase()} started from snapshot ${s.base[j]}, and the table is at ${now.id}.`);
  const from = s.snaps.find((x) => x.id === s.base[j])!.files;
  const files = j === "load" ? [...from, "d"] : from.map((f) => (f === "b" ? "b2" : f));
  const out = { ...s, snaps: [...s.snaps, { id: now.id + 1, files, by: j }], look: 0, at: done };
  return say({ ...out, wrong: s.wrong || !files.includes(j === "load" ? "b2" : "d") && s.at[j === "load" ? "fix" : "load"] === 2 }, `${NAME[j]} commits snapshot ${now.id + 1}.`);
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.refused || s.wrong || (s.at.load === 2 && s.at.fix === 2) ? s : { ...s, guess: a.value };
    case "mode": return { ...init(a.value), guess: s.guess };
    case "next": return next(s, a.job);
    case "look": return { ...s, look: a.id };
    case "expire": {
      if (s.mode === "folder" || s.snaps.length < 2) return s;
      const keep = current(s), busy = (["load", "fix"] as Job[]).filter((j) => s.at[j] === 1).map((j) => (j === "load" ? "d" : "b2") as string);
      const disk = s.disk.filter((f) => keep.files.includes(f) || busy.includes(f));
      const gone = s.disk.filter((f) => !disk.includes(f));
      // A job that started from an expired snapshot has to look again.
      const base = { ...s.base };
      for (const j of ["load", "fix"] as Job[]) if (s.at[j] === 1 && base[j] !== keep.id) base[j] = -1;
      return say({ ...s, snaps: [keep], disk, look: 0, base }, `Old snapshots expired. ${gone.length ? `Deleted ${gone.join(", ")}, which no kept list names.` : "Every file is still needed."}`);
    }
    case "hand": return s.disk.includes("b") && s.mode !== "folder" ? say({ ...s, disk: s.disk.filter((f) => f !== "b"), byHand: true }, "Somebody deleted file b by hand, because it is old.") : s;
    case "reset": return init();
  }
}
