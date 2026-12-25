// Compilation pipeline playground: plant one mistake in a small C program and send it through
// preprocess, compile, assemble, link, load and run.
//
// Purpose. After this, the reader can answer: "Which stage finds this mistake, and why could no
// earlier stage find it?" The thing to follow is one call. The object file has four zero bytes
// where the address belongs, and a later stage fills them.
//
// Bytes and addresses for the static program come from linking these functions with LLD. The
// refund function starts at 0x20112c, its call is at 0x201130 and fee_cents is at 0x201140.
// The messages follow GCC 14, GNU ld and glibc's loader. The shared program is bound at start
// (-z now), so a missing name stops the loader; with lazy binding it would stop the first call.
// Plain state + a pure step function, so it can be tested without a browser.

export type Fault = "none" | "typo" | "rename" | "nolib" | "server" | "units";
export type Link = "static" | "shared";
export type Stage = "preprocess" | "compile" | "assemble" | "link" | "load" | "run";
export type Prediction = "compile" | "link" | "load" | "nobody";
export type ChallengeId = "early" | "between" | "late" | "silent";

export const STAGES: Stage[] = ["preprocess", "compile", "assemble", "link", "load", "run"];
export const FAULTS: { id: Fault; label: string; what: string }[] = [
  { id: "rename", label: "Library renamed it", what: "pricing.c now defines fee_minor. The header still says fee_cents." },
  { id: "typo", label: "Typo in the call", what: "refund.c calls fee_cent. The header declares fee_cents." },
  { id: "nolib", label: "File not on server", what: "The build is fine. The server image has no libpricing.so." },
  { id: "server", label: "Newer file on server", what: "The build is fine. The server's libpricing.so has fee_minor and no fee_cents." },
  { id: "units", label: "Other unit", what: "fee_cents keeps its name and type, and now returns hundredths of a cent." },
  { id: "none", label: "No mistake", what: "Everything matches." },
];
export const CHALLENGES: { id: ChallengeId; text: string }[] = [
  { id: "early", text: "Find a mistake that the compiler stops." },
  { id: "between", text: "Find a mistake that compiles and stops at the link." },
  { id: "late", text: "Make one program stop on the server and, with the same mistake, run when it is linked the other way." },
  { id: "silent", text: "Find the mistake that no stage stops." },
];

export const PAID = 5000;
export const FEE = 180; // 3% of 5000 is 150, plus 30
export interface Row { stage: Stage; made: string; call: string; note: string; ok: boolean }
export interface Outcome { stop: Stage | null; refund: number | null }

/** Which stage stops the build or the program, if any. */
export function outcome(fault: Fault, link: Link): Outcome {
  const refund = PAID - FEE;
  switch (fault) {
    case "typo": return { stop: "compile", refund: null };
    case "rename": return { stop: "link", refund: null };
    case "nolib": case "server": return link === "static" ? { stop: null, refund } : { stop: "load", refund: null };
    case "units": return { stop: null, refund: PAID - FEE * 100 };
    case "none": return { stop: null, refund };
  }
}

/** What one stage makes, and what the call to the fee function looks like in it. */
export function row(stage: Stage, fault: Fault, link: Link): Row {
  const name = fault === "typo" ? "fee_cent" : "fee_cents";
  const { stop, refund } = outcome(fault, link);
  const ok = stop !== stage;
  switch (stage) {
    case "preprocess": return { stage, ok, made: "one text, header pasted in", call: `paid - ${name}(paid)`, note: "Copies the header into the file. It does not look at names." };
    case "compile": return ok
      ? { stage, ok, made: "refund.s, assembly", call: `call ${name}`, note: "The header promises a fee_cents that takes a long and returns a long. The call fits the promise. Nobody has looked for the function." }
      : { stage, ok, made: "nothing", call: "?", note: "error: implicit declaration of function 'fee_cent'" };
    case "assemble": return { stage, ok, made: "refund.o, machine code", call: "e8 00 00 00 00", note: "e8 means call. The four zeros are a hole, and refund.o has a note: put the address of fee_cents here." };
    case "link":
      if (!ok) return { stage, ok, made: "nothing", call: "e8 00 00 00 00", note: "undefined reference to `fee_cents'. The hole has a name and no input file defines it." };
      return link === "static"
        ? { stage, ok, made: "refund, with a copy of fee_cents", call: "e8 0b 00 00 00", note: "The linker placed fee_cents 11 bytes after the end of the call, and wrote 11 into the hole." }
        : { stage, ok, made: "refund, which needs libpricing.so", call: "e8 → slot: empty", note: "The linker saw fee_cents in libpricing.so. It aimed the call at a slot, and left the slot for the loader." };
    case "load":
      if (!ok) return { stage, ok, made: "nothing", call: "e8 → slot: empty", note: fault === "nolib"
        ? "error while loading shared libraries: libpricing.so: cannot open shared object file: No such file or directory"
        : "symbol lookup error: undefined symbol: fee_cents" };
      return link === "static"
        ? { stage, ok, made: "a process", call: "e8 0b 00 00 00", note: `Maps the file into memory. There is nothing left to fill.${fault === "nolib" || fault === "server" ? " The server's libpricing.so is not used." : ""}` }
        : { stage, ok, made: "a process", call: "e8 → slot: filled", note: "Finds libpricing.so on this server, maps it and writes the address of fee_cents into the slot." };
    case "run": return { stage, ok, made: `refund ${refund}`, call: "calls fee_cents", note: fault === "units"
      ? `The library returned ${FEE * 100} for a fee of ${FEE}. The name and the type were right, and that is all the stages compare.`
      : `${PAID} paid, fee ${FEE}, refund ${refund}.` };
  }
}

export interface Done { fault: Fault; link: Link; stop: Stage | null; refund: number | null }
export interface State {
  fault: Fault; link: Link;
  rows: Row[];
  results: Done[];
  prediction: Prediction | null; revealed: boolean;
  done: Record<ChallengeId, boolean>;
}
export type Action =
  | { type: "fault"; value: Fault } | { type: "link"; value: Link }
  | { type: "next" } | { type: "all" } | { type: "again" }
  | { type: "predict"; value: Prediction } | { type: "reset" };

export const init = (): State => ({
  fault: "rename", link: "static", rows: [], results: [], prediction: null, revealed: false,
  done: { early: false, between: false, late: false, silent: false },
});

export const finished = (s: State) => s.rows.length > 0 && (!s.rows[s.rows.length - 1].ok || s.rows.length === STAGES.length);
export const resultOf = (s: State, fault: Fault, link: Link) => s.results.find((r) => r.fault === fault && r.link === link);

function next(s: State): State {
  if (finished(s)) return s;
  const rows = [...s.rows, row(STAGES[s.rows.length], s.fault, s.link)];
  const t = { ...s, rows };
  if (!finished(t)) return t;
  const r: Done = { fault: s.fault, link: s.link, ...outcome(s.fault, s.link) };
  const results = [...s.results.filter((x) => x.fault !== r.fault || x.link !== r.link), r];
  const both = (f: Fault) => results.some((x) => x.fault === f && x.stop === "load") && results.some((x) => x.fault === f && x.stop === null);
  return {
    ...t, results,
    revealed: s.revealed || s.fault === "rename",
    done: {
      early: s.done.early || r.stop === "compile",
      between: s.done.between || r.stop === "link",
      late: s.done.late || both("nolib") || both("server"),
      silent: s.done.silent || r.fault === "units",
    },
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "fault": return { ...s, fault: a.value, rows: [] };
    case "link": return { ...s, link: a.value, rows: [] };
    case "again": return { ...s, rows: [] };
    case "next": return next(s);
    case "all": { let t = s; while (!finished(t)) t = next(t); return t; }
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "reset": return init();
  }
}

/** The reader's results as counts, for the closing sentence. */
export function tally(s: State) {
  const at = (st: Stage) => s.results.filter((r) => r.stop === st).length;
  return { compile: at("compile"), link: at("link"), load: at("load"), wrong: s.results.filter((r) => r.stop === null && r.fault === "units").length, right: s.results.filter((r) => r.stop === null && r.fault !== "units").length };
}
