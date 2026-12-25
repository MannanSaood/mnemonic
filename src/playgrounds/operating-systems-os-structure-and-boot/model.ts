// A card terminal's operating system has four parts. The reader puts each one inside the kernel or
// outside, takes a payment and crashes the reader driver.
//
// Purpose. After this, the reader can answer: "Which parts belong outside the kernel?"
// Those that break often and are called rarely. What is inside falls with the machine, what is outside costs messages.
//
// Round figures chosen for the model: 0.1 µs for a call inside the kernel, 2 µs for a request and its
// answer to a part outside, 60 s for a reboot of the machine and 1 s for a restart of one part.

export const CALL_US = 0.1, MESSAGE_US = 2, REBOOT_S = 60, RESTART_S = 1;
export type Part = "files" | "net" | "reader" | "printer";
export const PARTS: Record<Part, { name: string; calls: number }> = {
  files: { name: "file system", calls: 6 }, net: { name: "network", calls: 10 },
  reader: { name: "card reader driver", calls: 2 }, printer: { name: "printer driver", calls: 1 },
};
export const PART_IDS = Object.keys(PARTS) as Part[];
export type Layout = Record<Part, boolean>; // true: inside the kernel
export const ALL_IN: Layout = { files: true, net: true, reader: true, printer: true };
export const ALL_OUT: Layout = { files: false, net: false, reader: false, printer: false };
export const GOAL_US = 10;

/** µs that one payment spends on reaching the parts. */
export const payCost = (l: Layout) => Math.round(PART_IDS.reduce((sum, p) => sum + PARTS[p].calls * (l[p] ? CALL_US : MESSAGE_US), 0) * 10) / 10;
export const messages = (l: Layout) => PART_IDS.reduce((sum, p) => sum + (l[p] ? 0 : PARTS[p].calls), 0);
/** The card reader driver writes to a wrong address. */
export const crash = (l: Layout) => l.reader
  ? { machine: true, lost: PART_IDS, seconds: REBOOT_S }
  : { machine: false, lost: ["reader"] as Part[], seconds: RESTART_S };
export const meetsGoal = (l: Layout) => !crash(l).machine && payCost(l) <= GOAL_US;

export type Guess = "driver" | "payment" | "machine";
export const ANSWER: Guess = "machine";
export interface Try { layout: Layout; cost: number; machine: boolean }
export interface State { layout: Layout; crashed: boolean; guess: Guess | null; sawKernelCrash: boolean; tried: Try[] }
export type Action = { type: "guess"; guess: Guess } | { type: "move"; part: Part } | { type: "all"; inside: boolean } | { type: "crash" } | { type: "reset" };
export const init = (): State => ({ layout: ALL_IN, crashed: false, guess: null, sawKernelCrash: false, tried: [] });
export const revealed = (s: State) => s.sawKernelCrash;
const same = (a: Layout, b: Layout) => PART_IDS.every((p) => a[p] === b[p]);

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.guess };
    case "move": return { ...s, crashed: false, layout: { ...s.layout, [a.part]: !s.layout[a.part] } };
    case "all": return { ...s, crashed: false, layout: a.inside ? ALL_IN : ALL_OUT };
    case "crash": {
      if (s.crashed) return s;
      const { machine } = crash(s.layout), entry = { layout: s.layout, cost: payCost(s.layout), machine };
      return { ...s, crashed: true, sawKernelCrash: s.sawKernelCrash || machine, tried: [...s.tried.filter((t) => !same(t.layout, s.layout)), entry].slice(-6) };
    }
    case "reset": return init();
  }
}

export function verdict(l: Layout): { good: boolean; text: string } {
  const cost = payCost(l);
  if (crash(l).machine) return { good: false, text: `The driver ran inside the kernel, so its bad write hit the kernel. The machine reboots, ${REBOOT_S} seconds, and every part goes with it.` };
  if (cost > GOAL_US) return { good: true, text: `Only the driver died, and it is back after ${RESTART_S} second. But each payment now needs ${messages(l)} messages, ${cost} µs. Which of the parts outside are called often?` };
  return { good: true, text: `Only the driver died, and it is back after ${RESTART_S} second. A payment spends ${cost} µs on reaching the parts, because those outside are called rarely.` };
}
