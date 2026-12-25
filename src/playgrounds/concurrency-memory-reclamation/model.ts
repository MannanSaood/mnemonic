// An index is replaced again and again while requests read it. Old ones have to be freed at some time.
// The reader picks the rule for that and lets one request hang.
//
// Purpose. After this, the reader can answer: "When may I free something that others may still be reading, and
// what does one stuck reader do to the rest?" Free it when nobody can still hold it. Hazard pointers know that
// for each object, so one stuck reader keeps one. Epochs only know when a reader began, so it keeps all since then.

export const RULES = ["now", "hazard", "epoch"] as const;
export type Rule = (typeof RULES)[number];
export interface Setting { rule: Rule; stuck: boolean }

export const READERS = 4;
export const TICKS = 120;
/** A new index every second tick. */
export const EVERY = 2;
/** Size of one index in MB. */
export const SIZE = 40;
export const STUCK_FROM = 20;
/** Ticks one read takes, per reader. */
const LENGTH = [3, 5, 4, 7];

interface Read { reader: number; from: number; to: number; version: number }
export interface Run {
  /** old versions in memory after each tick */ kept: number[];
  peak: number; replaced: number;
  /** reads that touched an index after it was freed */ crashes: number;
  /** version that the stuck reader holds, or 0 */ stuckOn: number;
}
export const versionAt = (t: number) => Math.floor(t / EVERY) + 1;
/** Tick at which a version stops being the current one. */
const retiredAt = (v: number) => v * EVERY;

export function reads(stuck: boolean): Read[] {
  const out: Read[] = [];
  for (let reader = 0; reader < READERS; reader++) {
    for (let t = reader; t < TICKS; ) {
      const hangs = stuck && reader === 0 && t >= STUCK_FROM, to = hangs ? TICKS : t + LENGTH[reader];
      out.push({ reader, from: t, to, version: versionAt(t) });
      t = to + 1;
    }
  }
  return out;
}

export function simulate({ rule, stuck }: Setting): Run {
  const all = reads(stuck), kept: number[] = [], freed = new Map<number, number>();
  for (let t = 0; t < TICKS; t++) {
    const active = all.filter((r) => r.from <= t && t < r.to);
    for (let v = 1; v < versionAt(t); v++) {
      if (freed.has(v)) continue;
      const wait = rule === "now" ? false
        : rule === "hazard" ? active.some((r) => r.version === v) // somebody has announced this very index
        : active.some((r) => r.from < retiredAt(v)); // somebody began before it was replaced
      if (!wait) freed.set(v, t);
    }
    kept.push(versionAt(t) - 1 - freed.size);
  }
  const crashes = all.filter((r) => (freed.get(r.version) ?? Infinity) < r.to).length;
  return { kept, peak: Math.max(...kept), replaced: versionAt(TICKS - 1) - 1, crashes, stuckOn: stuck ? all.find((r) => r.reader === 0 && r.to === TICKS && r.from >= STUCK_FROM)!.version : 0 };
}

export type Guess = "one" | "few" | "all";
export const ANSWER: Guess = "all";
export interface State extends Setting { guess: Guess | null; tried: Setting[] }
export type Action = { type: "guess"; guess: Guess } | { type: "rule"; rule: Rule } | { type: "stuck"; stuck: boolean } | { type: "run" } | { type: "reset" };
export const init = (): State => ({ rule: "now", stuck: false, guess: null, tried: [] });
export const same = (a: Setting, b: Setting) => a.rule === b.rule && a.stuck === b.stuck;
export const has = (s: State, t: Setting) => s.tried.some((x) => same(x, t));
export const isRun = (s: State) => has(s, s);
export const revealed = (s: State) => has(s, { rule: "epoch", stuck: true });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "rule": return { ...s, rule: a.rule };
    case "stuck": return { ...s, stuck: a.stuck };
    case "run": return isRun(s) ? s : { ...s, tried: [...s.tried, { rule: s.rule, stuck: s.stuck }] };
    case "reset": return init();
  }
}
