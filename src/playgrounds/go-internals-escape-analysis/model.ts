// Escape analysis playground: the reader edits three lines of a small Go function, builds it, and
// sees what the compiler says, what sits on the stack and on the heap, and what that costs the GC.
//
// Purpose. After this, the reader can answer: "Which edit moves a value to the heap, and is it
// worth caring about?" The & sign on its own moves nothing. A value moves when something may
// outlive the call, or when its size is unknown or too big for the frame.
//
// The compiler messages and the bytes per call are those of go1.25.1 (windows/amd64) for all 45
// versions of the function, taken from `go build -gcflags=-m` and from benchmarks.
//
// Plain state + a pure step function, so it can be tested without a browser.

export type Make = "value" | "addr" | "ctor";
export type Buf = "small" | "var" | "big";
export type End = "status" | "copy" | "ptr" | "global" | "print";
export type Rate = 1000 | 20000;
export interface Fn { make: Make; buf: Buf; end: End }

/** A Record is 40 bytes. On the heap it takes a 48-byte block, and 100,000 bytes take 13 pages of 8 KiB. */
export const REC = 40, REC_BLOCK = 48, BOX = 8, RUNTIME_SIZE = 256, BIG = 100_000, BIG_BLOCK = 106_496;
/** The stack buffer that Go 1.25 sets aside for a make whose size it does not know. */
export const SPARE = 32;
/** The service's live heap. With GOGC=100 a cycle starts after about this much new allocation. */
export const LIVE = 50 * 1024 * 1024;

export type Where = "stack" | "heap";
export interface Item { name: string; what: string; bytes: number; where: Where; why: string }
export interface Msg { line: number; text: string; heap: boolean }
export interface Built { items: Item[]; msgs: Msg[]; allocs: number; bytes: number }

export function lines(f: Fn): string[] {
  const ret = { status: "int", copy: "Record", ptr: "*Record", global: "int", print: "int" }[f.end];
  const p = f.make === "value" ? "&r" : "r", v = f.make === "value" ? "r" : "*r";
  return [
    `func handle(method, path string, status, size int) ${ret} {`,
    MAKE[f.make],
    `buf := make([]byte, 0, ${{ small: "256", var: "size", big: "100_000" }[f.buf]})`,
    "buf = r.appendTo(buf) // r's method takes a pointer",
    "logged += len(buf)",
    { status: "return r.Status", copy: `return ${v}`, ptr: `return ${p}`, global: `last = ${p}; return 0`, print: "fmt.Fprintln(out, r.Status); return 0" }[f.end],
    "}",
  ];
}
export const MAKE: Record<Make, string> = {
  value: "r := Record{method, path, status}",
  addr: "r := &Record{method, path, status}",
  ctor: "r := newRecord(method, path, status)",
};

export function build(f: Fn): Built {
  const items: Item[] = [], msgs: Msg[] = [];
  const out = f.end === "ptr" || f.end === "global";
  items.push({
    name: "the record", what: "Record", bytes: out ? REC_BLOCK : REC, where: out ? "heap" : "stack",
    why: f.end === "ptr" ? "The caller gets a pointer to it, so it must outlive the call."
      : f.end === "global" ? "A package variable points at it after the call."
      : f.end === "copy" ? "The caller gets its own copy, so this one can go."
      : "Nothing points at it after the call.",
  });
  if (f.make === "ctor") msgs.push({ line: 2, text: "inlining call to newRecord", heap: false });
  if (f.make !== "value") msgs.push({ line: 2, text: `&Record{...} ${out ? "escapes to heap" : "does not escape"}`, heap: out });
  else if (out) msgs.push({ line: 2, text: "moved to heap: r", heap: true });

  if (f.buf === "small") {
    items.push({ name: "the buffer", what: "256 bytes", bytes: 256, where: "stack", why: "The size is known and small, and nothing keeps the buffer." });
    msgs.push({ line: 3, text: "make([]byte, 0, 256) does not escape", heap: false });
  } else if (f.buf === "var") {
    items.push({ name: "the buffer", what: `size, ${RUNTIME_SIZE} at run time`, bytes: RUNTIME_SIZE, where: "heap", why: `Nothing keeps it, but its size is only known at run time. The frame has ${SPARE} spare bytes for such a buffer, and this one needs ${RUNTIME_SIZE}.` });
    msgs.push({ line: 3, text: "make([]byte, 0, size) does not escape", heap: false });
  } else {
    items.push({ name: "the buffer", what: "100,000 bytes", bytes: BIG_BLOCK, where: "heap", why: "The size is known, but over the 64 KiB limit for a make on the stack." });
    msgs.push({ line: 3, text: "make([]byte, 0, 100000) escapes to heap", heap: true });
  }
  if (f.end === "print") {
    items.push({ name: "a copy of r.Status", what: "int in an interface", bytes: BOX, where: "heap", why: "Fprintln takes any, so the number is copied into memory that an interface can point at. Fprintln may keep it." });
    msgs.push({ line: 6, text: "r.Status escapes to heap", heap: true });
  }
  const heap = items.filter((i) => i.where === "heap");
  return { items, msgs, allocs: heap.length, bytes: heap.reduce((n, i) => n + i.bytes, 0) };
}

/** Bytes allocated per second, and GC cycles per second at a steady live heap with GOGC=100. */
export function cost(bytes: number, rate: number): { perSecond: number; cycles: number } {
  const perSecond = bytes * rate;
  return { perSecond, cycles: perSecond / LIVE };
}

export type Guess = "stack" | "heap";
export const ANSWER: Guess = "stack";
export const key = (f: Fn) => `${f.make}/${f.buf}/${f.end}`;

export interface State { fn: Fn; built: Fn | null; runs: Fn[]; rate: Rate; guess: Guess | null }
export type Action =
  | { type: "guess"; guess: Guess }
  | { type: "edit"; patch: Partial<Fn> }
  | { type: "build" }
  | { type: "rate"; rate: Rate }
  | { type: "reset" };

export const init = (): State => ({ fn: { make: "addr", buf: "small", end: "status" }, built: null, runs: [], rate: 20000, guess: null });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "guess": return s.runs.length ? s : { ...s, guess: a.guess };
    case "edit": return { ...s, fn: { ...s.fn, ...a.patch } };
    case "build": {
      const rest = s.runs.filter((r) => key(r) !== key(s.fn));
      return { ...s, built: s.fn, runs: [s.fn, ...rest].slice(0, 6) };
    }
    case "rate": return { ...s, rate: a.rate };
    case "reset": return init();
  }
}

/** The challenge: the caller still gets the record, and nothing is allocated. */
export const solved = (f: Fn) => f.end === "copy" && build(f).allocs === 0;
export const cheapest = (runs: Fn[]) => runs.reduce((a, b) => (build(b).bytes < build(a).bytes ? b : a));
export const dearest = (runs: Fn[]) => runs.reduce((a, b) => (build(b).bytes > build(a).bytes ? b : a));
