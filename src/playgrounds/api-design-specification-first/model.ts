// After this, the reader can answer: what do generated types prove, and what has to compare the
// file with the server?
export type FieldId = "id" | "created_at" | "refund_cents" | "reason";
export type Sends = "value" | "null" | "other" | "nothing";
interface Def { id: FieldId; ts: string; example: string; other: string; good: string; missing: string; empty: string }
export const FIELDS: Def[] = [
  { id: "id", ts: "string", example: "\"ret_1\"", other: "returnId", good: "Return ret_1", missing: "Return undefined", empty: "Return null" },
  { id: "created_at", ts: "string", example: "\"2026-03-02T09:14:00Z\"", other: "createdAt", good: "2 March 2026", missing: "Invalid Date", empty: "1 January 1970" },
  { id: "refund_cents", ts: "number", example: "4990", other: "refundCents", good: "49.90 €", missing: "NaN €", empty: "0.00 €" },
  { id: "reason", ts: "string", example: "\"too_small\"", other: "returnReason", good: "Reason: too small", missing: "Reason: undefined", empty: "Reason: null" },
];
export interface SpecField { listed: boolean; nullable: boolean }
export interface State { spec: Record<FieldId, SpecField>; server: Record<FieldId, Sends>; check: boolean; touched: boolean; prediction: string | null }
export type Action =
  | { type: "predict"; value: string }
  | { type: "listed"; field: FieldId }
  | { type: "nullable"; field: FieldId }
  | { type: "sends"; field: FieldId; value: Sends }
  | { type: "check" }
  | { type: "reset" };
export const init = (): State => ({
  spec: { id: { listed: true, nullable: false }, created_at: { listed: true, nullable: false }, refund_cents: { listed: true, nullable: false }, reason: { listed: false, nullable: false } },
  server: { id: "value", created_at: "value", refund_cents: "value", reason: "nothing" },
  check: false, touched: false, prediction: null,
});

/** The type that a generator makes from the file. */
export const clientType = (s: State): string =>
  ["type Return = {", ...FIELDS.filter((f) => s.spec[f.id].listed).map((f) => `  ${f.id}: ${f.ts}${s.spec[f.id].nullable ? " | null" : ""};`), "};"].join("\n");
/** What a stand-in server answers. It knows only the file. */
export const mock = (s: State): string =>
  `{ ${FIELDS.filter((f) => s.spec[f.id].listed).map((f) => `"${f.id}": ${f.example}`).join(", ")} }`;
/** What the real server answers. */
export const reply = (s: State): string =>
  `{ ${FIELDS.filter((f) => s.server[f.id] !== "nothing").map((f) => `"${s.server[f.id] === "other" ? f.other : f.id}": ${s.server[f.id] === "null" ? "null" : f.example}`).join(", ")} }`;

/** Every place where the reply does not fit the file. */
export function mismatches(s: State): { field: FieldId; text: string; hurts: boolean }[] {
  const out: { field: FieldId; text: string; hurts: boolean }[] = [];
  for (const f of FIELDS) {
    const spec = s.spec[f.id], sent = s.server[f.id];
    if (spec.listed) {
      if (sent === "null" && !spec.nullable) out.push({ field: f.id, text: `${f.id} is null, and the file says ${f.ts}`, hurts: true });
      if (sent === "nothing" || sent === "other") out.push({ field: f.id, text: `${f.id} is missing`, hurts: true });
      if (sent === "other") out.push({ field: f.id, text: `${f.other} is not in the file`, hurts: false });
    } else if (sent !== "nothing") out.push({ field: f.id, text: `${sent === "other" ? f.other : f.id} is not in the file`, hurts: false });
  }
  return out;
}
/** What the customer sees on the screen, for each field that the file lists. */
export const screen = (s: State): { field: FieldId; text: string; ok: boolean }[] =>
  FIELDS.filter((f) => s.spec[f.id].listed).map((f) => {
    const sent = s.server[f.id];
    if (sent === "value") return { field: f.id, text: f.good, ok: true };
    if (sent === "null") return s.spec[f.id].nullable ? { field: f.id, text: "not known yet", ok: true } : { field: f.id, text: f.empty, ok: false };
    return { field: f.id, text: f.missing, ok: false };
  });
export const result = (s: State) => {
  const wrong = mismatches(s), seen = screen(s);
  return { wrong, seen, broken: seen.filter((x) => !x.ok).length, stopped: s.check && wrong.length > 0 };
};
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "listed": return { ...s, spec: { ...s.spec, [a.field]: { ...s.spec[a.field], listed: !s.spec[a.field].listed } } };
    case "nullable": return { ...s, spec: { ...s.spec, [a.field]: { ...s.spec[a.field], nullable: !s.spec[a.field].nullable } } };
    case "sends": return { ...s, server: { ...s.server, [a.field]: a.value }, touched: s.touched || (a.field === "created_at" && a.value === "other") };
    case "check": return { ...s, check: !s.check };
    case "reset": return init();
  }
}
