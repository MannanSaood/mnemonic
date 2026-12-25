// Purpose: after this, the reader can answer "What do other names and open readers see when I
// change a file, and what do they see when I rename a new file over its name?"
// Insight: a name only leads to a file. Writing changes the file, so every name and every reader
// sees it. Renaming changes one name, so the others keep the old file until nothing leads to it.
//
// File 41 holds Monday's prices and has two names: the live one and a snapshot (a hard link).

export type Name = "live" | "snapshot" | "temp";
export type Half = "monday" | "tuesday" | "nothing";
export interface File { id: number; first: Half; second: Half; mb: number }
export type Way = "inplace" | "rename";
export type Guess = "monday" | "tuesday" | "gone";
export type Verdict = "monday" | "tuesday" | "mixed" | "short";
export interface Read { way: Way; got: Verdict }

export const NAMES: Name[] = ["live", "snapshot", "temp"];
export const PATH: Record<Name, string> = { live: "prices.json", snapshot: "snapshots/mon/prices.json", temp: ".prices-81f3" };
export const FULL_MB = 40;

/** Publishing takes two steps in both designs, and anything can happen in between. */
export const STEPS: Record<Way, [string, string]> = {
  inplace: ["Empty the file", "Write Tuesday's prices"],
  rename: ["Write a new file", "Rename it to prices.json"],
};

export interface State {
  way: Way;
  /** how many of the two publish steps are done */
  done: 0 | 1 | 2;
  files: File[];
  names: Record<Name, number | null>;
  /** checkout in the middle of a read: the file it has open, and the half it already has */
  reader: { file: number; first: Half } | null;
  reads: Read[];
  sweeps: Partial<Record<Way, { good: number; total: number }>>;
  /** what the snapshot showed after a finished publish, for each design */
  snapshots: Partial<Record<Way, Half>>;
  freed: number;
  /** the step that freed the old file */
  freedBy: "name" | "reader" | null;
  guess: Guess | null;
  note: string;
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "way"; way: Way }
  | { type: "publish" }
  | { type: "read" }
  | { type: "remove"; name: Name }
  | { type: "sweep" }
  | { type: "again" }
  | { type: "reset" };

const board = () => ({
  done: 0 as const,
  files: [{ id: 41, first: "monday" as Half, second: "monday" as Half, mb: FULL_MB }],
  names: { live: 41, snapshot: 41, temp: null } as Record<Name, number | null>,
  reader: null, freed: 0, freedBy: null, note: "",
});
export const init = (): State => ({ ...board(), way: "inplace", reads: [], sweeps: {}, snapshots: {}, guess: null });

export const fileOf = (s: State, n: Name) => s.files.find((f) => f.id === s.names[n]) ?? null;
export const namesOf = (s: State, id: number) => NAMES.filter((n) => s.names[n] === id);
export const diskMb = (s: State) => s.files.reduce((sum, f) => sum + f.mb, 0);

/** A file goes when it has no name left and nobody has it open. */
function collect(s: State, by: "name" | "reader"): State {
  const keep = s.files.filter((f) => namesOf(s, f.id).length > 0 || s.reader?.file === f.id);
  const freed = diskMb(s) - keep.reduce((sum, f) => sum + f.mb, 0);
  if (keep.length === s.files.length) return s;
  return { ...s, files: keep, freed: s.freed + freed, freedBy: by, note: `${s.note} Nothing leads to the file any more, so its ${freed} MB are free.` };
}

export function judge(first: Half, second: Half): Verdict {
  if (first === "nothing" || second === "nothing") return "short";
  return first === second ? first : "mixed";
}
export const isGood = (v: Verdict) => v === "monday" || v === "tuesday";

function publish(s: State): State {
  if (s.done === 2) return s;
  if (s.way === "inplace") {
    const id = s.names.live;
    if (id === null) return s;
    const half: Half = s.done === 0 ? "nothing" : "tuesday";
    const files = s.files.map((f) => (f.id === id ? { ...f, first: half, second: half, mb: half === "nothing" ? 0 : FULL_MB } : f));
    const next: State = { ...s, files, done: s.done === 0 ? 1 : 2, note: s.done === 0 ? `File ${id} is empty now, under every name it has.` : `File ${id} has Tuesday's prices, under every name it has.` };
    return s.done === 1 && next.names.snapshot !== null ? { ...next, snapshots: { ...s.snapshots, inplace: fileOf(next, "snapshot")!.first } } : next;
  }
  if (s.done === 0) return {
    ...s, done: 1, files: [...s.files, { id: 42, first: "tuesday", second: "tuesday", mb: FULL_MB }],
    names: { ...s.names, temp: 42 }, note: "File 42 has Tuesday's prices. Only its temporary name leads to it.",
  };
  if (s.names.temp === null) return s;
  const moved: State = { ...s, done: 2, names: { ...s.names, live: s.names.temp, temp: null }, note: "prices.json now leads to file 42. File 41 was not touched." };
  const seen = moved.names.snapshot !== null ? { ...s.snapshots, rename: fileOf(moved, "snapshot")!.first } : s.snapshots;
  return collect({ ...moved, snapshots: seen }, "name");
}

function read(s: State): State {
  if (!s.reader) {
    const f = fileOf(s, "live");
    if (!f) return { ...s, note: "No file has the name prices.json, so checkout cannot open it." };
    return { ...s, reader: { file: f.id, first: f.first }, note: `Checkout opened file ${f.id} and read the first half.` };
  }
  const f = s.files.find((x) => x.id === s.reader!.file)!;
  const got = judge(s.reader.first, f.second);
  const note = { monday: "Checkout got all of Monday's prices.", tuesday: "Checkout got all of Tuesday's prices.", mixed: "Checkout got half of Monday and half of Tuesday.", short: "Checkout found the file cut short." }[got];
  return collect({ ...s, reader: null, reads: [...s.reads, { way: s.way, got }], note }, "reader");
}

/** Start and finish a read at every pair of moments around the two steps of a publish. */
export function sweep(way: Way): { good: number; total: number } {
  let good = 0, total = 0;
  for (let start = 0; start <= 2; start++) for (let end = start; end <= 2; end++) {
    let s: State = { ...init(), way };
    for (let t = 0; t <= 2; t++) {
      if (t > 0) s = step(s, { type: "publish" });
      if (t === start) s = step(s, { type: "read" });
      if (t === end) s = step(s, { type: "read" });
    }
    total++;
    if (isGood(s.reads[0].got)) good++;
  }
  return { good, total };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "way": return { ...s, ...board(), way: a.way };
    case "publish": return publish(s);
    case "read": return read(s);
    case "remove": {
      const id = s.names[a.name];
      if (id === null) return s;
      const left = namesOf(s, id).length - 1, open = s.reader?.file === id;
      const why = left > 0 ? `File ${id} has another name.` : open ? `File ${id} has no name now, but checkout still has it open.` : "";
      return collect({ ...s, names: { ...s.names, [a.name]: null }, note: `Removed the name ${PATH[a.name]}. ${why}`.trim() }, "name");
    }
    case "sweep": return { ...s, sweeps: { ...s.sweeps, [s.way]: sweep(s.way) } };
    case "again": return { ...s, ...board() };
    case "reset": return init();
  }
}
