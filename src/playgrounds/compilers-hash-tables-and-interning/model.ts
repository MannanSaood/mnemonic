// Interning playground: four strings with the same text, a table they may or may not go through,
// and lookups that compare by text or by address.
//
// Purpose. After this, the reader can answer: "When may a runtime compare two names by address?"
// When both came out of the same table. Then a lookup reads no letters. A string that got past
// the table looks like another name, and nothing reports it.
//
// Addresses are handed out by the model: an interned string gets the address of the first copy.
// Cost counts letters: comparing two equal texts reads the text once, interning hashes it (once)
// and compares it with the stored copy if there is one (once more).

export const TEXT = "total_eur";
export type Sid = "col" | "use1" | "use2" | "built";
export const STRINGS: { id: Sid; where: string; code: string }[] = [
  { id: "col", where: "column name from the query", code: "total_eur" },
  { id: "use1", where: "template, line 1", code: "{{total_eur}}" },
  { id: "use2", where: "template, line 5", code: "{{total_eur}}" },
  { id: "built", where: "put together while rendering", code: '"total_" + "eur"' },
];
export const LOOKUPS = ["use1", "use2", "built"] as const;
export type Compare = "text" | "address";
export type Rows = 1 | 100 | 10000;
export interface Setup { interned: Record<Sid, boolean>; compare: Compare; once: boolean; rows: Rows }

/** The address of every string object. */
export function addresses(interned: Record<Sid, boolean>): Record<Sid, number> {
  const out = {} as Record<Sid, number>;
  let shared: number | null = null;
  STRINGS.forEach(({ id }, i) => {
    const own = 0x3a10 + i * 0x40;
    if (interned[id]) shared ??= own;
    out[id] = interned[id] ? shared! : own;
  });
  return out;
}

export interface Result { found: Record<(typeof LOOKUPS)[number], boolean>; letters: number; interning: number; comparing: number }
export function render(s: Setup): Result {
  const at = addresses(s.interned), n = TEXT.length;
  const found = Object.fromEntries(LOOKUPS.map((l) => [l, s.compare === "text" || at[l] === at.col])) as Result["found"];
  let interning = 0, first = true;
  for (const { id } of STRINGS) {
    if (!s.interned[id]) continue;
    const times = id === "built" && !s.once ? s.rows : 1;
    interning += times * 2 * n - (first ? n : 0); // the first copy has nothing to be compared with
    first = false;
  }
  const comparing = s.compare === "text" ? LOOKUPS.length * s.rows * n : 0;
  return { found, interning, comparing, letters: interning + comparing };
}
export const allFound = (r: Result) => LOOKUPS.every((l) => r.found[l]);

export type GoalId = "miss" | "all" | "cheap" | "loss";
export const GOALS: { id: GoalId; text: string }[] = [
  { id: "miss", text: "Compare by address and lose a value that is there." },
  { id: "all", text: "Compare by address and find all three values." },
  { id: "cheap", text: "Render 10,000 rows, all correct, with fewer than 100 letters read." },
  { id: "loss", text: "Find a number of rows where interning reads more than comparing the text would." },
];
export interface State extends Setup { ran: Result | null; goals: Record<GoalId, boolean>; best: number | null }
export type Action = { type: "intern"; id: Sid } | { type: "compare"; compare: Compare } | { type: "once" } | { type: "rows"; rows: Rows } | { type: "render" } | { type: "reset" };
export const init = (): State => ({
  interned: { col: false, use1: false, use2: false, built: false }, compare: "text", once: false, rows: 100,
  ran: null, goals: { miss: false, all: false, cheap: false, loss: false }, best: null,
});

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "intern": return { ...s, interned: { ...s.interned, [a.id]: !s.interned[a.id] }, ran: null };
    case "compare": return { ...s, compare: a.compare, ran: null };
    case "once": return { ...s, once: !s.once, ran: null };
    case "rows": return { ...s, rows: a.rows, ran: null };
    case "reset": return init();
    case "render": {
      const ran = render(s), ok = allFound(ran), goals = { ...s.goals }, byAddress = s.compare === "address";
      if (byAddress && !ok) goals.miss = true;
      if (byAddress && ok) goals.all = true;
      if (byAddress && ok && s.rows === 10000 && ran.letters < 100) goals.cheap = true;
      if (byAddress && ok && ran.letters > LOOKUPS.length * s.rows * TEXT.length) goals.loss = true;
      return { ...s, ran, goals, best: byAddress && ok && s.rows === 10000 ? Math.min(s.best ?? Infinity, ran.letters) : s.best };
    }
  }
}
