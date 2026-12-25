// Two failover tools try to name one primary database on five servers. The reader carries the
// messages: picks the servers that can be reached, and lets a tool ask or propose.
//
// After this, the reader can answer: how does a later round learn what an earlier one may have
// decided? (Any two majorities share a server. That server reports what it accepted, and the
// later round has to go on with it. Without that rule, two majorities can decide two values.)
//
// This is single-decree Paxos. ask = prepare/promise, propose = accept/accepted. Tool A uses odd
// rounds and wants db-1, tool B uses even rounds and wants db-2. A tool knows only what the
// servers tell it: a refusal carries the round that caused it. Pure state + step.

export const N = 5, MAJORITY = 3;
export type Tool = "A" | "B";
export const TOOLS: Tool[] = ["A", "B"];
export const WISH: Record<Tool, string> = { A: "db-1", B: "db-2" };

export interface Proposal { round: number; value: string }
export interface Server { promised: number; accepted: Proposal | null }
export interface ToolState {
  round: number;            // the current attempt, 0 before the first
  heard: number;            // the highest round it knows of
  promises: number[];       // servers that answered in this round
  reported: Proposal | null; // the newest proposal among those answers
  value: string | null;     // what it may propose, once a majority has answered
  proposed: boolean;
}
export interface Entry { id: number; ok: boolean; text: string; path: string[] }
export type Goal = "decide" | "adopt" | "lost" | "duel" | "split";
export interface State {
  servers: Server[]; tools: Record<Tool, ToolState>;
  picked: boolean[]; rule: boolean;
  votes: Record<number, { value: string; by: number[] }>; // who accepted in each round, ever
  decided: Proposal[];      // rounds that reached a majority, in that order
  blocked: number; asks: number; log: Entry[]; done: Goal[];
}
export type Action =
  | { type: "pick"; server: number }
  | { type: "ask"; tool: Tool }
  | { type: "propose"; tool: Tool }
  | { type: "rule" }
  | { type: "reset" };

export const init = (): State => ({
  servers: Array.from({ length: N }, () => ({ promised: 0, accepted: null })),
  tools: { A: blank(), B: blank() },
  picked: [true, true, true, false, false], rule: true, votes: {}, decided: [], blocked: 0, asks: 0, log: [], done: [],
});
const blank = (): ToolState => ({ round: 0, heard: 0, promises: [], reported: null, value: null, proposed: false });
const newer = (a: Proposal | null, b: Proposal | null) => (!a || (b && b.round > a.round) ? b : a);

export const pickedIds = (s: State) => s.picked.flatMap((p, i) => (p ? [i] : []));
export const canPropose = (s: State, t: Tool) => s.tools[t].value !== null && pickedIds(s).length > 0;
const list = (ids: number[]) => ids.map((i) => i + 1).join(", ").replace(/, (\d)$/, " and $1");

/** The smallest number of this tool's own that is above all it has used or heard of. */
export function nextRound(s: State, t: Tool): number {
  const over = Math.max(s.tools[t].round, s.tools[t].heard) + 1;
  return over % 2 === (t === "A" ? 1 : 0) ? over : over + 1;
}

/** All groups of three servers. */
export const GROUPS: number[][] = (() => {
  const out: number[][] = [];
  for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) for (let c = b + 1; c < N; c++) out.push([a, b, c]);
  return out;
})();

/** For each group of three: the proposal that a new round would hear about, or null. */
export const forecast = (s: State): (Proposal | null)[] =>
  GROUPS.map((g) => g.reduce<Proposal | null>((best, i) => newer(best, s.servers[i].accepted), null));

function note(s: State, ok: boolean, text: string, path: string[], goals: Goal[]): State {
  const done = new Set([...s.done, ...goals]);
  return { ...s, log: [{ id: (s.log[0]?.id ?? 0) + 1, ok, text, path }, ...s.log].slice(0, 12), done: [...done] };
}

function ask(s: State, t: Tool): State {
  const to = pickedIds(s);
  if (!to.length) return s;
  const round = nextRound(s, t);
  const yes = to.filter((i) => s.servers[i].promised < round), no = to.filter((i) => !yes.includes(i));
  const reported = yes.reduce<Proposal | null>((best, i) => newer(best, s.servers[i].accepted), null);
  const heard = Math.max(round, ...no.map((i) => s.servers[i].promised));
  const enough = yes.length >= MAJORITY;
  const value = !enough ? null : s.rule && reported ? reported.value : WISH[t];
  const servers = s.servers.map((x, i) => (yes.includes(i) ? { ...x, promised: round } : x));
  const next: State = { ...s, servers, asks: s.asks + 1, tools: { ...s.tools, [t]: { round, heard, promises: yes, reported, value, proposed: false } } };
  const text = !enough
    ? `Round ${round}: ${yes.length ? `server${yes.length > 1 ? "s" : ""} ${list(yes)} answered` : "nobody answered"}${no.length ? `, and ${list(no)} refused because of a newer round` : ""}. That is no majority, so tool ${t} cannot propose.`
    : !reported ? `Round ${round}: ${list(yes)} promised, and none had accepted anything. Tool ${t} is free to propose ${WISH[t]}.`
      : s.rule ? `Round ${round}: ${list(yes)} promised. The newest report is ${reported.value} from round ${reported.round}, so tool ${t} must propose ${reported.value}.`
        : `Round ${round}: ${list(yes)} promised and reported ${reported.value}. Tool ${t} ignores that and will propose ${WISH[t]}.`;
  return note(next, enough, text, [`tool ${t}`, "ask", `${yes.length} of ${N}`], []);
}

function propose(s: State, t: Tool): State {
  const me = s.tools[t], to = pickedIds(s);
  if (me.value === null || !to.length) return s;
  const p: Proposal = { round: me.round, value: me.value };
  const yes = to.filter((i) => s.servers[i].promised <= p.round), no = to.filter((i) => !yes.includes(i));
  const servers = s.servers.map((x, i) => (yes.includes(i) ? { promised: p.round, accepted: p } : x));
  const by = [...new Set([...(s.votes[p.round]?.by ?? []), ...yes])].sort((a, b) => a - b);
  const votes = by.length ? { ...s.votes, [p.round]: { value: p.value, by } } : s.votes;
  const won = by.length >= MAJORITY, first = won && !s.decided.some((d) => d.round === p.round);
  const decided = first ? [...s.decided, p] : s.decided;
  const blocked = no.length >= MAJORITY || (no.length > 0 && !won) ? s.blocked + 1 : s.blocked;
  const goals: Goal[] = [];
  if (won) goals.push("decide");
  if (won && p.value !== WISH[t]) goals.push("adopt");
  const values = new Set(decided.map((d) => d.value));
  if (values.size > 1) goals.push("split");
  if (values.size === 1 && s.rule && Object.values(votes).some((v) => v.by.length < MAJORITY && !values.has(v.value))) goals.push("lost");
  if (blocked >= 2 && !decided.length) goals.push("duel");
  const heard = Math.max(me.heard, ...no.map((i) => s.servers[i].promised));
  const next: State = { ...s, servers, votes, decided, blocked, tools: { ...s.tools, [t]: { ...me, heard, proposed: true } } };
  const refused = no.length ? ` ${list(no)} refused, because a newer round has asked.` : "";
  const text = won
    ? `${p.value} is on ${by.length} servers in round ${p.round}. It is decided.${values.size > 1 ? " Another database was decided before. There are two primaries now." : ""}${refused}`
    : yes.length ? `${list(yes)} accepted ${p.value} in round ${p.round}. ${by.length} of ${N} is no majority, so nothing is decided.${refused}` : `Nobody accepted ${p.value}.${refused}`;
  return note(next, won && values.size === 1, text, [`tool ${t}`, "propose", `${by.length} of ${N}`], goals);
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "pick": return { ...s, picked: s.picked.map((p, i) => (i === a.server ? !p : p)) };
    case "ask": return ask(s, a.tool);
    case "propose": return propose(s, a.tool);
    case "rule": return { ...init(), picked: s.picked, rule: !s.rule, done: s.done };
    case "reset": return init();
  }
}
