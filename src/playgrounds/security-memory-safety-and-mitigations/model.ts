// After this, the reader can answer: which defence prevents the damage of an unchecked copy, and
// which ones only limit it? An invented stack frame of 20 cells. No real addresses, no real code.

export type Region = "buffer" | "limit" | "guard" | "return";
export const LAYOUT: { region: Region; cells: number; name: string }[] = [
  { region: "buffer", cells: 8, name: "name buffer" },
  { region: "limit", cells: 4, name: "transfer limit" },
  { region: "guard", cells: 4, name: "guard value" },
  { region: "return", cells: 4, name: "return address" },
];
export const CELLS = 20;
export const BUFFER = 8;
export const regionAt = (i: number): Region => (i < 8 ? "buffer" : i < 12 ? "limit" : i < 16 ? "guard" : "return");

export type Defence = "bounds" | "guard" | "noexec" | "random";
export const DEFENCES: Record<Defence, { name: string; note: string }> = {
  bounds: { name: "Bounds check", note: "compare before copying" },
  guard: { name: "Guard value", note: "checked when the function ends" },
  noexec: { name: "Non-executable memory", note: "sent bytes cannot run" },
  random: { name: "Random addresses", note: "nobody knows what is where" },
};
export type On = Record<Defence, boolean>;
export type End = "fine" | "refused" | "changed" | "stopped" | "crash" | "taken";

export interface Result { end: End; written: number; hit: Region[]; why: string }

export function copy(length: number, on: On): Result {
  if (length <= BUFFER) return { end: "fine", written: length, hit: [], why: "The bytes fit. Every defence is idle." };
  if (on.bounds) return { end: "refused", written: 0, hit: [], why: `The sender says ${length}, the buffer has ${BUFFER}. The copy never starts.` };
  const hit = LAYOUT.filter((_, k) => k > 0 && length > [0, 8, 12, 16][k]).map((l) => l.region);
  if (hit.includes("guard") && on.guard) return { end: "stopped", written: length, hit, why: "The guard value has changed, so the program stops before it uses the return address." };
  if (!hit.includes("return")) return { end: "changed", written: length, hit, why: hit.includes("guard") ? "The transfer limit has a new value. The guard value is switched off, so nobody looks at that cell." : "The transfer limit has a new value and the program goes on with it. No defence looks at that cell." };
  if (on.random) return { end: "crash", written: length, hit, why: "The return address points to a guess. With random addresses it is almost certainly wrong, and the program crashes." };
  if (on.noexec) return { end: "taken", written: length, hit, why: "Bytes that were sent cannot run. The sender can still point at code that is already in the program, because its address is known." };
  return { end: "taken", written: length, hit, why: "The program continues where the sender wants it to, and that can be inside the bytes that were just sent." };
}

export const END_NAME: Record<End, string> = { fine: "Works", refused: "Copy refused", changed: "Data changed in silence", stopped: "Program stopped", crash: "Program crashes", taken: "Sender decides what runs" };
/** Bad for the program's data: it goes on in a state it should never have. */
export const harmed = (e: End) => e === "changed" || e === "taken";

export interface State { length: number; on: On; result: Result | null; prediction: string | null; seen: { length: number; on: On; end: End }[] }
export type Action = { type: "predict"; value: string } | { type: "length"; n: number } | { type: "toggle"; defence: Defence } | { type: "copy" } | { type: "reset" };
export const init = (): State => ({ length: 10, on: { bounds: false, guard: true, noexec: true, random: true }, result: null, prediction: null, seen: [] });

export function step(s: State, a: Action): State {
  const again = (x: State): State => { if (!x.seen.length) return x; const result = copy(x.length, x.on); return { ...x, result, seen: [...x.seen, { length: x.length, on: x.on, end: result.end }] }; };
  switch (a.type) {
    case "predict": return s.seen.length ? s : { ...s, prediction: a.value };
    case "length": return again({ ...s, length: Math.max(1, Math.min(CELLS, Math.round(a.n))) });
    case "toggle": return again({ ...s, on: { ...s.on, [a.defence]: !s.on[a.defence] } });
    case "copy": { const result = copy(s.length, s.on); return { ...s, result, seen: [...s.seen, { length: s.length, on: s.on, end: result.end }] }; }
    case "reset": return init();
  }
}

/** What happens at every length with the reader's defences. */
export const sweep = (on: On) => Array.from({ length: CELLS }, (_, i) => copy(i + 1, on).end);

export const CHALLENGES = [
  { id: "quiet", text: "With the last three defences on, find a length that changes data without any alarm." },
  { id: "only", text: "Find one single defence that keeps every cell safe at every length." },
] as const;
export function challengeDone(s: State, id: (typeof CHALLENGES)[number]["id"]): boolean {
  if (id === "quiet") return s.seen.some((x) => x.end === "changed" && x.on.guard && x.on.noexec && x.on.random);
  return s.seen.some((x) => x.length > BUFFER && x.on.bounds && !x.on.guard && !x.on.noexec && !x.on.random);
}
