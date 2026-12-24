// Purpose. After this, the reader can answer: "Why did the later save lose, and how can a save
// take a negative time?" Two servers save one setting. Each stamps the save with its own wall
// clock. The same saves go to a store that keeps the highest timestamp and to a store that
// counts versions, and every save is timed with both the wall clock and a monotonic clock.

export type Server = "a" | "b";
export type Value = "on" | "off";
export type Goal = "lost" | "negative" | "conflict";
export const SERVERS: Server[] = ["a", "b"];

/** What a save really takes, and the real time between two saves. */
export const WORK = 120;
export const GAP = 1000;
export const MAX_OFFSET = 3000;
/** 200 microseconds per second for one hour, in ms. The drift bound Spanner assumes. */
export const HOUR_DRIFT = 720;
/** 09:00:00.000 as ms since midnight. */
export const START = 9 * 3600 * 1000;

export interface Save {
  id: number;
  server: Server;
  value: Value;
  /** real time, which no server can see */
  t: number;
  stamp: number;
  /** did the timestamp store keep it? */
  kept: boolean;
  /** did the version store accept it? */
  accepted: boolean;
  version: number;
  wallMs: number;
  monoMs: number;
}
export interface State {
  t: number;
  /** wall clock minus real time, per server */
  offset: Record<Server, number>;
  saves: Save[];
  byStamp: { value: Value; stamp: number };
  byVersion: { value: Value; version: number };
  done: Goal[];
}
export type Action =
  | { type: "offset"; server: Server; ms: number }
  | { type: "save"; server: Server; value: Value; stale?: boolean; stepMidway?: boolean }
  | { type: "hour" }
  | { type: "sync" }
  | { type: "reset" };

export const init = (): State => ({
  t: START,
  offset: { a: 1500, b: 0 },
  saves: [],
  byStamp: { value: "on", stamp: START - 60_000 },
  byVersion: { value: "on", version: 1 },
  done: [],
});

const clamp = (ms: number) => Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, ms));
export const wall = (s: State, server: Server) => s.t + s.offset[server];
/** Can the clocks run another hour without leaving the range of the sliders? */
export const canDrift = (s: State) => s.offset.a + HOUR_DRIFT <= MAX_OFFSET && s.offset.b - HOUR_DRIFT >= -MAX_OFFSET;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset":
      return init();
    case "offset":
      return { ...s, offset: { ...s.offset, [a.server]: clamp(a.ms) } };
    case "sync":
      return { ...s, offset: { a: 0, b: 0 } };
    case "hour":
      // A runs fast and B runs slow, both at the worst rate.
      if (!canDrift(s)) return s;
      return { ...s, t: s.t + 3_600_000, offset: { a: s.offset.a + HOUR_DRIFT, b: s.offset.b - HOUR_DRIFT } };
    case "save": {
      const stamp = wall(s, a.server);
      const offsetAfter = a.stepMidway ? 0 : s.offset[a.server];
      const kept = stamp > s.byStamp.stamp;
      const accepted = !(a.stale && s.saves.length > 0);
      const version = accepted ? s.byVersion.version + 1 : s.byVersion.version;
      const save: Save = {
        id: s.saves.length + 1, server: a.server, value: a.value, t: s.t, stamp, kept, accepted, version,
        wallMs: s.t + WORK + offsetAfter - stamp,
        monoMs: WORK,
      };
      const done = new Set(s.done);
      if (!kept) done.add("lost");
      if (save.wallMs < 0) done.add("negative");
      if (!accepted) done.add("conflict");
      return {
        t: s.t + GAP,
        offset: { ...s.offset, [a.server]: offsetAfter },
        saves: [...s.saves, save],
        byStamp: kept ? { value: a.value, stamp } : s.byStamp,
        byVersion: accepted ? { value: a.value, version } : s.byVersion,
        done: [...done],
      };
    }
  }
}

/** Saves sorted by the timestamp their server wrote. */
export const stampOrder = (saves: Save[]) => [...saves].sort((x, y) => x.stamp - y.stamp || x.id - y.id);

export function clock(ms: number): string {
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3_600_000) % 24)}:${p(Math.floor(ms / 60_000) % 60)}:${p(Math.floor(ms / 1000) % 60)}.${p(ms % 1000, 3)}`;
}
