// Dicts-and-sets playground: a job queue's dedupe dict, simulated as CPython's compact dict.
//
// Purpose. After this, the reader can answer: "Why does `job in pending` say False for a job I
// can see in the dict, and what does CPython actually look at when it looks a key up?"
// Core insight: CPython finds a key by its hash first and by == second. It stores the hash in
// the entry at insertion and never asks the key again, not even on resize. Mutate a field that
// feeds __hash__ while the object is a key, and every lookup probes the slots for the new hash
// (or finds the old slot and fails ==), so the key is still there but cannot be found.
//
// What is faithful (checked against CPython's Objects/dictobject.c):
//  - the layout: an index table of 2**k slots (EMPTY, DUMMY or an entry number) and a dense,
//    append-only entries array of (hash, key, value) in insertion order;
//  - the probe: i = hash & mask, then perturb >>= 5; i = (5*i + perturb + 1) & mask;
//  - the comparison on each occupied slot: same object? then stored hash equal? then ==;
//  - inserts reuse the first EMPTY or DUMMY slot on the probe path; deletes leave DUMMY;
//  - usable entries = 2/3 of the slots (5 in an 8-slot table) and deletes do not give any back;
//  - resize when usable hits 0, to the smallest power of two >= 3 * live entries, rebuilding
//    the indices from the stored hashes (no __hash__ calls) and compacting the entries in order.
// What is simplified: hash values are small made-up numbers (real ones are 64-bit), the key
// objects are a job queue's records, and the two designs differ only in what feeds the hash.
//
// Two designs run the same actions side by side:
//   unsafe   @dataclass(unsafe_hash=True) class Job: tenant, kind, attempts  (hash uses all three)
//   frozen   @dataclass(frozen=True) class JobKey: tenant, kind; attempts live in the value
//
// Plain state + a pure step function, tested in tests/dicts-and-sets.test.ts.

export type Design = "unsafe" | "frozen";
export const DESIGNS: Design[] = ["unsafe", "frozen"];

export const EMPTY = -1;
export const DUMMY = -2;
export const MIN_SIZE = 8;
export const PERTURB_SHIFT = 5;

/** The six jobs that messages can ask for. `base` is the made-up hash of (tenant, kind). */
export const JOBS = [
  { tenant: "acme", kind: "invoice", base: 403 },
  { tenant: "globex", kind: "export", base: 618 },
  { tenant: "initech", kind: "sync", base: 211 },
  { tenant: "acme", kind: "export", base: 539 },
  { tenant: "hooli", kind: "invoice", base: 266 },
  { tenant: "globex", kind: "sync", base: 852 },
] as const;
/** How much one retry changes the unsafe Job's hash (attempts is part of it). */
export const ATTEMPT_STEP = 37;

export interface JobObj { id: number; job: number; attempts: number }
export interface Entry { obj: number | null; hash: number; msg: number }
export interface Dict { size: number; indices: number[]; entries: Entry[]; usable: number; used: number }

export interface Stats {
  messages: number; dispatched: number; duplicates: number; dropped: number;
  retries: number; finished: number; keyErrors: number; misses: number; probes: number;
}

export interface Probe {
  slot: number;
  ix: number; // what the index slot held: EMPTY, DUMMY or an entry number
  verdict: "empty" | "dummy" | "same" | "hash" | "neq" | "eq" | "take";
}

export type Op = "arrive" | "retry" | "contains" | "done";
export interface Trace {
  op: Op; job: number; code: string; hash: number; probes: Probe[];
  found: number | null; // entry number found, or the one inserted
  ok: boolean; text: string;
  slot?: number; // where an insert put the new index
  resized?: { from: number; to: number };
  stale?: { stored: number; now: number };
}

export interface World {
  design: Design; dict: Dict; objs: Record<number, JobObj>; nextObj: number; stats: Stats; trace: Trace | null;
}

export interface LogItem { id: number; design: Design; ok: boolean; text: string; path: string[] }

export interface State {
  worlds: Record<Design, World>;
  view: Design;
  msg: number; // messages so far (the value stored per entry: arrival number)
  actions: number;
  selected: number | null; // job number the reader picked in the entries table
  guess: string | null;
  log: LogItem[];
  logId: number;
}

export type Action =
  | { type: "arrive"; job: number }
  | { type: "arriveAll" }
  | { type: "select"; job: number | null }
  | { type: "retry"; job: number }
  | { type: "contains"; job: number }
  | { type: "done"; job: number }
  | { type: "view"; design: Design }
  | { type: "guess"; value: string }
  | { type: "reset" };

/* ---------------- the dict ---------------- */

export const usableFor = (size: number) => Math.floor((size * 2) / 3);

export function newDict(size = MIN_SIZE): Dict {
  return { size, indices: Array(size).fill(EMPTY), entries: [], usable: usableFor(size), used: 0 };
}

/** The probe sequence CPython follows for a hash, as long as it is asked to continue. */
export function* probeSlots(hash: number, size: number): Generator<number> {
  const mask = size - 1;
  let perturb = hash;
  let i = hash & mask;
  for (;;) {
    yield i;
    perturb = Math.floor(perturb / 2 ** PERTURB_SHIFT);
    i = (i * 5 + perturb + 1) & mask;
  }
}

/** The first `n` slots of the probe sequence (for prose and tests). */
export function probePath(hash: number, size: number, n: number): number[] {
  const out: number[] = [];
  for (const s of probeSlots(hash, size)) { out.push(s); if (out.length >= n) break; }
  return out;
}

export function hashOf(design: Design, o: JobObj): number {
  return JOBS[o.job].base + (design === "unsafe" ? ATTEMPT_STEP * o.attempts : 0);
}

export function eq(design: Design, a: JobObj, b: JobObj): boolean {
  return a.job === b.job && (design === "frozen" || a.attempts === b.attempts);
}

export function reprKey(design: Design, o: JobObj): string {
  const j = JOBS[o.job];
  return design === "unsafe"
    ? `Job('${j.tenant}', '${j.kind}', attempts=${o.attempts})`
    : `JobKey('${j.tenant}', '${j.kind}')`;
}
export const jobName = (job: number) => `${JOBS[job].tenant}·${JOBS[job].kind}`;

/** CPython's lookup: walk the probe path until a match or an EMPTY slot. */
export function lookup(w: World, key: JobObj): { probes: Probe[]; found: number | null } {
  const d = w.dict;
  const h = hashOf(w.design, key);
  const probes: Probe[] = [];
  for (const slot of probeSlots(h, d.size)) {
    const ix = d.indices[slot];
    if (ix === EMPTY) { probes.push({ slot, ix, verdict: "empty" }); return { probes, found: null }; }
    if (ix === DUMMY) { probes.push({ slot, ix, verdict: "dummy" }); continue; }
    const e = d.entries[ix];
    if (e.obj === key.id) { probes.push({ slot, ix, verdict: "same" }); return { probes, found: ix }; }
    if (e.hash !== h) { probes.push({ slot, ix, verdict: "hash" }); continue; }
    if (eq(w.design, w.objs[e.obj!], key)) { probes.push({ slot, ix, verdict: "eq" }); return { probes, found: ix }; }
    probes.push({ slot, ix, verdict: "neq" });
  }
  throw new Error("unreachable: a table always keeps an empty slot");
}

/** find_empty_slot: the first EMPTY or DUMMY slot on the probe path. */
function emptySlot(d: Dict, hash: number): { slot: number; probes: Probe[] } {
  const probes: Probe[] = [];
  for (const slot of probeSlots(hash, d.size)) {
    const ix = d.indices[slot];
    if (ix === EMPTY || ix === DUMMY) { probes.push({ slot, ix, verdict: "take" }); return { slot, probes }; }
    probes.push({ slot, ix, verdict: "hash" });
  }
  throw new Error("unreachable");
}

/** dictresize: new table for 3 * live entries, entries compacted in order, indices rebuilt from stored hashes. */
export function resize(d: Dict): Dict {
  let size = MIN_SIZE;
  while (size < d.used * 3) size *= 2;
  const nd = newDict(size);
  for (const e of d.entries) {
    if (e.obj === null) continue;
    const ix = nd.entries.length;
    nd.entries.push({ ...e });
    for (const slot of probeSlots(e.hash, size)) {
      if (nd.indices[slot] === EMPTY) { nd.indices[slot] = ix; break; }
    }
  }
  nd.used = nd.entries.length;
  nd.usable = usableFor(size) - nd.used;
  return nd;
}

/** Insert a key known to be absent. Resizes first if no usable entries are left. */
function insert(w: World, key: JobObj, msg: number): { ix: number; slot: number; resized?: { from: number; to: number } } {
  let d = w.dict;
  let resized: { from: number; to: number } | undefined;
  if (d.usable <= 0) { const from = d.size; d = resize(d); resized = { from, to: d.size }; }
  const h = hashOf(w.design, key);
  const { slot } = emptySlot(d, h);
  const ix = d.entries.length;
  const indices = d.indices.slice();
  indices[slot] = ix;
  w.dict = { ...d, indices, entries: [...d.entries, { obj: key.id, hash: h, msg }], usable: d.usable - 1, used: d.used + 1 };
  return { ix, slot, resized };
}

/** Live entries, in iteration order (what `list(pending)` shows). */
export function liveEntries(d: Dict): { ix: number; e: Entry }[] {
  return d.entries.map((e, ix) => ({ ix, e })).filter((x) => x.e.obj !== null);
}

/** The object the worker holds for a job: the oldest live entry for it. */
export function heldFor(w: World, job: number): { ix: number; obj: JobObj } | null {
  for (const { ix, e } of liveEntries(w.dict)) {
    const o = w.objs[e.obj!];
    if (o.job === job) return { ix, obj: o };
  }
  return null;
}

/** Entries whose key now hashes differently from the hash stored for it: unreachable by any lookup. */
export function stale(w: World): number[] {
  return liveEntries(w.dict).filter(({ e }) => hashOf(w.design, w.objs[e.obj!]) !== e.hash).map((x) => x.ix);
}

/** Distinct jobs among live entries. */
export function distinctJobs(w: World): number {
  return new Set(liveEntries(w.dict).map(({ e }) => w.objs[e.obj!].job)).size;
}

/* ---------------- actions on one world ---------------- */

const zero = (): Stats => ({ messages: 0, dispatched: 0, duplicates: 0, dropped: 0, retries: 0, finished: 0, keyErrors: 0, misses: 0, probes: 0 });

function newWorld(design: Design): World {
  return { design, dict: newDict(), objs: {}, nextObj: 1, stats: zero(), trace: null };
}

const K = (w: World) => (w.design === "unsafe" ? "job" : "key");

function arrive(w0: World, job: number, msg: number): World {
  const w: World = { ...w0, objs: { ...w0.objs }, stats: { ...w0.stats, messages: w0.stats.messages + 1 } };
  const key: JobObj = { id: w.nextObj, job, attempts: 0 };
  const h = hashOf(w.design, key);
  const code = `if ${K(w)} not in pending: pending[${K(w)}] = ${w.design === "unsafe" ? "msg.at" : "JobState()"}`;
  const look = lookup(w, key);
  w.stats.probes += look.probes.length;
  if (look.found !== null) {
    w.stats.dropped++;
    w.trace = { op: "arrive", job, code, hash: h, probes: look.probes, found: look.found, ok: true,
      text: `A second message for ${jobName(job)}: found as entry ${look.found}, dropped. Dedupe worked.` };
    return w;
  }
  const already = heldFor(w0, job) !== null;
  w.objs[key.id] = key;
  w.nextObj++;
  const ins = insert(w, key, msg);
  w.stats.dispatched++;
  if (already) w.stats.duplicates++;
  w.trace = {
    op: "arrive", job, code, hash: h, probes: look.probes, found: ins.ix, slot: ins.slot, ok: !already, resized: ins.resized,
    text: already
      ? `${jobName(job)} is already queued, but the lookup missed, so it was inserted again as entry ${ins.ix}. The job will run twice.`
      : `Not found, so inserted: hash ${h}, entry ${ins.ix} appended to the entries array, its number written to slot ${ins.slot}.${ins.resized ? ` The table was full, so it first grew from ${ins.resized.from} to ${ins.resized.to} slots.` : ""}`,
  };
  return w;
}

function retry(w0: World, job: number): World {
  const held = heldFor(w0, job);
  if (!held) return w0;
  const w: World = { ...w0, objs: { ...w0.objs }, stats: { ...w0.stats, retries: w0.stats.retries + 1 } };
  const obj = { ...held.obj, attempts: held.obj.attempts + 1 };
  w.objs[obj.id] = obj;
  const now = hashOf(w.design, obj);
  const stored = w.dict.entries[held.ix].hash;
  if (w.design === "unsafe") {
    w.trace = { op: "retry", job, code: "job.attempts += 1", hash: now, probes: [], found: held.ix, ok: now === stored,
      stale: { stored, now },
      text: `The worker changed the key object in place. Entry ${held.ix} still stores hash ${stored}; the object now hashes to ${now}. The dict was not told.` };
    return w;
  }
  // frozen: the retry goes through the dict, and the key never changes
  const look = lookup(w, obj);
  w.stats.probes += look.probes.length;
  w.trace = { op: "retry", job, code: "pending[key].attempts += 1", hash: now, probes: look.probes, found: look.found, ok: look.found !== null,
    text: `pending[key] found entry ${look.found}; attempts lives in the value, so the key and its hash ${now} stay the same.` };
  return w;
}

function contains(w0: World, job: number): World {
  const held = heldFor(w0, job);
  if (!held) return w0;
  const w: World = { ...w0, stats: { ...w0.stats } };
  const h = hashOf(w.design, held.obj);
  const look = lookup(w, held.obj);
  w.stats.probes += look.probes.length;
  if (look.found === null) w.stats.misses++;
  w.trace = { op: "contains", job, code: `${K(w)} in pending`, hash: h, probes: look.probes, found: look.found, ok: look.found !== null,
    text: look.found !== null
      ? `True: found entry ${look.found} after ${look.probes.length} slot${look.probes.length > 1 ? "s" : ""}.`
      : `False, for the very object stored in entry ${held.ix}. The probe for hash ${h} never reached its slot.` };
  return w;
}

function done(w0: World, job: number): World {
  const held = heldFor(w0, job);
  if (!held) return w0;
  const w: World = { ...w0, stats: { ...w0.stats } };
  const h = hashOf(w.design, held.obj);
  const look = lookup(w, held.obj);
  w.stats.probes += look.probes.length;
  const code = `del pending[${K(w)}]`;
  if (look.found === null) {
    w.stats.keyErrors++;
    w.trace = { op: "done", job, code, hash: h, probes: look.probes, found: null, ok: false,
      text: `KeyError: ${reprKey(w.design, held.obj)}. The job finished but its entry stays forever.` };
    return w;
  }
  const slot = look.probes[look.probes.length - 1].slot;
  const indices = w.dict.indices.slice();
  indices[slot] = DUMMY;
  const entries = w.dict.entries.slice();
  entries[look.found] = { ...entries[look.found], obj: null };
  w.dict = { ...w.dict, indices, entries, used: w.dict.used - 1 };
  w.stats.finished++;
  w.trace = { op: "done", job, code, hash: h, probes: look.probes, found: look.found, ok: true,
    text: `Deleted entry ${look.found}. Slot ${slot} becomes DUMMY so later probes walk past it; the entry space comes back only at the next resize.` };
  return w;
}

/* ---------------- the playground state ---------------- */

export function init(): State {
  return { worlds: { unsafe: newWorld("unsafe"), frozen: newWorld("frozen") }, view: "unsafe", msg: 0, actions: 0, selected: null, guess: null, log: [], logId: 0 };
}

function both(s: State, f: (w: World) => World): State {
  const worlds = { unsafe: f(s.worlds.unsafe), frozen: f(s.worlds.frozen) };
  let log = s.log, logId = s.logId;
  for (const d of DESIGNS) {
    const t = worlds[d].trace;
    if (t && t !== s.worlds[d].trace) {
      logId++;
      log = [{ id: logId, design: d, ok: t.ok, text: `${d === "unsafe" ? "unsafe_hash" : "frozen key"} · ${t.code} → ${t.text}`, path: t.probes.map((p) => `slot ${p.slot}`) }, ...log].slice(0, 12);
    }
  }
  return { ...s, worlds, log, logId, actions: s.actions + 1 };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "view": return { ...s, view: a.design };
    case "guess": return { ...s, guess: a.value };
    case "select": return { ...s, selected: a.job };
    case "arrive": {
      const msg = s.msg + 1;
      return { ...both(s, (w) => arrive(w, a.job, msg)), msg };
    }
    case "arriveAll": return JOBS.reduce<State>((st, _j, job) => step(st, { type: "arrive", job }), s);
    case "retry": return both(s, (w) => retry(w, a.job));
    case "contains": return both(s, (w) => contains(w, a.job));
    case "done": {
      const n = both(s, (w) => done(w, a.job));
      const still = heldFor(n.worlds[n.view], a.job) !== null;
      return { ...n, selected: still ? s.selected : null };
    }
  }
}

/** True once the unsafe design has run `job in pending` and missed. */
export function sawStaleLookup(s: State): boolean {
  return s.worlds.unsafe.stats.misses > 0;
}

/** The closing sentence, with the reader's numbers, once a retry has caused a failure. */
export function takeaway(s: State): string | null {
  const u = s.worlds.unsafe, f = s.worlds.frozen;
  const failures = u.stats.duplicates + u.stats.keyErrors + u.stats.misses;
  if (u.stats.retries === 0 || failures === 0) return null;
  const live = liveEntries(u.dict).length;
  const ff = f.stats.duplicates + f.stats.keyErrors + f.stats.misses;
  return `With unsafe_hash=True, your ${u.stats.retries} retr${u.stats.retries === 1 ? "y" : "ies"} left ${stale(u).length} key${stale(u).length === 1 ? "" : "s"} unfindable: ${u.stats.misses} lookup${u.stats.misses === 1 ? "" : "s"} said False, ${u.stats.duplicates} job${u.stats.duplicates === 1 ? "" : "s"} ran twice and ${u.stats.keyErrors} del raised KeyError, and len(pending) is ${live} for ${distinctJobs(u)} distinct jobs. `
    + `The frozen key ran the same ${s.actions} actions with ${ff} failures. CPython finds a key by the hash it stored at insertion, so nothing that feeds __hash__ may change while the object is a key.`;
}
