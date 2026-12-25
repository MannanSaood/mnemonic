// Purpose. After this, the reader can answer: "The same read takes a fraction of a microsecond, one
// microsecond or a millisecond. Why?" Because a different layer answered it. Each layer sits there so
// that the next, slower one is asked less often. Take a layer away and see who has to work instead.
//
// The model: 8,192 records of 128 bytes in a 1 MiB file, read in order. A read is answered by the
// program's buffer (8 KiB), by the page cache (4 KiB pages) or by the device. On a miss, readahead
// fetches a growing batch: 4 pages, then 8, 16 and 32. Times are round numbers for a scale model.
// The kernel starts the next batch early, so real runs overlap some of the waits added up here.
//
// Plain data + pure functions, so it can be tested without a browser.

export type Layer = "buffer" | "cache" | "device";
export type Part = "buffer" | "cache" | "ahead";
export const LAYERS: Layer[] = ["buffer", "cache", "device"];
export type Device = "nvme" | "network";
export const RECORDS = 8192, RECORD = 128, PAGE = 4096, BUFFER = 8192, PAGES = (RECORDS * RECORD) / PAGE;

/** Microseconds. */
const COPY = 0.02, CALL = 0.3, PER_KIB = 0.08;
const DEVICE: Record<Device, { wait: number; perKiB: number }> = { nvme: { wait: 80, perKiB: 0.5 }, network: { wait: 1000, perKiB: 4 } };

export interface Setup { buffer: boolean; cache: boolean; ahead: boolean; device: Device }
export interface Read { layer: Layer; us: number }
export interface Totals { asked: Record<Layer, number>; answered: Record<Layer, number>; us: number; config: string }
export interface State {
  setup: Setup;
  guess: "each" | "page" | "few" | null;
  /** Records read so far in this run. */
  at: number;
  /** End of what the program's buffer holds, in bytes. */
  buffered: number;
  /** Pages of the file that are in the page cache. They outlive a run. */
  cached: number;
  window: number;
  asked: Record<Layer, number>;
  answered: Record<Layer, number>;
  us: number;
  /** The most recent reads, oldest first. */
  recent: Read[];
  /** The file was partly in the page cache when this run began. */
  warm: boolean;
  runs: (Totals & { warm: boolean })[];
}
const zero = () => ({ buffer: 0, cache: 0, device: 0 });
const fresh = { at: 0, buffered: 0, window: 0, us: 0 };
export const init = (): State => ({
  setup: { buffer: true, cache: true, ahead: true, device: "network" }, guess: null, cached: 0, warm: false, runs: [], recent: [], asked: zero(), answered: zero(), ...fresh,
});
const restart = (s: State): State => ({ ...s, ...fresh, asked: zero(), answered: zero(), recent: [], warm: s.cached > 0 });

export type Action =
  | { type: "guess"; value: State["guess"] }
  | { type: "toggle"; part: Part }
  | { type: "device"; value: Device }
  | { type: "read" }
  | { type: "all" }
  | { type: "again" }
  | { type: "drop" }
  | { type: "reset" };

const io = (d: Device, bytes: number) => DEVICE[d].wait + (DEVICE[d].perKiB * bytes) / 1024;
export const KEEP = 40;

/** One read() of one record, the way it falls through the layers. */
export function readOne(s: State): State {
  if (s.at >= RECORDS) return s;
  const { buffer, cache, ahead, device } = s.setup, from = s.at * RECORD;
  const asked = { ...s.asked }, answered = { ...s.answered };
  let { buffered, cached, window } = s, us = 0, layer: Layer = "buffer";
  if (buffer) { asked.buffer++; us += COPY; }
  if (!buffer || from >= buffered) {
    // A system call: the buffer asks for 8 KiB, a program without one asks for its record.
    const bytes = buffer ? BUFFER : RECORD, last = Math.floor((from + bytes - 1) / PAGE);
    us += CALL + (PER_KIB * bytes) / 1024;
    if (cache) {
      asked.cache++;
      layer = "cache";
      while (cached <= last) {
        const pages = Math.min(ahead ? (window = window ? Math.min(window * 2, 32) : 4) : 1, PAGES - cached);
        cached += pages;
        asked.device++;
        layer = "device";
        us += io(device, pages * PAGE);
      }
    } else {
      // Direct I/O moves whole blocks, so a small record still costs one block.
      asked.device++;
      layer = "device";
      us += io(device, Math.max(bytes, PAGE));
    }
    if (buffer) buffered = from + bytes;
  }
  answered[layer]++;
  const t: State = { ...s, at: s.at + 1, buffered, cached, window, asked, answered, us: s.us + us, recent: [...s.recent, { layer, us }].slice(-KEEP) };
  return t.at === RECORDS ? { ...t, runs: [...s.runs, { asked, answered, us: t.us, config: describe(s.setup), warm: s.warm }].slice(-5) } : t;
}
export const describe = (x: Setup) => `${[x.buffer && "buffer", x.cache && "page cache", x.cache && x.ahead && "readahead"].filter(Boolean).join(" + ") || "none"}, ${x.device === "nvme" ? "NVMe" : "network"}`;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "guess": return { ...s, guess: a.value };
    // A changed setup starts from a cold file, so that runs can be compared.
    case "toggle": return restart({ ...s, cached: 0, setup: { ...s.setup, [a.part]: !s.setup[a.part] } });
    case "device": return a.value === s.setup.device ? s : restart({ ...s, cached: 0, setup: { ...s.setup, device: a.value } });
    case "drop": return restart({ ...s, cached: 0 });
    case "again": return restart(s);
    case "read": return readOne(s);
    case "all": { let t = s.at >= RECORDS ? restart(s) : s; while (t.at < RECORDS) t = readOne(t); return t; }
  }
}

export function time(us: number): string {
  if (us < 1) return `${us.toFixed(2)} µs`;
  if (us < 1000) return `${us.toFixed(us < 10 ? 1 : 0)} µs`;
  if (us < 1e6) return `${(us / 1000).toFixed(us < 10_000 ? 1 : 0)} ms`;
  return `${(us / 1e6).toFixed(1)} s`;
}
