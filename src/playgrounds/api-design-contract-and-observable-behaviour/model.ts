// After this, the reader can answer: why did a change that broke no promise still break
// customers, and what could I have done on the first day to stay free?
export type Detail = "sort" | "errorText" | "idLength" | "emptyField" | "fieldOrder" | "latency";
/** What was done about the detail at launch. */
export type Launch = "silent" | "promise" | "vary";

export const DETAILS: { id: Detail; name: string; before: string; after: string; uses: (i: number) => boolean; how: string; canVary: boolean }[] = [
  { id: "sort", name: "Default sort", before: "newest first", after: "by index", uses: (i) => i % 3 === 1, how: "takes the first row as the latest order", canVary: true },
  { id: "errorText", name: "Error text", before: "card declined", after: "payment refused", uses: (i) => i % 7 === 2, how: "searches the text for \"declined\"", canVary: true },
  { id: "idLength", name: "Length of ids", before: "12 characters", after: "20 characters", uses: (i) => i % 8 === 3, how: "stores ids in a 12-character column", canVary: true },
  { id: "emptyField", name: "Empty note", before: "field left out", after: "note: null", uses: (i) => i % 10 === 5, how: "tests only whether the key is there, then calls note.trim()", canVary: false },
  { id: "fieldOrder", name: "Order of fields", before: "id is first", after: "a to z", uses: (i) => i % 25 === 8, how: "cuts the id out of the raw text at a fixed place", canVary: true },
  { id: "latency", name: "Response time", before: "20 ms", after: "60 ms", uses: (i) => i % 25 === 11, how: "makes 500 calls inside one web request", canVary: false },
];
export const TOTAL = 50;

export interface State {
  clients: number;
  launch: Record<Detail, Launch>;
  changed: Record<Detail, boolean>;
  picked: number | null;
  prediction: string | null;
}
export type Action =
  | { type: "predict"; value: string }
  | { type: "clients"; n: number }
  | { type: "launch"; id: Detail; value: Launch }
  | { type: "change"; id: Detail }
  | { type: "changeAll" }
  | { type: "pick"; client: number }
  | { type: "reset" };

const each = <T,>(v: T) => Object.fromEntries(DETAILS.map((d) => [d.id, v])) as Record<Detail, T>;
export const init = (): State => ({ clients: TOTAL, launch: each<Launch>("silent"), changed: each(false), picked: null, prediction: null });

/** Details whose change this client (1..50) does not survive. */
export function brokenBy(s: State, client: number): Detail[] {
  if (client > s.clients) return [];
  return DETAILS.filter((d) => s.changed[d.id] && s.launch[d.id] === "silent" && d.uses(client)).map((d) => d.id);
}
/** How many of the current clients use a detail, if nothing was done about it at launch. */
export const users = (s: State, id: Detail): number => {
  if (s.launch[id] === "vary") return 0;
  const d = DETAILS.find((x) => x.id === id)!;
  return Array.from({ length: s.clients }, (_, i) => i + 1).filter(d.uses).length;
};
export function result(s: State) {
  const broken = Array.from({ length: s.clients }, (_, i) => i + 1).filter((c) => brokenBy(s, c).length > 0);
  const changes = DETAILS.filter((d) => s.changed[d.id]);
  return {
    broken,
    changes: changes.length,
    refused: changes.filter((d) => s.launch[d.id] === "promise").length,
    free: changes.filter((d) => s.launch[d.id] === "vary").length,
    revealed: changes.length === DETAILS.length,
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "clients": return { ...s, clients: Math.min(TOTAL, Math.max(1, Math.round(a.n))), picked: null };
    case "launch": {
      if (a.value === "vary" && !DETAILS.find((d) => d.id === a.id)!.canVary) return s;
      return { ...s, launch: { ...s.launch, [a.id]: a.value }, picked: null };
    }
    case "change": return { ...s, changed: { ...s.changed, [a.id]: !s.changed[a.id] }, picked: null };
    case "changeAll": return { ...s, changed: each(true), picked: null };
    case "pick": return { ...s, picked: a.client };
    case "reset": return init();
  }
}
