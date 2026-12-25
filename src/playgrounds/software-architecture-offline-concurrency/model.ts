// Purpose: after this, the reader can answer: "Two people have the same record open. What happens to
// the first one's change when the second one saves, and what do I add so that nobody loses work?"
// Core insight: an edit takes minutes and no database transaction is open during them, so the last
// save wins without an error. A version number makes the late save fail. A lock makes the second
// person wait at the door, and somebody has to deal with the lock that is never given back.
//
// The reader is both people. Every action is remembered, and the same actions are replayed under all
// three designs, so the comparison is always about what the reader did.
//
// Plain state + pure functions, so it can be tested without a browser.

export type Mode = "none" | "version" | "lock";
export type User = "ana" | "ben";
export type Field = "address" | "phone";
export const MODES: Mode[] = ["none", "version", "lock"];
export const USERS: User[] = ["ana", "ben"];
export const MODE_LABEL: Record<Mode, string> = { none: "No protection", version: "Version number", lock: "Lock on open" };

/** Each person changes one field, and typing it takes a while. */
export const PEOPLE: Record<User, { name: string; field: Field; minutes: number; job: string; values: string[] }> = {
  ana: { name: "Ana", field: "address", minutes: 6, job: "corrects the address", values: ["12 Canal St", "14 Canal St", "16 Canal St"] },
  ben: { name: "Ben", field: "phone", minutes: 2, job: "adds a phone number", values: ["555 0142", "555 0199", "555 0123"] },
};
export const LOCK_MINUTES = 15;
export const PAUSE_MINUTES = 20;
/** Minutes after midnight when the morning starts. */
export const START_CLOCK = 600;

export interface Row { address: string; phone: string; version: number }
export interface Tab { row: Row; edited: boolean; refused: boolean }
export interface Tally { erased: number; refused: number; redone: number; waited: number }
export interface LogEntry { id: number; ok: boolean; at: number; text: string }

export interface World {
  mode: Mode;
  clock: number;
  row: Row;
  tabs: Record<User, Tab | null>;
  lock: { by: User; until: number } | null;
  /** when this person was first turned away, while they still wait */
  waitingSince: Record<User, number | null>;
  edits: Record<User, number>;
  tally: Tally;
  log: LogEntry[];
}

export type Move =
  | { type: "open"; user: User }
  | { type: "edit"; user: User }
  | { type: "save"; user: User }
  | { type: "redo"; user: User }
  | { type: "close"; user: User }
  | { type: "pause" };

export const world = (mode: Mode): World => ({
  mode, clock: START_CLOCK, row: { address: "9 Mill Rd", phone: "none", version: 1 },
  tabs: { ana: null, ben: null }, lock: null, waitingSince: { ana: null, ben: null }, edits: { ana: 0, ben: 0 },
  tally: { erased: 0, refused: 0, redone: 0, waited: 0 }, log: [],
});

export const other = (u: User): User => (u === "ana" ? "ben" : "ana");
export const time = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const say = (w: World, ok: boolean, text: string): World => ({ ...w, log: [{ id: w.log.length + 1, ok, at: w.clock, text }, ...w.log] });
const setTab = (w: World, u: User, t: Tab | null): World => ({ ...w, tabs: { ...w.tabs, [u]: t } });
const lockedOut = (w: World, u: User) => w.mode === "lock" && w.lock !== null && w.lock.by !== u && w.clock < w.lock.until;

/** Put the person's change into a tab. */
function type(w: World, u: User, again?: string): World {
  const p = PEOPLE[u], tab = w.tabs[u]!;
  const next = again ?? p.values.find((v, i) => i >= w.edits[u] % p.values.length && v !== w.row[p.field]) ?? p.values.find((v) => v !== w.row[p.field])!;
  const clock = w.clock + p.minutes;
  return setTab({ ...w, clock, edits: { ...w.edits, [u]: w.edits[u] + 1 } }, u, { ...tab, row: { ...tab.row, [p.field]: next }, edited: true });
}

function open(w: World, u: User): World {
  const p = PEOPLE[u];
  if (lockedOut(w, u)) {
    const since = w.waitingSince[u] ?? w.clock;
    return say({ ...w, waitingSince: { ...w.waitingSince, [u]: since } }, false,
      `${p.name} cannot open it. ${PEOPLE[other(u)].name} has it until ${time(w.lock!.until)}, or until a save.`);
  }
  const took = w.mode === "lock" && w.lock !== null && w.lock.by !== u;
  const waited = w.waitingSince[u] === null ? 0 : w.clock - w.waitingSince[u]!;
  const next: World = {
    ...w, waitingSince: { ...w.waitingSince, [u]: null }, tally: { ...w.tally, waited: w.tally.waited + waited },
    lock: w.mode === "lock" ? { by: u, until: w.clock + LOCK_MINUTES } : null,
  };
  return say(setTab(next, u, { row: w.row, edited: false, refused: false }), true,
    took ? `${PEOPLE[other(u)].name}'s lock had run out, so ${p.name} gets it and opens the customer.` : `${p.name} opens the customer, version ${w.row.version}.`);
}

function save(w: World, u: User): World {
  const p = PEOPLE[u], tab = w.tabs[u]!, o = other(u), q = PEOPLE[o];
  const refuse = (why: string): World => say(setTab({ ...w, tally: { ...w.tally, refused: w.tally.refused + 1 } }, u, { ...tab, refused: true }), false, why);
  if (w.mode === "version" && tab.row.version !== w.row.version)
    return refuse(`${p.name}'s save is refused. The form was read at version ${tab.row.version}, and the row is now at ${w.row.version}.`);
  if (w.mode === "lock" && w.lock?.by !== u)
    return refuse(`${p.name}'s save is refused. The lock ran out at some point and ${q.name} took it.`);
  // The form sends every field, including the ones this person never touched.
  const erased = tab.row[q.field] !== w.row[q.field];
  const row: Row = { ...tab.row, version: w.row.version + 1 };
  const next = setTab({ ...w, row, lock: null, tally: { ...w.tally, erased: w.tally.erased + (erased ? 1 : 0) } }, u, null);
  return erased
    ? say(next, false, `${p.name}'s save works. It also puts back the old ${q.field}, so ${q.name}'s change is gone. Nobody gets an error.`)
    : say(next, true, `${p.name} saves. The row is now at version ${row.version}.`);
}

/** Can this person do this now? Moves that cannot happen are skipped, also in a replay. */
export function allowed(w: World, m: Move): boolean {
  if (m.type === "pause") return true;
  const t = w.tabs[m.user];
  if (m.type === "open") return t === null;
  if (t === null) return false;
  if (m.type === "edit") return !t.edited && !t.refused;
  if (m.type === "save") return t.edited && !t.refused;
  if (m.type === "redo") return t.refused;
  return true;
}

export function move(w: World, m: Move): World {
  if (!allowed(w, m)) return w;
  if (m.type === "pause") return say({ ...w, clock: w.clock + PAUSE_MINUTES }, true, `${PAUSE_MINUTES} minutes pass. Nobody saves anything.`);
  const u = m.user, p = PEOPLE[u];
  switch (m.type) {
    case "open": return open(w, u);
    case "edit": { const n = type(w, u); return say(n, true, `${p.name} ${p.job}: ${n.tabs[u]!.row[p.field]}. That took ${p.minutes} minutes.`); }
    case "save": return save(w, u);
    case "close": {
      const n = setTab({ ...w, lock: w.lock?.by === u ? null : w.lock }, u, null);
      return say(n, true, `${p.name} closes the form without saving.`);
    }
    case "redo": {
      const mine = w.tabs[u]!.row[p.field], o = open(w, u);
      if (o.waitingSince[u] !== null) return o;
      const n = type(o, u, mine);
      return say({ ...n, tally: { ...n.tally, redone: n.tally.redone + p.minutes } }, true, `${p.name} types the change again on the fresh version. That cost another ${p.minutes} minutes.`);
    }
  }
}

export const replay = (mode: Mode, moves: Move[]): World => moves.reduce(move, world(mode));

/** The morning from the lesson: both open, Ana saves first, Ben saves on top. */
export const MORNING: Move[] = [
  { type: "open", user: "ana" }, { type: "open", user: "ben" },
  { type: "edit", user: "ana" }, { type: "save", user: "ana" },
  { type: "edit", user: "ben" }, { type: "save", user: "ben" },
];

/* ---------------- state ---------------- */

export interface State {
  moves: Move[];
  world: World;
  erasedOnce: boolean;
  bothKept: boolean;
  lockLost: boolean;
  predict: string | null;
  revealed: boolean;
}
export type Action =
  | { type: "move"; move: Move }
  | { type: "mode"; mode: Mode }
  | { type: "morning" }
  | { type: "again" }
  | { type: "predict"; value: string }
  | { type: "reset" };

export const PREDICT_ANSWER = "gone";
export const init = (): State => ({ moves: [], world: world("none"), erasedOnce: false, bothKept: false, lockLost: false, predict: null, revealed: false });

function note(s: State): State {
  const w = s.world, erased = w.mode === "none" && w.tally.erased > 0;
  const own = (u: User) => PEOPLE[u].values.includes(w.row[PEOPLE[u].field]);
  return {
    ...s,
    erasedOnce: s.erasedOnce || erased,
    revealed: s.revealed || erased,
    bothKept: s.bothKept || (w.mode === "version" && w.tally.refused > 0 && own("ana") && own("ben")),
    lockLost: s.lockLost || (w.mode === "lock" && w.tally.refused > 0),
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, predict: a.value };
    case "move": return allowed(s.world, a.move) ? note({ ...s, moves: [...s.moves, a.move], world: move(s.world, a.move) }) : s;
    case "mode": return a.mode === s.world.mode ? s : note({ ...s, world: replay(a.mode, s.moves) });
    case "morning": return note({ ...s, moves: MORNING, world: replay(s.world.mode, MORNING) });
    case "again": return { ...s, moves: [], world: world(s.world.mode) };
  }
}

export const CHALLENGES = [
  { id: "erase", text: "With no protection, erase Ana's address without anyone seeing an error." },
  { id: "both", text: "With a version number, get a save refused and still end with both changes in the row." },
  { id: "lock", text: "With the lock, make someone who held it lose their work." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  return id === "erase" ? s.erasedOnce : id === "both" ? s.bothKept : s.lockLost;
}
