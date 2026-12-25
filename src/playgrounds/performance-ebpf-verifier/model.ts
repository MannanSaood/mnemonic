// The verifier: proof before execution.
//
// After this, the reader can answer: why does the kernel refuse a program that worked on every
// packet I have, and what does it need to see?
//
// A small verifier for two real programs, written as eBPF-like instructions. It walks all paths,
// tracks the kind of each register, and stops at the first access it cannot prove. The same
// instructions can also be run on a packet, to compare "it worked" with "it is proven".

export type Val =
  | { t: "ctx" } | { t: "end" } | { t: "num"; v?: number }
  | { t: "pkt"; off: number }
  | { t: "map?" } | { t: "map" } | { t: "null" };
export type Regs = Record<string, Val>;

export type Insn =
  | { op: "start"; dst: string } | { op: "end"; dst: string }
  | { op: "add"; dst: string; src: string; n: number }
  | { op: "ifshort"; a: string; to: number }
  | { op: "load"; dst: string; src: string; off: number; size: number }
  | { op: "ifne" | "ifeq"; a: string; n: number; to: number }
  | { op: "lookup"; dst: string }
  | { op: "ifnull"; a: string; to: number }
  | { op: "inc"; src: string }
  | { op: "ret"; v: "drop" | "pass" };
export interface Line { insn: Insn; text: string }

export type Prog = "port" | "count";
export type Bound = 0 | 34 | 42;
export interface Setup { prog: Prog; bound: Bound; nullCheck: boolean }

export function listing(s: Setup): Line[] {
  if (s.prog === "port") {
    const head: Line[] = [
      { insn: { op: "start", dst: "r2" }, text: "r2 = start of packet" },
      { insn: { op: "end", dst: "r3" }, text: "r3 = end of packet" },
    ];
    const n = head.length + (s.bound ? 2 : 0);
    const pass = n + 5;
    const check: Line[] = s.bound ? [
      { insn: { op: "add", dst: "r4", src: "r2", n: s.bound }, text: `r4 = r2 + ${s.bound}` },
      { insn: { op: "ifshort", a: "r4", to: pass }, text: `if r4 > r3 goto ${pass}` },
    ] : [];
    return [...head, ...check,
      { insn: { op: "load", dst: "r5", src: "r2", off: 23, size: 1 }, text: "r5 = byte 23 of r2" },
      { insn: { op: "ifne", a: "r5", n: 17, to: pass }, text: `if r5 != 17 goto ${pass}` },
      { insn: { op: "load", dst: "r5", src: "r2", off: 36, size: 2 }, text: "r5 = bytes 36, 37 of r2" },
      { insn: { op: "ifeq", a: "r5", n: 443, to: pass }, text: `if r5 == 443 goto ${pass}` },
      { insn: { op: "ret", v: "drop" }, text: "return DROP" },
      { insn: { op: "ret", v: "pass" }, text: "return PASS" },
    ];
  }
  const end = 1 + (s.nullCheck ? 1 : 0) + 1;
  return [
    { insn: { op: "lookup", dst: "r0" }, text: "r0 = lookup(map, key)" },
    ...(s.nullCheck ? [{ insn: { op: "ifnull", a: "r0", to: end } as Insn, text: `if r0 == null goto ${end}` }] : []),
    { insn: { op: "inc", src: "r0" }, text: "*r0 += 1" },
    { insn: { op: "ret", v: "pass" }, text: "return PASS" },
  ];
}

export interface Visit { path: number; pc: number; /** packet bytes proven on this path */ safe: number; regs: Regs; note: string; error?: string }
export interface Verdict { ok: boolean; visits: Visit[]; paths: number; log: string }

/** Walk every path. The first access without a proof ends it. */
export function verify(lines: Line[]): Verdict {
  const visits: Visit[] = [];
  const todo: { pc: number; safe: number; regs: Regs }[] = [{ pc: 0, safe: 0, regs: { r1: { t: "ctx" } } }];
  let path = 0;
  while (todo.length) {
    let { pc, safe, regs } = todo.pop()!;
    path++;
    for (;;) {
      const i = lines[pc].insn;
      const visit = (note: string, error?: string) => visits.push({ path, pc, safe, regs, note, error });
      const refuse = (log: string, note: string): Verdict => { visit(note, log); return { ok: false, visits, paths: path, log }; };
      if (i.op === "ret") { visit("This path ends well."); break; }
      if (i.op === "start") { regs = { ...regs, [i.dst]: { t: "pkt", off: 0 } }; visit("A pointer into the packet. No byte behind it is proven yet."); }
      else if (i.op === "end") { regs = { ...regs, [i.dst]: { t: "end" } }; visit("A pointer to the end. It may be compared, never read."); }
      else if (i.op === "add") { regs = { ...regs, [i.dst]: { t: "pkt", off: i.n } }; visit(`A pointer ${i.n} bytes into the packet. Making it is allowed. Reading there is not.`); }
      else if (i.op === "ifshort") {
        const p = regs[i.a] as { off: number };
        todo.push({ pc: i.to, safe, regs });
        safe = Math.max(safe, p.off);
        visit(`Two paths. On this one the packet has at least ${p.off} bytes, so ${p.off} are proven.`);
      }
      else if (i.op === "load") {
        const need = i.off + i.size;
        if (need > safe) return refuse(`invalid access to packet, off=${i.off} size=${i.size}, R2(id=0,off=${i.off},r=${safe})`,
          `The read needs ${need} bytes and ${safe} are proven. A packet of ${Math.max(safe, 14)} bytes would get here.`);
        regs = { ...regs, [i.dst]: { t: "num" } };
        visit(`The read needs ${need} bytes and ${safe} are proven. Fine for every packet that gets here.`);
      }
      else if (i.op === "ifne" || i.op === "ifeq") { todo.push({ pc: i.to, safe, regs }); visit("The value is unknown, so both paths are possible. The other one is checked later."); }
      else if (i.op === "lookup") { regs = { [i.dst]: { t: "map?" } }; visit("A pointer to a counter, or null when the key is not in the map."); }
      else if (i.op === "ifnull") { todo.push({ pc: i.to, safe, regs: { ...regs, [i.a]: { t: "null" } } }); regs = { ...regs, [i.a]: { t: "map" } }; visit("Two paths. On this one it is a real pointer."); }
      else if (i.op === "inc") {
        if (regs[i.src].t !== "map") return refuse("R0 invalid mem access 'map_value_or_null'", "The pointer could be null here. Nothing on this path has excluded it.");
        visit("A real pointer, so the counter may be changed.");
      }
      pc++;
    }
  }
  return { ok: true, visits, paths: path, log: `accepted: ${visits.length} steps on ${path} paths, all proven` };
}

export interface Packet { bytes: number; port: number }
export const LAB: Packet[] = [{ bytes: 60, port: 53 }, { bytes: 60, port: 443 }, { bytes: 590, port: 11211 }, { bytes: 1514, port: 443 }];
export const CUT: Packet = { bytes: 34, port: 0 };

/** Run without a verifier. Returns how many bytes past the end of the packet were read. */
export function run(lines: Line[], p: Packet): { verdict: "drop" | "pass"; beyond: number } {
  let pc = 0, beyond = 0, r5 = 0, cmp = 0;
  for (;;) {
    const i = lines[pc].insn;
    pc++;
    if (i.op === "ret") return { verdict: i.v, beyond };
    if (i.op === "add") cmp = i.n;
    if (i.op === "ifshort" && cmp > p.bytes) pc = i.to;
    if (i.op === "load") { beyond += Math.max(0, i.off + i.size - p.bytes); r5 = i.off === 23 ? 17 : p.port; }
    if (i.op === "ifne" && r5 !== i.n) pc = i.to;
    if (i.op === "ifeq" && r5 === i.n) pc = i.to;
  }
}

export type Guess = "loads" | "refused" | "crash";
export interface State { guess: Guess | null; setup: Setup; loaded: boolean; at: number; tried: string[] }
export type Action =
  | { type: "guess"; value: Guess } | { type: "prog"; value: Prog } | { type: "bound"; value: Bound } | { type: "null"; value: boolean }
  | { type: "load" } | { type: "at"; value: number } | { type: "reset" };
export const init = (): State => ({ guess: null, setup: { prog: "port", bound: 34, nullCheck: false }, loaded: false, at: 0, tried: [] });
export const key = (s: Setup) => (s.prog === "port" ? `port-${s.bound}` : `count-${s.nullCheck}`);
export const revealed = (s: State) => s.tried.length > 0;

export function step(s: State, a: Action): State {
  const edit = (p: Partial<Setup>): State => ({ ...s, setup: { ...s.setup, ...p }, loaded: false, at: 0 });
  switch (a.type) {
    case "guess": return revealed(s) ? s : { ...s, guess: a.value };
    case "prog": return edit({ prog: a.value });
    case "bound": return edit({ bound: a.value });
    case "null": return edit({ nullCheck: a.value });
    case "load": {
      const k = key(s.setup);
      return { ...s, loaded: true, at: verify(listing(s.setup)).visits.length - 1, tried: s.tried.includes(k) ? s.tried : [...s.tried, k] };
    }
    case "at": return s.loaded ? { ...s, at: Math.max(0, Math.min(verify(listing(s.setup)).visits.length - 1, a.value)) } : s;
    case "reset": return init();
  }
}

export function show(v: Val | undefined, safe: number): string {
  if (!v) return "not set";
  switch (v.t) {
    case "ctx": return "context";
    case "end": return "packet end";
    case "num": return "any number";
    case "pkt": return v.off ? `packet + ${v.off}` : `packet, ${safe} bytes proven`;
    case "map?": return "counter or null";
    case "map": return "counter";
    case "null": return "null";
  }
}
