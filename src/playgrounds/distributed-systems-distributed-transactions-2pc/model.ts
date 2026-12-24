// Purpose. After this, the reader can answer: "The coordinator died. Which databases can move on,
// which are stuck, and who is waiting on their locks?" One payment touches three databases. The
// reader delivers each two-phase commit message, crashes the coordinator at any point, lets time
// pass and tries the ways out: ask the other databases, force a result by hand, or restart the
// coordinator and let it read its log.
// Simplified: messages take no time, only the coordinator crashes, and a database that has not
// voted gives up after GIVE_UP seconds without the coordinator.

export type Db = "wallet" | "ledger" | "rewards";
export const DBS: Db[] = ["wallet", "ledger", "rewards"];
/** open: row locked, no vote yet. prepared: voted yes. The other two are final. */
export type Phase = "open" | "prepared" | "committed" | "aborted";
export type Outcome = "commit" | "abort";
export type Goal = "free" | "stuck" | "peers" | "split" | "resume";
export const GIVE_UP = 10;
/** one other customer needs a locked row every EVERY seconds, in each database */
export const EVERY = 10;
export const TICK = 30;

export interface Part {
  phase: Phase;
  votesYes: boolean;
  /** seconds this database held its row lock */
  held: number;
  /** seconds of that spent prepared with the coordinator down */
  doubt: number;
  forced: boolean;
  /** the result came from another database */
  viaPeer: boolean;
}
export interface State {
  parts: Record<Db, Part>;
  up: boolean;
  /** votes the coordinator has in memory; a crash wipes them */
  votes: Partial<Record<Db, boolean>>;
  /** the decision on the coordinator's disk; null means none was written */
  logged: Outcome | null;
  crashes: number;
  t: number;
  log: { id: number; ok: boolean; path: string[]; text: string }[];
  done: Goal[];
}
export type Action =
  | { type: "next" }
  | { type: "crash" }
  | { type: "restart" }
  | { type: "wait" }
  | { type: "ask" }
  | { type: "force"; db: Db; outcome: Outcome }
  | { type: "vote"; db: Db }
  | { type: "reset" };

const NAME: Record<Db, string> = { wallet: "Wallet", ledger: "Ledger", rewards: "Rewards" };
export const dbName = (d: Db) => NAME[d];
export const final = (p: Phase) => p === "committed" || p === "aborted";
const phaseOf = (o: Outcome): Phase => (o === "commit" ? "committed" : "aborted");

export function init(): State {
  const part = (): Part => ({ phase: "open", votesYes: true, held: 0, doubt: 0, forced: false, viaPeer: false });
  return { parts: { wallet: part(), ledger: part(), rewards: part() }, up: true, votes: {}, logged: null, crashes: 0, t: 0, log: [], done: [] };
}

export type Next = { kind: "prepare"; db: Db } | { kind: "decide"; outcome: Outcome } | { kind: "tell"; db: Db } | null;
/** What the coordinator does next. It asks everyone, writes the decision, then tells everyone. */
export function next(s: State): Next {
  if (!s.up) return null;
  if (s.logged === null) {
    const db = DBS.find((d) => s.votes[d] === undefined);
    return db ? { kind: "prepare", db } : { kind: "decide", outcome: DBS.every((d) => s.votes[d]) ? "commit" : "abort" };
  }
  const db = DBS.find((d) => !final(s.parts[d].phase));
  return db ? { kind: "tell", db } : null;
}

export const inDoubt = (s: State) => DBS.filter((d) => s.parts[d].phase === "prepared");
export const waiting = (p: Part) => Math.floor(p.held / EVERY);
export function result(s: State): "mixed" | Outcome | null {
  const ph = DBS.map((d) => s.parts[d].phase);
  if (ph.includes("committed") && ph.includes("aborted")) return "mixed";
  if (ph.every((p) => p === "committed")) return "commit";
  return ph.every((p) => p === "aborted") ? "abort" : null;
}

const say = (s: State, ok: boolean, path: string[], text: string): State =>
  ({ ...s, log: [{ id: (s.log[0]?.id ?? 0) + 1, ok, path, text }, ...s.log].slice(0, 5) });
const set = (s: State, d: Db, p: Partial<Part>): State => ({ ...s, parts: { ...s.parts, [d]: { ...s.parts[d], ...p } } });

function goals(s: State): State {
  const done = [...s.done], add = (g: Goal) => { if (!done.includes(g)) done.push(g); };
  const ps = DBS.map((d) => s.parts[d]), r = result(s);
  if (r === "mixed") add("split");
  if (!s.up && r === "abort" && ps.every((p) => p.doubt === 0 && !p.forced)) add("free");
  if (!s.up && ps.every((p) => p.phase === "prepared" && p.doubt > 0)) add("stuck");
  if (!s.up && r && r !== "mixed" && ps.some((p) => p.viaPeer) && ps.every((p) => !p.forced)) add("peers");
  if (s.up && s.crashes > 0 && r === "commit" && ps.some((p) => p.doubt > 0) && ps.every((p) => !p.forced)) add("resume");
  return done.length === s.done.length ? s : { ...s, done };
}

function act(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "vote": return s.parts[a.db].phase === "open" ? set(s, a.db, { votesYes: !s.parts[a.db].votesYes }) : s;
    case "next": {
      const n = next(s);
      if (!n) return s;
      if (n.kind === "decide") return say({ ...s, logged: n.outcome }, true, ["Coordinator", "disk"], n.outcome === "commit" ? "All three voted yes. The coordinator writes \"commit\" to its log. From here the payment is committed." : "Not every vote was yes. The coordinator writes \"abort\" to its log.");
      const p = s.parts[n.db], who = NAME[n.db];
      if (n.kind === "prepare") {
        if (p.phase === "aborted") return say({ ...s, votes: { ...s.votes, [n.db]: false } }, false, ["Coordinator", who, "no"], `${who} had given up and votes no.`);
        return p.votesYes
          ? say({ ...set(s, n.db, { phase: "prepared" }), votes: { ...s.votes, [n.db]: true } }, true, ["Coordinator", who, "yes"], `${who} saves its change to disk, votes yes and keeps the row locked. It has promised to follow the decision.`)
          : say({ ...set(s, n.db, { phase: "aborted" }), votes: { ...s.votes, [n.db]: false } }, false, ["Coordinator", who, "no"], `${who} votes no, undoes its change and frees the row at once.`);
      }
      return say(set(s, n.db, { phase: phaseOf(s.logged!) }), s.logged === "commit", ["Coordinator", who, s.logged!], `${who} ${s.logged === "commit" ? "commits" : "aborts"} and frees the row.`);
    }
    case "crash":
      if (!s.up) return s;
      return say({ ...s, up: false, votes: {}, crashes: s.crashes + 1 }, false, ["Coordinator", "down"], s.logged ? `The coordinator stops. "${s.logged}" is safe in its log, and nobody can read it.` : "The coordinator stops. It had not written a decision.");
    case "restart": {
      if (s.up) return s;
      if (s.logged) return say({ ...s, up: true }, true, ["Coordinator", "log", s.logged], `The coordinator is back. Its log says "${s.logged}", so it tells everyone who has not heard.`);
      return say({ ...s, up: true, logged: "abort" }, false, ["Coordinator", "log", "nothing"], "The coordinator is back and finds no decision in its log. It cannot have told anyone to commit, so it decides to abort.");
    }
    case "wait": {
      let n: State = { ...s, t: s.t + TICK };
      const gaveUp: string[] = [];
      for (const d of DBS) {
        const p = s.parts[d];
        if (final(p.phase)) continue;
        if (p.phase === "open" && !s.up) { n = set(n, d, { phase: "aborted", held: p.held + GIVE_UP }); gaveUp.push(NAME[d]); }
        else n = set(n, d, { held: p.held + TICK, doubt: p.doubt + (s.up ? 0 : TICK) });
      }
      const stuck = inDoubt(n).map((d) => NAME[d]);
      const parts = [gaveUp.length ? `${gaveUp.join(" and ")} had not voted, so ${gaveUp.length > 1 ? "they" : "it"} aborted after ${GIVE_UP} s.` : "", stuck.length ? `${stuck.join(", ")} voted yes and still ${stuck.length > 1 ? "wait" : "waits"} with the row locked.` : ""].filter(Boolean);
      return say(n, !stuck.length, [`${TICK} s pass`], parts.join(" ") || "Nobody is waiting for the coordinator.");
    }
    case "ask": {
      const doubt = inDoubt(s);
      if (s.up || !doubt.length) return s;
      const known = DBS.find((d) => final(s.parts[d].phase)), open = DBS.find((d) => s.parts[d].phase === "open");
      if (known) {
        const phase = s.parts[known].phase;
        return say(doubt.reduce((n, d) => set(n, d, { phase, viaPeer: true }), s), true, [NAME[known], "the others"], `${NAME[known]} has already ${phase === "committed" ? "committed, so the decision was commit" : "aborted, so nobody can have been told to commit"}. The others follow.`);
      }
      if (open) return say(DBS.reduce((n, d) => (final(n.parts[d].phase) ? n : set(n, d, { phase: "aborted", viaPeer: true })), s), true, [NAME[open], "the others"], `${NAME[open]} has not voted, so no commit can have been decided. They agree to abort.`);
      return say(s, false, doubt.map((d) => NAME[d]), "Everybody voted yes and nobody has heard the decision. Asking each other does not help.");
    }
    case "force":
      if (s.parts[a.db].phase !== "prepared") return s;
      return say(set(s, a.db, { phase: phaseOf(a.outcome), forced: true }), false, ["operator", NAME[a.db], a.outcome], `An operator forces ${NAME[a.db]} to ${a.outcome}. The row is free, and the result is a guess.`);
  }
}
export const step = (s: State, a: Action): State => (a.type === "reset" ? init() : goals(act(s, a)));
