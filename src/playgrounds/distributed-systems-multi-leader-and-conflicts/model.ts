// Purpose. After this, the reader can answer: "Two regions both accepted a write to one account.
// What happens to each save when they meet again, and which rule should each field have?" Every
// save was confirmed to a customer. The same saves run through two designs: the newest whole
// record wins, and the reader's own rule per field. A save is kept if the final account contains it.

export type Region = "EU" | "US";
export type Field = "credit" | "flags" | "address";
export type Rule = "newest" | "combine" | "both";
export const REGIONS: Region[] = ["EU", "US"];
export const FIELDS: Field[] = ["credit", "flags", "address"];
export const START_CREDIT = 100, SPEND = 40;
/** seconds between two events, and how far the US clock is behind when it is wrong */
export const TICK = 2, SKEW = 5;
export const MAX_EVENTS = 24;

export type Event =
  | { type: "write"; region: Region; field: Field }
  | { type: "link" }
  | { type: "skew" }
  | { type: "pick"; field: Field; region: Region };
export interface State { events: Event[]; rules: Record<Field, Rule> }
export type Action = Event | { type: "rule"; field: Field; rule: Rule } | { type: "story" } | { type: "clear" } | { type: "reset" };

export interface Values { credit: number; flags: string[]; address: string }
/** A whole account under "the newest record wins". */
export interface Rec { values: Values; stamp: number; by: Region; has: number[] }
/** One field under the reader's rules. `rival` is a second version waiting for a person. */
export interface Cell { value: Values[Field]; stamp: number; by: Region; has: number[]; rival?: Cell }
type Cells = Record<Field, Cell>;
export type Status = "kept" | "lost" | "local" | "asks";
export interface Write { id: number; region: Region; field: Field; text: string; stamp: number; naive: Status; mine: Status }
export interface Result {
  linked: boolean;
  skewed: boolean;
  naive: Record<Region, Rec>;
  mine: Record<Region, Cells>;
  writes: Write[];
  /** how often a person was asked to choose */
  questions: number;
  /** times the link came back with saves made on both sides */
  meetings: number;
}

const FLAGS: Record<Region, string[]> = { EU: ["e-invoice", "key account"], US: ["tax exempt", "call first"] };
const STREETS: Record<Region, string[]> = { EU: ["12 Harbour St", "14 Harbour St"], US: ["40 Mill Rd", "42 Mill Rd"] };
const newer = <T extends { stamp: number; by: Region }>(a: T, b: T): T => (a.stamp !== b.stamp ? (a.stamp > b.stamp ? a : b) : a.by > b.by ? a : b);
const join = (a: number[], b: number[]) => [...new Set([...a, ...b])].sort((x, y) => x - y);

function change(field: Field, region: Region, old: Values[Field], nth: number): { value: Values[Field]; text: string } {
  if (field === "credit") return { value: (old as number) - SPEND, text: `spend €${SPEND} credit` };
  if (field === "address") { const a = STREETS[region][nth % 2]; return { value: a, text: `address: ${a}` }; }
  const flag = FLAGS[region][nth % 2];
  return { value: [...new Set([...(old as string[]), flag])], text: `flag: ${flag}` };
}

function mergeCell(field: Field, rule: Rule, a: Cell, b: Cell, base: Cell): { cell: Cell; asked: boolean } {
  if (rule === "newest") return { cell: newer(a, b), asked: false };
  const aNew = a.has.some((id) => !base.has.includes(id)), bNew = b.has.some((id) => !base.has.includes(id));
  if (!bNew) return { cell: a, asked: false };
  if (!aNew) return { cell: b, asked: false };
  const has = join(a.has, b.has), top = newer(a, b);
  if (rule === "combine" && field === "credit")
    return { cell: { value: (a.value as number) + (b.value as number) - (base.value as number), stamp: top.stamp, by: top.by, has }, asked: false };
  if (rule === "combine" && field === "flags")
    return { cell: { value: [...new Set([...(a.value as string[]), ...(b.value as string[])])], stamp: top.stamp, by: top.by, has }, asked: false };
  return { cell: { ...a, rival: b }, asked: true };
}

export function replay({ events, rules }: State): Result {
  const values: Values = { credit: START_CREDIT, flags: [], address: "1 Old Lane" };
  const rec: Rec = { values, stamp: -100, by: "EU", has: [] };
  const cells = Object.fromEntries(FIELDS.map((f) => [f, { value: values[f], stamp: -100, by: "EU", has: [] }])) as unknown as Cells;
  const naive: Record<Region, Rec> = { EU: rec, US: rec };
  const mine: Record<Region, Cells> = { EU: cells, US: cells };
  let linked = true, skewed = false, base = cells, questions = 0, meetings = 0;
  const writes: Write[] = [];

  events.forEach((e, i) => {
    const now = (i + 1) * TICK;
    if (e.type === "skew") skewed = !skewed;
    if (e.type === "write") {
      const { region: r, field: f } = e, other: Region = r === "EU" ? "US" : "EU";
      const id = writes.length;
      const nth = writes.filter((w) => w.region === r && w.field === f).length;
      const stamp = now - (r === "US" && skewed ? SKEW : 0);
      // Design 1: the record with the newest timestamp replaces the whole other record.
      const mineOld = naive[r], c = change(f, r, mineOld.values[f], nth);
      if (stamp > mineOld.stamp) {
        naive[r] = { values: { ...mineOld.values, [f]: c.value }, stamp, by: r, has: [...mineOld.has, id] };
        if (linked) naive[other] = naive[r];
      }
      // Design 2: the reader's rule for this field.
      let old = mine[r][f];
      if (old.rival) { const own = old.by === r ? old : old.rival; old = { ...own, rival: undefined, has: join(old.has, old.rival.has) }; }
      if (rules[f] !== "newest" || stamp > old.stamp) {
        const cell: Cell = { value: change(f, r, old.value, nth).value, stamp: Math.max(stamp, old.stamp), by: r, has: [...old.has, id] };
        mine[r] = { ...mine[r], [f]: cell };
        if (linked) mine[other] = { ...mine[other], [f]: cell };
      }
      writes.push({ id, region: r, field: f, text: c.text, stamp, naive: "local", mine: "local" });
    }
    if (e.type === "link") {
      if (linked) base = mine.EU;
      else {
        const both = REGIONS.every((r) => FIELDS.some((f) => mine[r][f].has.some((id) => !base[f].has.includes(id))));
        if (both) meetings++;
        naive.EU = naive.US = newer(naive.EU, naive.US);
        const merged = { ...mine.EU };
        for (const f of FIELDS) {
          const m = mergeCell(f, rules[f], mine.EU[f], mine.US[f], base[f]);
          merged[f] = m.cell;
          if (m.asked) questions++;
        }
        mine.EU = mine.US = merged;
      }
      linked = !linked;
    }
    if (e.type === "pick") {
      for (const r of REGIONS) {
        const cell = mine[r][e.field];
        if (!cell.rival) continue;
        const chosen = cell.by === e.region ? cell : cell.rival;
        mine[r] = { ...mine[r], [e.field]: { ...chosen, rival: undefined, stamp: Math.max(cell.stamp, cell.rival.stamp), has: join(cell.has, cell.rival.has) } };
      }
    }
  });

  for (const w of writes) {
    const other: Region = w.region === "EU" ? "US" : "EU";
    const inHere = (has: number[]) => has.includes(w.id);
    w.naive = !inHere(naive[w.region].has) ? "lost" : inHere(naive[other].has) ? "kept" : "local";
    const here = mine[w.region][w.field], there = mine[other][w.field];
    if (here.rival) w.mine = inHere(here.has) && inHere(here.rival.has) ? "kept" : inHere(here.has) || inHere(here.rival.has) ? "asks" : "lost";
    else w.mine = !inHere(here.has) ? "lost" : inHere(there.has) || inHere(there.rival?.has ?? []) ? "kept" : "local";
  }
  return { linked, skewed, naive, mine, writes, questions, meetings };
}

export const init = (): State => ({ events: [], rules: { credit: "newest", flags: "newest", address: "newest" } });

/** Can this save be made now? Each region checks only its own copy, as a real one would. */
export function canWrite(s: State, r: Result, region: Region, field: Field): boolean {
  if (s.events.length >= MAX_EVENTS) return false;
  const cell = r.mine[region][field];
  if (cell.rival) return false;
  return field !== "credit" || ((cell.value as number) >= SPEND && r.naive[region].values.credit >= SPEND);
}

export const STORY: Event[] = [{ type: "link" }, { type: "write", region: "EU", field: "address" }, { type: "write", region: "US", field: "credit" }, { type: "link" }];

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "clear": return { ...s, events: [] };
    case "story": return { ...s, events: STORY };
    case "rule": return a.field === "address" && a.rule === "combine" ? s : { ...s, rules: { ...s.rules, [a.field]: a.rule } };
    case "write": return canWrite(s, replay(s), a.region, a.field) ? { ...s, events: [...s.events, a] } : s;
    default: return s.events.length >= MAX_EVENTS + 4 ? s : { ...s, events: [...s.events, a] };
  }
}

export const count = (r: Result, design: "naive" | "mine", status: Status) => r.writes.filter((w) => w[design] === status).length;
