// Purpose: after this, the reader can answer "What stops my program from reading the kernel's
// memory, and why is a check in my own code not enough?"
// Insight: user code cannot reach hardware or foreign memory itself. It can only ask, and the
// kernel checks every argument at one gate. A check made anywhere else can go stale before use.
//
// Part 1, the gate: the order of checks follows Linux's write path (descriptor, access mode,
// address range, then a copy that survives a bad pointer). Part 2, the race: check then open,
// against one open that checks and opens the same object.

export type How = "direct" | "write" | "read";
export type Fd = "sock" | "conf" | "closed";
export type Buf = "own" | "unmapped" | "kernel";
export type CheckId = "fd" | "range" | "copy";
export type Checks = Record<CheckId, boolean>;
export type Kind = "ok" | "refused" | "killed" | "breach" | "crash";
export type Guess = "killed" | "error" | "leak";

export const HOW_LABEL: Record<How, string> = { direct: "Load it yourself", write: "write(fd, buf, 64)", read: "read(fd, buf, 64)" };
export const FD: Record<Fd, { n: number; label: string }> = {
  sock: { n: 4, label: "4: a socket, open for both" },
  conf: { n: 5, label: "5: a file, open to read" },
  closed: { n: 9, label: "9: not open" },
};
export const BUF: Record<Buf, { label: string; addr: string }> = {
  own: { label: "your own buffer", addr: "0x7f3a20001000" },
  unmapped: { label: "an address you have not mapped", addr: "0x000000001000" },
  kernel: { label: "a kernel address", addr: "0xffff888012340000" },
};
export const CHECKS: { id: CheckId; label: string; what: string }[] = [
  { id: "fd", label: "Descriptor", what: "Is it open in this process, and open for this kind of access?" },
  { id: "range", label: "Address range", what: "Is the whole buffer below the kernel's part of memory?" },
  { id: "copy", label: "Fault-safe copy", what: "If the copy hits an unmapped page, turn the fault into an error." },
];

export interface Hop { at: string; ok: boolean; text: string }
export interface Outcome { kind: Kind; code: string; text: string; hops: Hop[]; alive: boolean }
export interface Call { how: How; fd: Fd; buf: Buf }

export function attempt({ how, fd, buf }: Call, checks: Checks): Outcome {
  const hops: Hop[] = [];
  const end = (kind: Kind, code: string, text: string): Outcome => ({ kind, code, text, hops, alive: kind !== "killed" && kind !== "crash" });
  const { addr } = BUF[buf];

  if (how === "direct") {
    if (buf === "own") {
      hops.push({ at: "MMU", ok: true, text: "This page is yours, so the load goes through." });
      return end("ok", "64 bytes", "Your own memory needs no kernel. The CPU reads it directly.");
    }
    hops.push({ at: "MMU", ok: false, text: buf === "kernel" ? "User mode may not touch this address. The CPU faults." : "Nothing is mapped here. The CPU faults." });
    hops.push({ at: "Kernel fault handler", ok: false, text: "It finds no valid mapping for you at this address and sends SIGSEGV." });
    return end("killed", "SIGSEGV", "The hardware refused the instruction and the process died. No system call was made, so there was nothing to return an error to.");
  }

  // the gate, in Linux's order
  const n = FD[fd].n;
  if (checks.fd) {
    const wrongMode = how === "write" && fd === "conf";
    if (fd === "closed" || wrongMode) {
      hops.push({ at: "Descriptor", ok: false, text: fd === "closed" ? `Slot ${n} in your table is empty.` : `Slot ${n} was opened to read only.` });
      return end("refused", "EBADF", "The kernel stopped at the descriptor and never looked at your buffer. The call returned an error and your program carries on.");
    }
    hops.push({ at: "Descriptor", ok: true, text: `Slot ${n} is open for this.` });
  } else {
    hops.push({ at: "Descriptor", ok: true, text: "Not checked." });
    if (fd === "closed") return end("crash", "kernel fault", "The kernel followed an empty slot in its own code. A fault here is a kernel bug, and it can take the whole machine down.");
  }

  if (checks.range) {
    if (buf === "kernel") {
      hops.push({ at: "Address range", ok: false, text: `${addr} is in the kernel's part.` });
      return end("refused", "EFAULT", "The kernel can reach that address, so it must refuse on your behalf. The call returned an error and your program carries on.");
    }
    hops.push({ at: "Address range", ok: true, text: `${addr} is in the user part.` });
  } else {
    hops.push({ at: "Address range", ok: true, text: "Not checked." });
    if (buf === "kernel") {
      hops.push({ at: "Copy", ok: true, text: "The kernel may touch any address, so the copy works." });
      return how === "write"
        ? end("breach", "64 bytes sent", "The kernel read its own memory for you and sent it to your socket. It could hold another process's password.")
        : end("breach", "64 bytes stored", "The kernel wrote your bytes over its own memory. Aim that at the field that holds your user id and you are root.");
    }
  }

  if (buf === "unmapped") {
    if (checks.copy) {
      hops.push({ at: "Copy", ok: false, text: "The copy faulted. The kernel recovered and gave up on the call." });
      return end("refused", "EFAULT", "The address was in range and still useless. Only the copy itself can find that out, so the copy has to survive a fault.");
    }
    hops.push({ at: "Copy", ok: false, text: "The copy faulted, and nothing was ready to catch it." });
    return end("crash", "kernel fault", "Your bad pointer became the kernel's crash. Any program could do this to every other program on the machine.");
  }
  hops.push({ at: "Copy", ok: true, text: "64 bytes cross the boundary." });
  if (how === "write" && fd === "conf") return end("breach", "64 bytes written", "You changed a file that you were only allowed to read. The permission was checked at open, and the descriptor is the proof of it.");
  return end("ok", "64", "Every argument passed, so the kernel did the work and returned the count.");
}

/* ---------- part 2: a check outside the gate ---------- */
export type Design = "outside" | "gate";
/** When the customer swaps report.csv for a link: before the first step, between check and open, or after open. */
export type Swap = "before" | "between" | "after";
export interface RaceResult { design: Design; swap: Swap; sent: "report" | "secret" | "nothing"; text: string }

export function race(design: Design, swap: Swap): RaceResult {
  if (swap === "after") return { design, swap, sent: "report", text: "The descriptor already points at the real report. Changing the name now changes nothing." };
  if (design === "gate") return { design, swap, sent: "nothing", text: "open() found a link where it was told to accept none. It returned ELOOP." };
  return swap === "before"
    ? { design, swap, sent: "nothing", text: "lstat() saw the link, and your code refused it." }
    : { design, swap, sent: "secret", text: "lstat() saw the report. open() looked the name up again, found the link and followed it to the signing key." };
}

export interface State {
  guess: Guess | null; call: Call; checks: Checks; last: { call: Call; checks: Checks; out: Outcome } | null;
  tally: { refused: number; killed: number; breach: number; crash: number; ok: number }; sawKernelWrite: boolean;
  design: Design; races: RaceResult[];
}
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "set"; call: Partial<Call> }
  | { type: "toggle"; check: CheckId }
  | { type: "go" }
  | { type: "design"; design: Design }
  | { type: "swap"; swap: Swap }
  | { type: "reset" };

export const ALL_ON: Checks = { fd: true, range: true, copy: true };

export function init(): State {
  return {
    guess: null, call: { how: "write", fd: "sock", buf: "kernel" }, checks: ALL_ON, last: null,
    tally: { refused: 0, killed: 0, breach: 0, crash: 0, ok: 0 }, sawKernelWrite: false, design: "outside", races: [],
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return { ...s, guess: a.guess };
    case "set": return { ...s, call: { ...s.call, ...a.call }, last: null };
    case "toggle": return { ...s, checks: { ...s.checks, [a.check]: !s.checks[a.check] }, last: null };
    case "go": {
      const out = attempt(s.call, s.checks);
      const isQuestion = s.call.how === "write" && s.call.fd === "sock" && s.call.buf === "kernel" && s.checks.fd && s.checks.range && s.checks.copy;
      return {
        ...s, last: { call: s.call, checks: s.checks, out },
        tally: { ...s.tally, [out.kind]: s.tally[out.kind] + 1 }, sawKernelWrite: s.sawKernelWrite || isQuestion,
      };
    }
    case "design": return { ...s, design: a.design };
    case "swap": {
      const r = race(s.design, a.swap);
      return { ...s, races: [r, ...s.races.filter((x) => !(x.design === r.design && x.swap === r.swap))] };
    }
    case "reset": return init();
  }
}
