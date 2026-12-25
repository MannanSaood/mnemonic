// After this, the reader can answer: what does a schema guarantee about a model's answer, what can
// it never guarantee, and what happens when a required field has no answer in the text?
// The odds below were written by hand. The masking (strike out what the schema forbids, share the
// odds among the rest) is the real method, with whole values instead of single tokens.

export const INVOICE = ["Invoice 2291, Alder Paper Supplies", "Issued 3 March 2026", "40 boxes of paper   1,000.00", "Delivery                40.00", "Total EUR          1,040.00"];
export interface Option { text: string; p: number; /** shape allowed by the schema */ fits: boolean; right: boolean; kind?: "null" | "date" }
export interface Field { id: string; label: string; options: Option[] }
const FIELDS: Field[] = [
  { id: "start", label: "start of the answer", options: [
    { text: "{", p: 0.72, fits: true, right: true }, { text: "Here is the data: {", p: 0.28, fits: false, right: false }] },
  { id: "total", label: "total", options: [
    { text: "1040.00", p: 0.86, fits: true, right: true }, { text: '"1,040.00"', p: 0.1, fits: false, right: false }, { text: '"EUR 1,040"', p: 0.04, fits: false, right: false }] },
  { id: "currency", label: "currency", options: [
    { text: '"EUR"', p: 0.9, fits: true, right: true }, { text: '"euros"', p: 0.1, fits: false, right: false }] },
  { id: "due", label: "due_date", options: [
    { text: "null", p: 0.7, fits: true, right: true, kind: "null" }, { text: '"2026-04-02"', p: 0.2, fits: true, right: false, kind: "date" }, { text: '"not stated"', p: 0.1, fits: false, right: false }] },
];

export interface Setup { mask: boolean; nullable: boolean; check: boolean }
export interface Shown extends Option { struck: boolean; odds: number }
/** The options of each field with the odds that remain under this setup. */
export function fields(s: Setup): { id: string; label: string; options: Shown[] }[] {
  return FIELDS.map((f) => {
    const allowed = (o: Option) => !s.mask || (o.fits && (o.kind !== "null" || s.nullable));
    const left = f.options.reduce((n, o) => n + (allowed(o) ? o.p : 0), 0);
    return { ...f, options: f.options.map((o) => ({ ...o, struck: !allowed(o), odds: allowed(o) ? o.p / left : 0 })) };
  });
}

export const MANY = 1000;
export interface Result { broken: number; invented: number; review: number; right: number }
/** What happens to 1,000 invoices like this one. The four numbers add up to 1,000. */
export function outcome(s: Setup): Result {
  const f = fields(s);
  const p = (i: number, ok: (o: Shown) => boolean) => f[i].options.reduce((n, o) => n + (ok(o) ? o.odds : 0), 0);
  const front = p(0, (o) => o.fits) * p(1, (o) => o.fits) * p(2, (o) => o.fits);
  const none = front * p(3, (o) => o.kind === "null"), date = front * p(3, (o) => o.kind === "date");
  const round = (x: number) => Math.round(x * MANY);
  const right = round(none), dated = round(date);
  return { right, invented: s.check ? 0 : dated, review: s.check ? dated : 0, broken: MANY - right - dated };
}

export interface State extends Setup { ran: boolean; prediction: string | null; seen: string[] }
export type Action = { type: "predict"; value: string } | { type: "run" } | { type: "set"; name: keyof Setup; on: boolean } | { type: "reset" };
export const init = (): State => ({ mask: false, nullable: true, check: false, ran: false, prediction: null, seen: [] });
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.ran ? s : { ...s, prediction: a.value };
    case "run": return note({ ...s, ran: true, mask: true, nullable: false });
    case "set": return note({ ...s, [a.name]: a.on });
    case "reset": return init();
  }
}
function note(s: State): State {
  const o = outcome(s), seen = new Set(s.seen);
  if (s.mask && o.invented === MANY) seen.add("invent");
  if (o.broken > 0) seen.add("broken");
  if (o.broken === 0 && o.invented === 0) seen.add("safe");
  return { ...s, seen: [...seen] };
}
export const CHALLENGES = [
  { id: "invent", text: "Get 1,000 valid answers that are all wrong." },
  { id: "broken", text: "Get answers that your parser cannot read." },
  { id: "safe", text: "Reach zero unreadable answers and zero invented dates that go through." },
] as const;
