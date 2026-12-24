// Purpose: after this, the reader can answer "I deleted the big log file. Why is the disk still
// full, and what will free it?" and "Why do two descriptors sometimes share a position?"
// Insight: a descriptor points at an open file description (offset, flags), which points at an
// inode (data). dup and fork copy the first arrow, open makes a new description, rm removes only
// a name. Space is freed when an inode has no name and no description left.
//
// The model: one service, one optional forked child, one path, a 20 GB disk. One cell is 1 GB,
// labelled with the description that wrote it. null is a hole that takes no space.

export const DISK = 20;
export const OTHER = 4;
export const CHUNK = 2;
export type Proc = "service" | "child";
export type Guess = "all" | "none" | "later";
export interface Desc { id: number; inode: number; offset: number; append: boolean }
export interface Inode { id: number; cells: (number | null)[] }
export interface Event { id: number; ok: boolean; text: string; path: string[] }
export interface State {
  fds: Record<Proc, Record<number, number>>;
  childAlive: boolean;
  descs: Record<number, Desc>;
  inodes: Record<number, Inode>;
  /** The inode that app.log names, or null after rm. */
  name: number | null;
  nextDesc: number;
  nextInode: number;
  append: boolean;
  /** GB still held after an rm, and how many closes it then took to free them. */
  held: number | null;
  closes: number;
  freed: boolean;
  overwritten: number;
  events: Event[];
  nextEvent: number;
  prediction: Guess | null;
}
export type Action =
  | { type: "open" }
  | { type: "dup"; proc: Proc; fd: number }
  | { type: "fork" }
  | { type: "write"; proc: Proc; fd: number }
  | { type: "close"; proc: Proc; fd: number }
  | { type: "exit" }
  | { type: "rm" }
  | { type: "truncate"; proc: Proc; fd: number }
  | { type: "append" }
  | { type: "predict"; value: Guess }
  | { type: "reset" };

export function init(): State {
  return {
    fds: { service: { 3: 1 }, child: {} }, childAlive: false,
    descs: { 1: { id: 1, inode: 71, offset: 8, append: false } },
    inodes: { 71: { id: 71, cells: Array(8).fill(1) } },
    name: 71, nextDesc: 2, nextInode: 72, append: false,
    held: null, closes: 0, freed: false, overwritten: 0, events: [], nextEvent: 1, prediction: null,
  };
}

const alloc = (n: Inode) => n.cells.filter((c) => c !== null).length;
/** What df reports: every inode that still exists, named or not. */
export const df = (s: State) => OTHER + Object.values(s.inodes).reduce((t, n) => t + alloc(n), 0);
/** What du reports: only files it can reach by name. */
export const du = (s: State) => OTHER + (s.name === null ? 0 : alloc(s.inodes[s.name]));
export const refs = (s: State, desc: number) =>
  (["service", "child"] as Proc[]).reduce((n, p) => n + Object.values(s.fds[p]).filter((d) => d === desc).length, 0);
export const opens = (s: State, inode: number) => Object.values(s.descs).filter((d) => d.inode === inode).length;
const freeFd = (t: Record<number, number>) => { let n = 3; while (n in t) n++; return n; };

function log(s: State, ok: boolean, text: string, path: string[]): State {
  return { ...s, events: [{ id: s.nextEvent, ok, text, path }, ...s.events].slice(0, 4), nextEvent: s.nextEvent + 1 };
}
/** Drop descriptions nobody points at, then inodes with no name and no description. */
function collect(s: State): State {
  const descs = Object.fromEntries(Object.entries(s.descs).filter(([id]) => refs(s, Number(id)) > 0));
  const s2 = { ...s, descs };
  const inodes = Object.fromEntries(Object.entries(s.inodes).filter(([id]) => s.name === Number(id) || opens(s2, Number(id)) > 0));
  return { ...s2, inodes };
}
function drop(s: State, proc: Proc, fds: number[]): State {
  const table = { ...s.fds[proc] };
  for (const f of fds) delete table[f];
  return collect({ ...s, fds: { ...s.fds, [proc]: table } });
}
function closed(before: State, after: State, what: string, path: string[]): State {
  const gb = df(before) - df(after);
  const n = { ...after, closes: before.held !== null && !before.freed ? before.closes + 1 : before.closes, freed: before.freed || (before.held !== null && gb > 0) };
  if (gb > 0) return log(n, true, `${what} That was the last reference to a file with no name, so the kernel freed ${gb} GB.`, [...path, "inode freed", `+${gb} GB`]);
  return log(n, true, `${what} Something else still points at the file, so nothing was freed.`, [...path, "still referenced"]);
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.prediction ? s : { ...s, prediction: a.value };
    case "append": return { ...s, append: !s.append };
    case "open": {
      if (Object.keys(s.fds.service).length >= 4) return s;
      const fd = freeFd(s.fds.service);
      const created = s.name === null;
      const ino = s.name ?? s.nextInode;
      const d: Desc = { id: s.nextDesc, inode: ino, offset: 0, append: s.append };
      return log({
        ...s, name: ino, nextInode: created ? s.nextInode + 1 : s.nextInode, nextDesc: s.nextDesc + 1,
        inodes: created ? { ...s.inodes, [ino]: { id: ino, cells: [] } } : s.inodes,
        descs: { ...s.descs, [d.id]: d }, fds: { ...s.fds, service: { ...s.fds.service, [fd]: d.id } },
      }, true, created ? `No file has that name, so open() created inode ${ino}. Descriptor ${fd} points at it.` : `open() made a new description, #${d.id}, with its own offset of 0.`, ["open(app.log)", `fd ${fd}`, `#${d.id}`, `inode ${ino}`]);
    }
    case "dup": {
      const d = s.fds[a.proc][a.fd];
      if (d === undefined || Object.keys(s.fds[a.proc]).length >= 4) return s;
      const fd = freeFd(s.fds[a.proc]);
      return log({ ...s, fds: { ...s.fds, [a.proc]: { ...s.fds[a.proc], [fd]: d } } }, true, `Descriptors ${a.fd} and ${fd} now point at the same description, #${d}. They share its offset.`, [`dup(${a.fd})`, `fd ${fd}`, `#${d}`]);
    }
    case "fork":
      if (s.childAlive) return s;
      return log({ ...s, childAlive: true, fds: { ...s.fds, child: { ...s.fds.service } } }, true, "The child got a copy of the descriptor table. Its descriptors point at the parent's descriptions, offsets included.", ["fork()", "copy table", "same descriptions"]);
    case "write": {
      const id = s.fds[a.proc][a.fd];
      if (id === undefined) return s;
      const d = s.descs[id], n = s.inodes[d.inode];
      const at = d.append ? n.cells.length : d.offset;
      const cells = [...n.cells];
      while (cells.length < at) cells.push(null);
      let need = 0, over = 0;
      for (let i = at; i < at + CHUNK; i++) {
        if (cells[i] === undefined || cells[i] === null) need++; else over++;
        cells[i] = id;
      }
      if (df(s) + need > DISK) return log(s, false, `ENOSPC: no space left on device. df says ${df(s)} of ${DISK} GB, du finds ${du(s)}.`, [`write(${a.fd})`, "allocate", "ENOSPC"]);
      const hole = at > n.cells.length ? at - n.cells.length : 0;
      const m: State = { ...s, inodes: { ...s.inodes, [n.id]: { ...n, cells } }, descs: { ...s.descs, [id]: { ...d, offset: at + CHUNK } }, overwritten: s.overwritten + over };
      return log(m, !over, over ? `Description #${id} was at ${at} GB, so this write replaced ${over} GB of data that was already there.`
        : hole ? `The offset was still ${at} GB, so the file now starts with a ${hole} GB hole. The hole takes no space.`
        : `Wrote ${CHUNK} GB at ${at} GB. The offset of #${id} is now ${at + CHUNK}${refs(s, id) > 1 ? ` for all ${refs(s, id)} descriptors that share it` : ""}.`, [`write(${a.fd})`, `#${id} @ ${at}`, `inode ${n.id}`]);
    }
    case "close": {
      if (s.fds[a.proc][a.fd] === undefined) return s;
      return closed(s, drop(s, a.proc, [a.fd]), `The ${a.proc} closed descriptor ${a.fd}.`, [`close(${a.fd})`]);
    }
    case "exit": {
      if (!s.childAlive) return s;
      return closed(s, { ...drop(s, "child", Object.keys(s.fds.child).map(Number)), childAlive: false }, "The child exited, which closed its descriptors.", ["exit"]);
    }
    case "rm": {
      if (s.name === null) return s;
      const ino = s.name, gb = alloc(s.inodes[ino]);
      const n = collect({ ...s, name: null });
      const freed = df(s) - df(n);
      if (freed > 0 || gb === 0) return log({ ...n, held: s.held }, true, `The name is gone and nobody had the file open, so ${freed} GB came back.`, ["rm app.log", `inode ${ino}`, "freed"]);
      return log({ ...n, held: gb, closes: 0, freed: false }, false, `rm removed the name. Inode ${ino} is still open, so its ${gb} GB stay on disk.`, ["rm app.log", "name removed", `inode ${ino} stays`]);
    }
    case "truncate": {
      const id = s.fds[a.proc][a.fd];
      if (id === undefined) return s;
      const n = s.inodes[s.descs[id].inode];
      const gb = alloc(n);
      return log({ ...s, inodes: { ...s.inodes, [n.id]: { ...n, cells: [] } }, freed: s.freed || (s.held !== null && gb > 0) }, true, `The file is empty and ${gb} GB came back without a restart. The offset of #${id} did not move.`, [`: > /proc/…/fd/${a.fd}`, `inode ${n.id}`, "size 0"]);
    }
  }
}
