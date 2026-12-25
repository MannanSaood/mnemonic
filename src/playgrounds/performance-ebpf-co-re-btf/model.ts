// CO-RE and BTF: where is tgid?
//
// After this, the reader can answer: what goes wrong when an eBPF program brings its own offsets,
// and what does CO-RE do about it?
//
// One process in the memory of three kernels. Each kernel lists its fields in its own order. The
// bytes are laid out from that list, and the program really reads them, by a fixed offset or by a
// name that is looked up. A shortened task_struct: the real one has hundreds of fields.

export type KernelId = "A" | "B" | "C";
export interface Field { name: string; size: number; value: number | string }
export interface Kernel { name: string; note: string; fields: Field[] }

export const PID = 4182, TGID = 4170;
const comm: Field = { name: "comm", size: 16, value: "node" };
export const KERNELS: Record<KernelId, Kernel> = {
  A: { name: "Kernel A", note: "the build machine", fields: [
    { name: "state", size: 8, value: 1 }, { name: "flags", size: 4, value: 64 },
    { name: "pid", size: 4, value: PID }, { name: "tgid", size: 4, value: TGID }, comm] },
  B: { name: "Kernel B", note: "same version, one more option", fields: [
    { name: "state", size: 8, value: 1 }, { name: "flags", size: 4, value: 64 }, { name: "on_cpu", size: 4, value: 1 },
    { name: "pid", size: 4, value: PID }, { name: "tgid", size: 4, value: TGID }, comm] },
  C: { name: "Kernel C", note: "newer, state is now __state", fields: [
    { name: "__state", size: 4, value: 1 }, { name: "flags", size: 4, value: 64 },
    { name: "pid", size: 4, value: PID }, { name: "tgid", size: 4, value: TGID }, comm] },
};
export const KERNEL_IDS: KernelId[] = ["A", "B", "C"];

export interface Placed extends Field { at: number }
export function layout(k: KernelId): Placed[] {
  let at = 0;
  return KERNELS[k].fields.map((f) => { const p = { ...f, at }; at += f.size; return p; });
}
/** The memory of the structure, little-endian like most servers. */
export function memory(k: KernelId): Uint8Array {
  const fields = layout(k), end = fields[fields.length - 1];
  const mem = new Uint8Array(end.at + end.size), view = new DataView(mem.buffer);
  for (const f of fields) {
    if (typeof f.value === "string") mem.set(new TextEncoder().encode(f.value), f.at);
    else if (f.size === 8) view.setBigUint64(f.at, BigInt(f.value), true);
    else view.setUint32(f.at, f.value, true);
  }
  return mem;
}
export const readU32 = (k: KernelId, at: number) => new DataView(memory(k).buffer).getUint32(at, true);
/** What the kernel's own description says. */
export const lookup = (k: KernelId, name: string): number | null => layout(k).find((f) => f.name === name)?.at ?? null;
/** Which field does this offset fall into? */
export const fieldAt = (k: KernelId, at: number) => layout(k).find((f) => at >= f.at && at < f.at + f.size)!;

export type Mode = "fixed" | "core";
export type Extra = "none" | "state" | "checked"; // also read the state: not, by its old name, or with an existence check
export const BUILT = lookup("A", "tgid")!;

export interface Outcome { ok: boolean; at: number | null; field: string | null; tgid: number | null; why: string }
export function load(k: KernelId, mode: Mode, extra: Extra): Outcome {
  if (mode === "fixed") {
    const f = fieldAt(k, BUILT), tgid = readU32(k, BUILT);
    const right = f.name === "tgid";
    return { ok: right, at: BUILT, field: f.name, tgid,
      why: right ? "The program was built here, so its offset fits." : `At offset ${BUILT} this kernel keeps ${f.name}. The read works, and the number means something else.` };
  }
  if (extra === "state" && lookup(k, "state") === null) {
    return { ok: false, at: null, field: null, tgid: null, why: "This kernel has no field called state. The load fails with an error, and no wrong number is reported." };
  }
  const at = lookup(k, "tgid")!;
  const note = extra === "none" ? "" : ` The state comes from ${lookup(k, "state") === null ? "__state" : "state"}.`;
  return { ok: true, at, field: "tgid", tgid: readU32(k, at), why: `The kernel's description says that tgid is at ${at}. The loader wrote ${at} into the program.${note}` };
}

export type Guess = "error" | "crash" | "wrong";
export interface State { guess: Guess | null; kernel: KernelId; mode: Mode; extra: Extra; ran: string[] }
export type Action = { type: "guess"; value: Guess } | { type: "kernel"; value: KernelId } | { type: "mode"; value: Mode } | { type: "extra"; value: Extra } | { type: "reset" };
export const key = (s: Pick<State, "kernel" | "mode" | "extra">) => `${s.kernel}-${s.mode}-${s.mode === "core" ? s.extra : "none"}`;
export const init = (): State => ({ guess: null, kernel: "A", mode: "fixed", extra: "none", ran: ["A-fixed-none"] });
export const revealed = (s: State) => s.ran.some((r) => r === "B-fixed-none" || r === "C-fixed-none");
const visit = (s: State): State => (s.ran.includes(key(s)) ? s : { ...s, ran: [...s.ran, key(s)] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "kernel": return visit({ ...s, kernel: a.value });
    case "mode": return visit({ ...s, mode: a.value });
    case "extra": return visit({ ...s, extra: a.value });
    case "reset": return init();
  }
}
/** On how many of the three kernels does this program give the right number? */
export const right = (mode: Mode, extra: Extra) => KERNEL_IDS.filter((k) => load(k, mode, extra).ok).length;
