// After this, the reader can answer: what goes on the wire instead of field names, and why must a
// number never be used twice?
export type FieldType = "string" | "int64";
export interface Field { name: string; num: number; type: FieldType; value: string | number }
export interface Part { num: number; name: string; tag: number[]; body: number[]; note: string }

export function varint(n: number): number[] {
  const out: number[] = [];
  do { const b = n % 128; n = Math.floor(n / 128); out.push(n ? b + 128 : b); } while (n);
  return out;
}
const utf8 = (s: string) => [...new TextEncoder().encode(s)];
/** Wire type 0 for int64, 2 for a string. Default values are not written. */
export function encode(fields: Field[]): Part[] {
  return fields.filter((f) => f.value !== "" && f.value !== 0).sort((a, b) => a.num - b.num).map((f) => {
    const wire = f.type === "string" ? 2 : 0;
    const text = typeof f.value === "string" ? utf8(f.value) : null;
    return { num: f.num, name: f.name, tag: varint(f.num * 8 + wire), body: text ? [...varint(text.length), ...text] : varint(f.value as number), note: `field ${f.num}, ${text ? `${text.length} bytes follow` : "a number"}` };
  });
}
export type Read = { num: number; name: string | null; value: string | number | null; why: "known" | "unknown" | "other-type" };
/** Read bytes with a schema that may be older than the writer's. */
export function decode(bytes: number[], schema: { num: number; name: string; type: FieldType }[]): Read[] {
  const out: Read[] = [];
  let i = 0;
  const next = () => { let v = 0, m = 1; for (;;) { const b = bytes[i++]; v += (b % 128) * m; m *= 128; if (b < 128) return v; } };
  while (i < bytes.length) {
    const tag = next(), wire = tag % 8, num = Math.floor(tag / 8);
    let value: string | number;
    if (wire === 2) { const len = next(); value = new TextDecoder().decode(new Uint8Array(bytes.slice(i, i + len))); i += len; } else value = next();
    const f = schema.find((x) => x.num === num);
    if (!f) out.push({ num, name: null, value: null, why: "unknown" });
    else if ((f.type === "string") !== (wire === 2)) out.push({ num, name: f.name, value: null, why: "other-type" });
    else out.push({ num, name: f.name, value, why: "known" });
  }
  return out;
}

/** The file that last month's packing program was built with. */
export const OLD = [
  { num: 1, name: "id", type: "string" as const },
  { num: 2, name: "total_cents", type: "int64" as const },
  { num: 3, name: "gift_note", type: "string" as const },
];
export const NUMBERS = [3, 4, 5, 15, 16, 2047, 2048];

export interface State { num: number; type: FieldType; reserved: boolean; reused: boolean; prediction: string | null }
export type Action =
  | { type: "predict"; value: string }
  | { type: "num"; value: number }
  | { type: "type"; value: FieldType }
  | { type: "reserved" }
  | { type: "reset" };
export const init = (): State => ({ num: 4, type: "string", reserved: false, reused: false, prediction: null });

export function result(s: State) {
  const code: Field = { name: "door_code", num: s.num, type: s.type, value: s.type === "string" ? "Gate 4711" : 4711 };
  const fields: Field[] = [{ name: "id", num: 1, type: "string", value: "ord_81" }, { name: "total_cents", num: 2, type: "int64", value: 4990 }, code];
  const refused = s.reserved && s.num === 3;
  const parts = encode(fields), bytes = parts.flatMap((p) => [...p.tag, ...p.body]);
  const read = decode(bytes, OLD);
  const card = String(read.find((r) => r.name === "gift_note" && r.why === "known")?.value ?? "");
  const json = JSON.stringify(Object.fromEntries(fields.map((f) => [f.name, f.value])));
  return { refused, parts, size: bytes.length, read, card, tagBytes: parts.find((p) => p.name === "door_code")!.tag.length, jsonSize: utf8(json).length };
}
export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return { ...s, prediction: a.value };
    case "num": return NUMBERS.includes(a.value) ? { ...s, num: a.value, reused: s.reused || (a.value === 3 && !s.reserved && s.type === "string") } : s;
    case "type": return { ...s, type: a.value };
    case "reserved": return { ...s, reserved: !s.reserved };
    case "reset": return init();
  }
}
