// The last shift: a rota is almost full, and the only person for the open shift has no place left.
//
// After this, the reader can answer: when a plan is stuck, how do I find out whether it can still be
// completed, and what proves that it cannot?
//
// Shifts and people are two sides of a graph, and each person has room for some shifts. The chain
// search is one augmenting path of a maximum flow. It may take a shift away from somebody who is full
// and place it elsewhere. If no chain exists, the people that the search reached are the bottleneck:
// together they have less room than shifts that only they can take. That is a minimum cut.
// Plain state + a pure step function, so it can be tested without a browser.

export const SHIFTS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const PEOPLE = ["Ana", "Bo", "Cy", "Dee"] as const;
export const ROOM: readonly number[] = [2, 1, 2, 1];
const CAN: readonly (readonly number[])[] = [[0, 2], [0, 2], [2, 3], [2, 1], [3], [0]];
/** After the change, only Cy has the access that the Thursday shift needs. */
export const canOf = (thuOnlyCy: boolean): readonly (readonly number[])[] => (thuOnlyCy ? CAN.map((c, s) => (s === 3 ? [2] : c)) : CAN);

export type Prediction = "no" | "restart" | "chain";
export interface Link { shift: number; person: number; from: number | null }
export interface State {
  who: (number | null)[]; // the person for each shift
  picked: number | null; // the shift in the reader's hand
  strict: boolean;
  moves: number; // shifts that changed hands since the start
  note: string;
  chain: Link[] | null; // the last chain that was carried out
  stuck: { shifts: number[]; people: number[] } | null; // the proof that no chain exists
  prediction: Prediction | null;
  revealed: boolean;
}

/** First come, first served: every shift takes the first person with room. */
export function greedy(can: readonly (readonly number[])[]): (number | null)[] {
  const who: (number | null)[] = can.map(() => null);
  can.forEach((people, s) => { who[s] = people.find((p) => load(who, p) < ROOM[p]) ?? null; });
  return who;
}
export const load = (who: readonly (number | null)[], p: number) => who.filter((x) => x === p).length;

/** Breadth-first search for a shortest chain that gives the shift a person. */
export function findChain(can: readonly (readonly number[])[], who: readonly (number | null)[], shift: number): { chain: Link[] } | { shifts: number[]; people: number[] } {
  const via = new Map<number, number>(); // person -> the shift that asked
  const queue = [shift], shifts = new Set([shift]);
  for (const s of queue) {
    for (const p of can[s]) {
      if (via.has(p)) continue;
      via.set(p, s);
      if (load(who, p) < ROOM[p]) {
        const chain: Link[] = [];
        for (let at: number | null = p; at !== null;) {
          const asked: number = via.get(at)!;
          chain.unshift({ shift: asked, person: at, from: who[asked] });
          at = asked === shift ? null : who[asked];
        }
        return { chain };
      }
      who.forEach((x, held) => { if (x === p && !shifts.has(held)) { shifts.add(held); queue.push(held); } });
    }
  }
  return { shifts: [...shifts].sort((a, b) => a - b), people: [...via.keys()].sort((a, b) => a - b) };
}

const START = "Everybody was placed in the order of the week. Saturday is open. Click a shift, then a person.";
export const init = (): State => ({ who: greedy(CAN), picked: null, strict: false, moves: 0, note: START, chain: null, stuck: null, prediction: null, revealed: false });
export type Action =
  | { type: "predict"; value: Prediction }
  | { type: "shift"; s: number }
  | { type: "person"; p: number }
  | { type: "chain" }
  | { type: "strict" }
  | { type: "reset" };

export const openShifts = (s: Pick<State, "who">) => s.who.flatMap((p, i) => (p === null ? [i] : []));

export function step(s: State, a: Action): State {
  const can = canOf(s.strict);
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "shift": {
      const held = s.who[a.s];
      if (held === null) return { ...s, picked: a.s, note: `${SHIFTS[a.s]} can go to ${names(can[a.s])}.` };
      return { ...s, picked: a.s, chain: null, stuck: null, who: s.who.map((p, i) => (i === a.s ? null : p)), note: `You took ${SHIFTS[a.s]} from ${PEOPLE[held]}. It can go to ${names(can[a.s])}.` };
    }
    case "person": {
      if (s.picked === null) return { ...s, note: "Click a shift first." };
      if (!can[s.picked].includes(a.p)) return { ...s, note: `${PEOPLE[a.p]} cannot take ${SHIFTS[s.picked]}.` };
      if (load(s.who, a.p) >= ROOM[a.p]) return { ...s, note: `${PEOPLE[a.p]} has no room left. Take a shift away first.` };
      const who = s.who.map((p, i) => (i === s.picked ? a.p : p)), done = who.every((p) => p !== null);
      return { ...s, who, picked: null, chain: null, stuck: null, moves: s.moves + 1, revealed: s.revealed || done, note: done ? "Every shift has somebody." : `${SHIFTS[s.picked]} goes to ${PEOPLE[a.p]}.` };
    }
    case "chain": {
      const open = openShifts(s)[0];
      if (open === undefined) return { ...s, note: "Nothing is open." };
      const found = findChain(can, s.who, open);
      if (!("chain" in found)) return { ...s, picked: null, chain: null, stuck: found, revealed: true, note: "No chain leads to free room." };
      const who = [...s.who];
      for (const l of found.chain) who[l.shift] = l.person;
      return { ...s, who, picked: null, chain: found.chain, stuck: null, moves: s.moves + found.chain.length, revealed: true, note: tell(found.chain) };
    }
    case "strict": { // start again from the first-come plan under the new rule
      const strict = !s.strict;
      return { ...init(), prediction: s.prediction, revealed: s.revealed, strict, who: greedy(canOf(strict)), note: strict ? "Thursday now needs access that only Cy has. The week was filled again in order." : START };
    }
    case "reset": return init();
  }
}

export const names = (people: readonly number[]) => {
  const n = people.map((p) => PEOPLE[p]);
  return n.length < 2 ? n[0] ?? "nobody" : `${n.slice(0, -1).join(", ")} or ${n[n.length - 1]}`;
};
export const tell = (chain: readonly Link[]) => chain.map((l) => (l.from === null ? `${SHIFTS[l.shift]} goes to ${PEOPLE[l.person]}` : `${SHIFTS[l.shift]} moves from ${PEOPLE[l.from]} to ${PEOPLE[l.person]}`)).join(", ") + ".";
const list = (n: string[]) => (n.length < 2 ? n.join("") : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`);

export function summary(s: State): string {
  if (s.stuck) {
    const room = s.stuck.people.reduce((r, p) => r + ROOM[p], 0);
    return `${s.stuck.shifts.length} shifts, ${list(s.stuck.shifts.map((x) => SHIFTS[x]))}, can go only to ${list(s.stuck.people.map((p) => PEOPLE[p]))}. Together these people have room for ${room}. No plan can fill all of them, so you can stop searching. The failed search tells you where more room would help.`;
  }
  if (!openShifts(s).length) {
    return s.chain && s.chain.length > 1
      ? `The plan looked stuck, because the only person for ${SHIFTS[s.chain[0].shift]} was full. A chain of ${s.chain.length} changes filled it, and nobody lost a place. An earlier choice may be taken back, as long as the shift that loses its person finds another one.`
      : `You filled the week with ${s.moves} ${s.moves === 1 ? "change" : "changes"}. Each shift that you took away found another person. The algorithm does the same thing and follows every possible chain. Now let only Cy take Thursday.`;
  }
  return "";
}
