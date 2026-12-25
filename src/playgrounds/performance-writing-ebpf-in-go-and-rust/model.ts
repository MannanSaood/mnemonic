// Writing eBPF: read twenty-four bytes.
//
// After this, the reader can answer: why does a hand-written reader of an event go wrong although
// both halves compile, and why does a generated one not?
//
// The kernel half lays a struct out by the rules of C (a field starts at a multiple of its size, the
// whole size is a multiple of the largest). The user half reads the bytes at the offsets it believes
// in. All values shown are read from the real bytes.

export interface Field { name: string; size: 4 | 8 }
const pid: Field = { name: "pid", size: 4 }, ns: Field = { name: "ns", size: 8 }, bytes: Field = { name: "bytes", size: 4 }, cpu: Field = { name: "cpu", size: 4 };
export const VALUES: Record<string, bigint> = { pid: 4182n, ns: 1_830_000n, bytes: 512n, cpu: 3n };
export const SHOWN = ["pid", "ns", "bytes"];

export type LayoutId = "plain" | "sorted" | "added";
/** What the kernel half has, and what the author of the user half believes it has. */
export const LAYOUTS: Record<LayoutId, { name: string; kernel: Field[]; copy: Field[]; note: string }> = {
  plain: { name: "pid, ns, bytes", kernel: [pid, ns, bytes], copy: [pid, ns, bytes], note: "Both halves name the same fields in the same order." },
  sorted: { name: "ns, pid, bytes", kernel: [ns, pid, bytes], copy: [ns, pid, bytes], note: "The largest field comes first, in both halves." },
  added: { name: "cpu, pid, ns, bytes", kernel: [cpu, pid, ns, bytes], copy: [pid, ns, bytes], note: "A colleague added cpu in the kernel half and did not tell you." },
};
export const LAYOUT_IDS = Object.keys(LAYOUTS) as LayoutId[];

export type Reader = "sum" | "copy" | "generated";
export const READERS: Record<Reader, string> = { sum: "Add up the sizes", copy: "Copy the struct", generated: "Generate it" };
export const READER_IDS = Object.keys(READERS) as Reader[];

export interface Placed extends Field { at: number }
export function lay(fields: Field[], gaps: boolean): { fields: Placed[]; size: number } {
  let at = 0, most = 1;
  const out = fields.map((f) => {
    if (gaps) at = Math.ceil(at / f.size) * f.size;
    most = Math.max(most, f.size);
    const p = { ...f, at };
    at += f.size;
    return p;
  });
  return { fields: out, size: gaps ? Math.ceil(at / most) * most : at };
}
export function send(id: LayoutId): Uint8Array {
  const { fields, size } = lay(LAYOUTS[id].kernel, true), buf = new Uint8Array(size);
  for (const f of fields) for (let i = 0; i < f.size; i++) buf[f.at + i] = Number((VALUES[f.name] >> BigInt(8 * i)) & 0xffn);
  return buf;
}
export const believed = (id: LayoutId, r: Reader) => (r === "generated" ? lay(LAYOUTS[id].kernel, true) : lay(LAYOUTS[id].copy, r === "copy"));

export interface Read { name: string; at: number; value: bigint; ok: boolean }
export function read(id: LayoutId, r: Reader): Read[] {
  const buf = send(id);
  return SHOWN.map((name) => {
    const f = believed(id, r).fields.find((x) => x.name === name)!;
    let value = 0n;
    for (let i = f.size - 1; i >= 0; i--) value = (value << 8n) | BigInt(buf[f.at + i] ?? 0);
    return { name, at: f.at, value, ok: value === VALUES[name] };
  });
}
export const allRight = (id: LayoutId, r: Reader) => read(id, r).every((x) => x.ok);
/** Which field owns each byte of the event; null is a gap. */
export function owners(id: LayoutId): (string | null)[] {
  const { fields, size } = lay(LAYOUTS[id].kernel, true);
  return Array.from({ length: size }, (_, i) => fields.find((f) => i >= f.at && i < f.at + f.size)?.name ?? null);
}
export function duration(v: bigint): string {
  const ms = Number(v) / 1e6;
  return ms < 1000 ? `${ms.toLocaleString("en-US", { maximumFractionDigits: 2 })} ms` : `${Math.round(ms / 86_400_000).toLocaleString("en-US")} days`;
}

export type Guess = "right" | "ns" | "error";
export interface State { guess: Guess | null; layout: LayoutId; reader: Reader; ran: boolean; tried: string[] }
export type Action = { type: "guess"; value: Guess } | { type: "layout"; value: LayoutId } | { type: "reader"; value: Reader } | { type: "read" } | { type: "reset" };
export const init = (): State => ({ guess: null, layout: "plain", reader: "sum", ran: false, tried: [] });
export const revealed = (s: State) => s.ran;

export function step(s: State, a: Action): State {
  const note = (st: State): State => { const k = `${st.layout}-${st.reader}`; return st.ran && !st.tried.includes(k) ? { ...st, tried: [...st.tried, k] } : st; };
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "layout": return note({ ...s, layout: a.value });
    case "reader": return note({ ...s, reader: a.value });
    case "read": return note({ ...s, ran: true });
    case "reset": return init();
  }
}
