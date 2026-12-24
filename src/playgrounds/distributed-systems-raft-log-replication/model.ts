// Purpose. After this, the reader can answer: "If the leader dies right now, does this payout
// survive?" Five servers hold a log. The reader decides which followers get each entry, crashes
// the leader at any moment and picks the next candidate. The election rule and the commit rule
// are Raft's, so an entry on a majority always survives and an entry on fewer depends on who wins.
// Simplified: one click finishes a whole AppendEntries exchange, a crash keeps the disk, and new
// leaders do not add a blank entry of their own.

export const N = 5, MAJORITY = 3;
export interface Entry { id: number; term: number }
export interface Server { id: number; up: boolean; log: Entry[] }
/** open: not decided. told: committed. gone: a leader committed something else there, or no log has it. */
export type Fate = "open" | "told" | "gone";
export type Goal = "lose" | "ghost" | "refused" | "old";
export interface State {
  servers: Server[];
  term: number;
  leader: number | null;
  /** how much of each log this leader knows to match its own */
  match: number[];
  /** entries [0, commit) are committed; the ids are kept so tests can prove they never change */
  committed: number[];
  payouts: number;
  /** ids that were on a majority and were still overwritten */
  overwritten: number[];
  crashes: number;
  /** a leader has been elected after a crash */
  elections: number;
  log: { id: number; ok: boolean; path: string[]; text: string }[];
  done: Goal[];
}
export type Action =
  | { type: "write" }
  | { type: "send"; to: number }
  | { type: "sendAll" }
  | { type: "crash"; id: number }
  | { type: "restart"; id: number }
  | { type: "elect"; id: number }
  | { type: "reset" };

export const name = (id: number) => `S${id + 1}`;
const last = (s: Server) => s.log[s.log.length - 1];

/** Raft's voting rule: a later last term wins, then the longer log. */
export function upToDate(candidate: Server, voter: Server): boolean {
  const a = last(candidate), b = last(voter);
  return a.term !== b.term ? a.term > b.term : candidate.log.length >= voter.log.length;
}
export function votes(s: State, id: number): { yes: number[]; no: number[] } {
  const c = s.servers[id], live = s.servers.filter((x) => x.up);
  return { yes: live.filter((x) => upToDate(c, x)).map((x) => x.id), no: live.filter((x) => !upToDate(c, x)).map((x) => x.id) };
}
export const holders = (s: State, id: number) => s.servers.filter((x) => x.log.some((e) => e.id === id)).map((x) => x.id);

/** Who could win if the leader stopped now, split by whether they hold the entry. */
export function successors(s: State, entry: number): { with: number[]; without: number[] } {
  const t: State = { ...s, servers: s.servers.map((x) => (x.id === s.leader ? { ...x, up: false } : x)) };
  const win = t.servers.filter((x) => x.up && votes(t, x.id).yes.length >= MAJORITY).map((x) => x.id);
  const h = holders(s, entry);
  return { with: win.filter((x) => h.includes(x)), without: win.filter((x) => !h.includes(x)) };
}

export function fate(s: State, id: number): Fate {
  if (s.committed.includes(id)) return "told";
  if (!holders(s, id).length) return "gone";
  // It sits at an index where something else is already committed.
  const at = Math.max(...s.servers.map((x) => x.log.findIndex((e) => e.id === id)));
  return at < s.committed.length ? "gone" : "open";
}

const say = (s: State, ok: boolean, path: string[], text: string): State =>
  ({ ...s, log: [{ id: (s.log[0]?.id ?? 0) + 1, ok, path, text }, ...s.log].slice(0, 5) });
const reach = (s: State, g: Goal): State => (s.done.includes(g) ? s : { ...s, done: [...s.done, g] });

export function init(): State {
  return {
    servers: Array.from({ length: N }, (_, id) => ({ id, up: true, log: [{ id: 1, term: 1 }] })),
    term: 1, leader: 0, match: [1, 1, 1, 1, 1], committed: [1], payouts: 1, overwritten: [], crashes: 0, elections: 0, log: [], done: [],
  };
}

/** The leader may count copies only for entries of its own term; older ones come along with them. */
function advance(s: State): State {
  const lead = s.servers[s.leader!];
  for (let len = lead.log.length; len > s.committed.length; len--) {
    if (lead.log[len - 1].term !== s.term) break;
    if (s.match.filter((m) => m >= len).length < MAJORITY) continue;
    const fresh = lead.log.slice(s.committed.length, len);
    let n: State = { ...s, committed: lead.log.slice(0, len).map((e) => e.id) };
    const own = fresh.filter((e) => e.term === s.term).map((e) => e.id), older = fresh.filter((e) => e.term < s.term).map((e) => e.id);
    n = say(n, true, [name(lead.id), `${s.match.filter((m) => m >= len).length} of ${N}`, "committed"],
      `Payout ${own.join(", ")} committed. The client is told "accepted".${older.length ? ` Payout ${older.join(", ")} from an earlier term commits with it, though its client only ever saw a dropped connection.` : ""}`);
    if (fresh.some((e) => e.term < s.term)) n = reach(n, "ghost");
    return n;
  }
  return s;
}

function send(s: State, to: number): State {
  const lead = s.servers[s.leader!], f = s.servers[to];
  let same = 0;
  while (same < f.log.length && same < lead.log.length && f.log[same].id === lead.log[same].id) same++;
  const removed = f.log.slice(same), added = lead.log.slice(same);
  const onMost = removed.filter((e) => holders(s, e.id).length >= MAJORITY).map((e) => e.id);
  let n: State = {
    ...s,
    servers: s.servers.map((x) => (x.id === to ? { ...x, log: [...lead.log] } : x)),
    match: s.match.map((m, i) => (i === to ? lead.log.length : m)),
    overwritten: [...s.overwritten, ...onMost],
  };
  const text = removed.length
    ? `${name(to)} has ${removed.map((e) => `payout ${e.id}`).join(", ")} where ${name(lead.id)} does not. It deletes from there and copies the leader's log.`
    : added.length ? `${name(to)} stores ${added.map((e) => `payout ${e.id}`).join(", ")}.` : `${name(to)} already matches. This was a heartbeat.`;
  n = say(n, !removed.length, [name(lead.id), name(to)], text);
  if (removed.some((e) => fate(n, e.id) === "gone")) n = reach(n, "lose");
  if (onMost.length) n = reach(n, "old");
  return advance(n);
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "write": {
      if (s.leader === null || s.payouts >= 9) return s;
      const id = s.payouts + 1, lead = s.leader;
      const servers = s.servers.map((x) => (x.id === lead ? { ...x, log: [...x.log, { id, term: s.term }] } : x));
      const n = { ...s, payouts: id, servers, match: s.match.map((m, i) => (i === lead ? servers[lead].log.length : m)) };
      return say(n, true, ["client", name(lead)], `${name(lead)} writes payout ${id} to its own log. The client is still waiting.`);
    }
    case "send": return s.leader !== null && a.to !== s.leader && s.servers[a.to].up ? send(s, a.to) : s;
    case "sendAll": return s.leader === null ? s : s.servers.filter((x) => x.up && x.id !== s.leader).reduce((n, x) => send(n, x.id), s);
    case "crash": {
      if (!s.servers[a.id].up) return s;
      const n = { ...s, crashes: s.crashes + 1, servers: s.servers.map((x) => (x.id === a.id ? { ...x, up: false } : x)), leader: s.leader === a.id ? null : s.leader };
      return say(n, false, [name(a.id), "down"], `${name(a.id)} stops. Its log is still on its disk.${s.leader === a.id ? " There is no leader." : ""}`);
    }
    case "restart":
      if (s.servers[a.id].up) return s;
      return say({ ...s, servers: s.servers.map((x) => (x.id === a.id ? { ...x, up: true } : x)) }, true, [name(a.id), "up"], `${name(a.id)} is back as a follower, with the log it had.`);
    case "elect": {
      if (s.leader !== null || !s.servers[a.id].up) return s;
      const v = votes(s, a.id), term = s.term + 1;
      if (v.yes.length < MAJORITY) {
        const n = say({ ...s, term }, false, [name(a.id), `${v.yes.length} of 5`], v.no.length
          ? `${name(a.id)} gets ${v.yes.length} of 5 votes. ${v.no.map(name).join(", ")} refused, because their logs are more up to date.`
          : `${name(a.id)} gets ${v.yes.length} of 5 votes. Too few servers are up.`);
        return v.no.length ? reach(n, "refused") : n;
      }
      const n: State = { ...s, term, leader: a.id, elections: s.elections + 1, match: s.servers.map((x) => (x.id === a.id ? x.log.length : 0)) };
      return say(n, true, [name(a.id), `${v.yes.length} of 5`, "leader"], `${name(a.id)} leads term ${term}. From now on its log is the one that counts.`);
    }
  }
}

export interface Tally { told: number; open: number; gone: number; safe: boolean }
export function tally(s: State): Tally {
  const f = Array.from({ length: s.payouts }, (_, i) => fate(s, i + 1));
  const count = (x: Fate) => f.filter((y) => y === x).length;
  return { told: count("told"), open: count("open"), gone: count("gone"), safe: s.leader === null || s.committed.every((id, i) => s.servers[s.leader!].log[i]?.id === id) };
}
