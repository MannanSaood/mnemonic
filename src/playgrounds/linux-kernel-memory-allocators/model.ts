// Kernel memory: sixteen pages.
//
// After this, the reader can answer: why can a request for 8 pages fail while 8 pages are free, what
// joins free pages again, and what does a slab change about it?
//
// A page allocator of the buddy kind over 16 pages. A block of 2^n pages starts at a multiple of 2^n,
// and two free buddies count as one larger block. Objects take a page each, or share pages in a slab.

export const PAGES = 16, OBJECTS = 16, PER_SLAB = 4, WANT = 8;
export type Mode = "page" | "slab";
export type Guess = "works" | "fails" | "moves";
export interface State { guess: Guess | null; mode: Mode; live: boolean[]; stage: "empty" | "half" | "free"; big: "none" | "ok" | "failed" }
export type Action = { type: "guess"; value: Guess } | { type: "mode"; value: Mode } | { type: "half" } | { type: "rest" } | { type: "ask" } | { type: "reset" };

const full = (): boolean[] => Array(OBJECTS).fill(true);
export const init = (): State => ({ guess: null, mode: "page", live: full(), stage: "empty", big: "none" });
export const revealed = (s: State) => s.big !== "none" && s.stage !== "empty";

/** The objects that live on each page. */
export const pageOf = (mode: Mode, object: number) => (mode === "page" ? object : Math.floor(object / PER_SLAB));
export function pages(s: Pick<State, "mode" | "live">): number[] {
  const n = Array(PAGES).fill(0);
  s.live.forEach((on, i) => { if (on) n[pageOf(s.mode, i)]++; });
  return n;
}
export interface Block { at: number; size: number }
/** Free pages as the page allocator keeps them: the largest aligned blocks. */
export function freeBlocks(used: number[]): Block[] {
  const out: Block[] = [];
  const walk = (at: number, size: number): void => {
    const part = used.slice(at, at + size);
    if (part.every((n) => n === 0)) out.push({ at, size });
    else if (size > 1) { walk(at, size / 2); walk(at + size / 2, size / 2); }
  };
  walk(0, PAGES);
  return out;
}
export const free = (used: number[]) => used.filter((n) => n === 0).length;
export const largest = (used: number[]) => Math.max(0, ...freeBlocks(used).map((b) => b.size));
/** Where a request for WANT pages would go. The smallest block that fits is taken. */
export const place = (used: number[]) => freeBlocks(used).filter((b) => b.size >= WANT).sort((a, b) => a.size - b.size || a.at - b.at)[0]?.at ?? null;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "mode": return { ...s, mode: a.value, live: full(), stage: "empty", big: "none" };
    case "half": return { ...s, live: s.live.map((_, i) => i % 2 === 0), stage: "half", big: "none" };
    case "rest": return { ...s, live: s.live.map(() => false), stage: "free", big: "none" };
    case "ask": return { ...s, big: place(pages(s)) === null ? "failed" : "ok" };
    case "reset": return init();
  }
}
