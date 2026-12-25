// Purpose: after this, the reader can answer "When should a device interrupt the CPU, when should
// the driver look for itself, and what does DMA save?"
// Insight: the card and the CPU work at the same time. An interrupt is perfect when little happens,
// and has a price for each event. When events come fast enough, the interrupts alone fill the core
// and nothing gets done. Looking costs nothing extra under load and wastes a core when it is quiet.
// Interrupt first, then look until nothing is left, is good at both ends.
//
// One core, one network card, time in steps of 0.1 µs. A packet that finds the ring full is lost.

export type Mode = "each" | "poll" | "mixed";
export const MODES: Mode[] = ["each", "poll", "mixed"];
export const RATES = [10_000, 100_000, 300_000, 600_000, 900_000] as const;
export type Rate = (typeof RATES)[number];
/** steps of 0.1 µs */
export const INTERRUPT = 20;
export const HANDLE = 10;
export const LOOK = 2;
export const COPY = 30;
export const RING = 64;
export const STEPS = 40_000;
export const us = (steps: number) => steps / 10;

export type Cell = "free" | "interrupt" | "packet" | "look";
export interface Outcome {
  arrived: number;
  handled: number;
  lost: number;
  interrupts: number;
  /** share of the core that is left for your program, 0..1 */
  free: number;
  /** share spent on entering and leaving interrupts */
  onInterrupts: number;
  /** typical (median) time from arrival until it is handled, in µs, or null if nothing was handled */
  wait: number | null;
  cells: Cell[];
  arrivals: number[];
}

/** Small repeatable random numbers in [0, 1). */
function rng(seed: number) {
  let x = seed >>> 0;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Packets come at uneven distances, between half and one and a half times the average. */
export function arrivalsAt(rate: number): number[] {
  const next = rng(rate), gap = 10_000_000 / rate, out: number[] = [];
  for (let t = gap / 2; t < STEPS; t += gap * (0.5 + next())) out.push(Math.floor(t));
  return out;
}

const cache = new Map<string, Outcome>();

/** Run 4 ms of traffic. With `dma` the card puts packets into memory, otherwise the CPU copies them. */
export function simulate(mode: Mode, rate: number, dma: boolean): Outcome {
  const key = `${mode} ${rate} ${dma}`;
  const known = cache.get(key);
  if (known) return known;
  const arrivals = arrivalsAt(rate), ring: number[] = [], waits: number[] = [], cells: Cell[] = [];
  const handle = HANDLE + (dma ? 0 : COPY);
  let n = 0, lost = 0, interrupts = 0;
  let pending = 0; // interrupts that the card has raised and the CPU has not started
  let intLeft = 0, workLeft = 0, lookLeft = 0;
  let polling = mode === "poll";
  for (let t = 0; t < STEPS; t++) {
    while (arrivals[n] === t) {
      n++;
      if (ring.length >= RING) lost++;
      else ring.push(t);
      if (mode === "each") pending++;
      else if (mode === "mixed" && !polling && intLeft === 0) pending = 1;
    }
    // an interrupt goes before everything else
    if (intLeft === 0 && pending > 0) { pending--; intLeft = INTERRUPT; interrupts++; }
    if (intLeft > 0) {
      cells.push("interrupt");
      if (--intLeft === 0 && mode === "mixed") polling = true;
      continue;
    }
    if (lookLeft > 0) { cells.push("look"); lookLeft--; if (lookLeft === 0 && mode === "mixed" && !ring.length) polling = false; continue; }
    if (workLeft === 0 && ring.length && (mode === "each" || polling)) workLeft = handle;
    if (workLeft > 0) {
      cells.push("packet");
      if (--workLeft === 0) waits.push(t + 1 - ring.shift()!);
      continue;
    }
    if (polling) { cells.push("look"); lookLeft = LOOK - 1; continue; }
    cells.push("free");
  }
  waits.sort((a, b) => a - b);
  const count = (c: Cell) => cells.filter((x) => x === c).length;
  const out: Outcome = {
    arrived: n, handled: waits.length, lost, interrupts, free: count("free") / STEPS, onInterrupts: count("interrupt") / STEPS,
    wait: waits.length ? us(waits[Math.floor(waits.length / 2)]) : null, cells, arrivals,
  };
  cache.set(key, out);
  return out;
}

/** The part of the run that the picture shows: 60 µs, starting just before a packet. */
export const WINDOW = 600;
export function windowStart(rate: number): number {
  const a = arrivalsAt(rate).find((t) => t >= STEPS / 2) ?? STEPS / 2;
  return Math.min(a - 40, STEPS - WINDOW);
}

export type Guess = "all" | "half" | "none";
export interface Try { mode: Mode; rate: Rate; dma: boolean }
export interface State extends Try { guess: Guess | null; tried: Try[]; collapsed: boolean }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "mode"; mode: Mode }
  | { type: "rate"; rate: Rate }
  | { type: "dma"; on: boolean }
  | { type: "reset" };

export const init = (): State => ({ mode: "each", rate: 10_000, dma: true, guess: null, collapsed: false, tried: [{ mode: "each", rate: 10_000, dma: true }] });
const same = (a: Try, b: Try) => a.mode === b.mode && a.rate === b.rate && a.dma === b.dma;

/** At least one packet in ten was lost or left behind. */
export const failing = (o: Outcome) => o.handled < 0.9 * o.arrived;

function note(s: State): State {
  const now: Try = { mode: s.mode, rate: s.rate, dma: s.dma };
  return {
    ...s, tried: [...s.tried.filter((t) => !same(t, now)), now],
    collapsed: s.collapsed || (s.mode === "each" && s.dma && s.rate >= 600_000),
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "mode": return note({ ...s, mode: a.mode });
    case "rate": return note({ ...s, rate: a.rate });
    case "dma": return note({ ...s, dma: a.on });
    case "reset": return init();
  }
}
