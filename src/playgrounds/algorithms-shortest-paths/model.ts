// Settle the next one: route a transfer over the cheapest chain of banks, closing one at a time.
//
// After this, the reader can answer: why may Dijkstra's algorithm close the cheapest open bank for
// good, which condition is that promise built on, and what do you run when a link has a negative
// fee?
//
// The reader picks the open bank to settle. A settled bank keeps its cost, whatever turns up later.
// Bellman-Ford runs on the same network beside it and settles nothing.
// Plain state + a pure step function, so it can be tested without a browser.

export interface Bank { id: string; x: number; y: number }
export const BANKS: readonly Bank[] = [
  { id: "treasury", x: 50, y: 7 },
  { id: "hub", x: 20, y: 36 },
  { id: "partner", x: 58, y: 36 },
  { id: "local", x: 13, y: 68 },
  { id: "wire", x: 88, y: 46 },
  { id: "payee", x: 50, y: 93 },
];
export const START = "treasury", GOAL = "payee";
export type Fee = "2" | "-1" | "-5" | "-8"; // cents on the link from partner to hub
export interface Link { from: string; to: string; fee: number }
export const links = (fee: Fee): Link[] => [
  { from: "local", to: "payee", fee: 4 },
  { from: "hub", to: "payee", fee: 9 },
  { from: "hub", to: "local", fee: 3 },
  { from: "wire", to: "payee", fee: 3 },
  { from: "partner", to: "hub", fee: Number(fee) },
  { from: "hub", to: "partner", fee: 7 },
  { from: "treasury", to: "wire", fee: 9 },
  { from: "treasury", to: "partner", fee: 6 },
  { from: "treasury", to: "hub", fee: 4 },
];

export type Costs = Record<string, number>;
export type Prediction = "never" | "negative" | "often";
export interface Broken { bank: string; kept: number; via: string; offered: number }
export interface State {
  fee: Fee;
  cost: Costs; // the cheapest route found so far; a missing bank has not been reached
  settled: string[];
  skipped: number; // times the reader settled a bank while a cheaper one was open
  broken: Broken[]; // cheaper routes that came too late
  rounds: Costs[]; // Bellman-Ford after each round over all links
  note: string;
  prediction: Prediction | null;
  revealed: boolean;
}
const fresh = () => ({
  cost: { [START]: 0 } as Costs, settled: [] as string[], skipped: 0, broken: [] as Broken[], rounds: [] as Costs[],
  note: "Settle the treasury to see where its links lead.",
});
export const init = (): State => ({ fee: "2", ...fresh(), prediction: null, revealed: false });

export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "settle"; id: string }
  | { type: "cheapest" }
  | { type: "finish" }
  | { type: "round" } // one Bellman-Ford round
  | { type: "fee"; fee: Fee }
  | { type: "restart" }
  | { type: "reset" };

export const cents = (n: number) => (n < 0 ? `−${-n}¢` : `${n}¢`);
export const open = (s: State) => Object.keys(s.cost).filter((b) => !s.settled.includes(b)).sort((a, b) => s.cost[a] - s.cost[b]);
export const done = (s: State) => open(s).length === 0;

/** Relax every link once, in the order of the list. */
function round(cost: Costs, fee: Fee): Costs {
  const c = { ...cost };
  for (const l of links(fee)) if (c[l.from] !== undefined && c[l.from] + l.fee < (c[l.to] ?? Infinity)) c[l.to] = c[l.from] + l.fee;
  return c;
}
const same = (a: Costs, b: Costs) => BANKS.every((x) => a[x.id] === b[x.id]);
/** Without a loop that pays, banks − 1 rounds are always enough. */
export const ENOUGH = BANKS.length - 1;
export const bellmanFord = (s: State): "idle" | "running" | "stable" | "loop" => {
  const r = s.rounds;
  if (!r.length) return "idle";
  if (r.length > ENOUGH && !same(r.at(-1)!, r.at(-2)!)) return "loop";
  return r.length > 1 && same(r.at(-1)!, r.at(-2)!) ? "stable" : "running";
};
/** The true cheapest costs, or null when a loop pays more on every turn. */
export function truth(fee: Fee): Costs | null {
  let c: Costs = { [START]: 0 };
  for (let i = 0; i < ENOUGH; i++) c = round(c, fee);
  return same(c, round(c, fee)) ? c : null;
}
export function wrongOnes(s: State): { bank: string; has: number; real: number }[] {
  const t = truth(s.fee);
  return t ? s.settled.filter((b) => s.cost[b] !== t[b]).map((b) => ({ bank: b, has: s.cost[b], real: t[b] })) : [];
}
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

function settle(s: State, id: string): State {
  const o = open(s);
  if (!o.includes(id)) return s;
  const cheaper = s.cost[o[0]] < s.cost[id], cost = { ...s.cost }, broken = [...s.broken], better: string[] = [], late: string[] = [];
  for (const l of links(s.fee)) {
    if (l.from !== id) continue;
    const offer = s.cost[id] + l.fee, has = cost[l.to];
    if (has !== undefined && offer >= has) continue;
    if (s.settled.includes(l.to)) {
      broken.push({ bank: l.to, kept: has, via: id, offered: offer });
      late.push(`${l.to} could be reached for ${cents(offer)} through ${id}, but you settled it at ${cents(has)}. Too late.`);
    } else { cost[l.to] = offer; better.push(`${l.to} ${cents(offer)}`); }
  }
  const t: State = { ...s, cost, broken, settled: [...s.settled, id], skipped: s.skipped + (cheaper ? 1 : 0) };
  const end = done(t);
  return {
    ...t, revealed: s.revealed || (end && t.fee !== "2") || late.length > 0,
    note: [`Settled ${id} at ${cents(s.cost[id])}.`, better.length ? `New cheapest offers: ${better.join(", ")}.` : late.length ? "" : "Its links offer nothing cheaper.", ...late, end ? "Every bank is settled." : ""].filter(Boolean).join(" "),
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "settle": return settle(s, a.id);
    case "cheapest": return done(s) ? s : settle(s, open(s)[0]);
    case "finish": {
      let t = s;
      while (!done(t)) t = step(t, { type: "cheapest" });
      return t;
    }
    case "round": {
      const now = bellmanFord(s);
      return now === "stable" || now === "loop" ? s : { ...s, rounds: [...s.rounds, round(s.rounds.at(-1) ?? { [START]: 0 }, s.fee)] };
    }
    case "fee": return { ...s, ...fresh(), fee: a.fee };
    case "restart": return { ...s, ...fresh() };
    case "reset": return init();
  }
}

/** The closing sentence, from the reader's own choices. */
export function summary(s: State): string {
  if (!done(s)) return "";
  const pay = s.cost[GOAL], t = truth(s.fee), bad = wrongOnes(s);
  if (!t) return `You settled every bank and quote ${cents(pay)} for the transfer. No quote for a bank behind the loop is right. The loop hub → partner → hub costs ${cents(7 + Number(s.fee))} per turn, so every turn makes the route cheaper and there is no cheapest one. Bellman-Ford notices, because round ${ENOUGH + 1} still improves something.`;
  if (bad.length) {
    const b = s.broken[0], quote = pay === t[GOAL] ? `The transfer itself is still quoted right, at ${cents(pay)}.` : `You quote ${cents(pay)} for a transfer that can go for ${cents(t[GOAL])}.`;
    const why = s.skipped
      ? `You settled a bank while a cheaper one was open ${s.skipped === 1 ? "once" : `${s.skipped} times`}, and a cheaper route to ${b.bank} came through ${b.via} afterwards.`
      : `You always settled the cheapest open bank, and ${b.bank} was still wrong. Its cheaper route ran through ${b.via}, which cost more at the time and then gave money back.`;
    return `${why} ${bad.length} of ${BANKS.length} banks have the wrong cost: ${list(bad.map((x) => x.bank))}. ${quote}${s.skipped ? "" : " One negative link is enough to break the promise."}`;
  }
  if (Number(s.fee) < 0) return `Every cost came out right, with a fee of ${cents(Number(s.fee))} in the network. ${s.skipped ? "You went out of order, and that happened to suit this network." : "The rebate was too small to matter."} No rule promised it. With a negative link, run Bellman-Ford.`;
  if (s.skipped) return `You settled a bank while a cheaper one was open, and every cost still came out right. That was luck with this network. The cheapest open bank is the only one that is safe every time.`;
  return `You settled ${BANKS.length} banks, always the cheapest open one, and all ${BANKS.length} costs are right. The transfer costs ${cents(pay)}. Any other route to a bank runs through one that already costs at least as much, and no link gives money back.`;
}
