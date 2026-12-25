// Purpose: after this, the reader can answer "why did my server see half a message, and what must
// a reader have before it is safe?"
// Insight: TCP delivers bytes in order and says nothing about messages. Where one read ends is an
// accident of timing. The reader needs a rule for where a message ends, a loop that collects bytes
// until the rule is met, a size limit and a deadline for the whole message.
//
// Three payment commands are on the stream. The reader of the page decides where each read ends.

export const MESSAGES = ["PAY 25", "PAY 900", "REF 40"];
export type Framing = "none" | "newline" | "length";
export type Prediction = "same" | "error" | "wrong";

/** One byte on the stream. `id` stays the same when the framing changes, so cuts survive. */
export interface Cell { id: string; show: string; kind: "text" | "frame"; message: number }
export interface Result { text: string; verdict: "right" | "wrong" | "rejected" }

const END = "end";

export function cells(f: Framing): Cell[] {
  return MESSAGES.flatMap((m, i) => {
    const text: Cell[] = [...m].map((c, k) => ({ id: `${i}:${k}`, show: c, kind: "text", message: i }));
    const all: Cell[] = f === "length" ? [{ id: `${i}:len`, show: String(m.length), kind: "frame", message: i }, ...text]
      : f === "newline" ? [...text, { id: `${i}:nl`, show: "\n", kind: "frame", message: i }] : text;
    all[all.length - 1] = { ...all[all.length - 1], id: `${i}:${END}` };
    return all;
  });
}

/** What each read returns: the stream split after every cut. */
export function reads(f: Framing, cuts: string[]): string[] {
  const out = [""];
  for (const c of cells(f)) {
    out[out.length - 1] += c.kind === "frame" && f === "length" ? String.fromCharCode(Number(c.show)) : c.show;
    if (cuts.includes(c.id)) out.push("");
  }
  return out.filter((r) => r !== "");
}

const COMMAND = /^(PAY|REF) \d+$/;

/** What the server does with those reads. */
export function parse(f: Framing, chunks: string[]): Result[] {
  const messages: string[] = [];
  if (f === "none") messages.push(...chunks);
  else {
    let buf = "";
    for (const c of chunks) {
      buf += c;
      for (;;) {
        if (f === "newline") {
          const i = buf.indexOf("\n");
          if (i < 0) break;
          messages.push(buf.slice(0, i));
          buf = buf.slice(i + 1);
        } else {
          if (buf.length === 0) break;
          const n = buf.charCodeAt(0);
          if (buf.length < 1 + n) break;
          messages.push(buf.slice(1, 1 + n));
          buf = buf.slice(1 + n);
        }
      }
    }
  }
  // A command counts as right only once, in the order it was sent.
  let next = 0;
  return messages.map((text) => {
    const at = MESSAGES.indexOf(text, next);
    if (at >= 0) { next = at + 1; return { text, verdict: "right" as const }; }
    return { text, verdict: COMMAND.test(text) ? ("wrong" as const) : ("rejected" as const) };
  });
}

export type Preset = "local" | "joined" | "split" | "bytes";
export function preset(p: Preset): string[] {
  const ends = MESSAGES.map((_, i) => `${i}:${END}`);
  if (p === "local") return ends;
  if (p === "joined") return [];
  if (p === "split") return [ends[0], "1:5", ends[1], ends[2]];
  return cells("none").concat(cells("newline"), cells("length")).map((c) => c.id).filter((id, i, a) => a.indexOf(id) === i);
}

// The second half: a peer that does not play along.
export type Peer = "huge" | "silent" | "drip";
export type Deadline = "none" | "read" | "message";
/** Seconds: the deadline the server sets, and the pause between two bytes of the dripping peer. */
export const DEADLINE_S = 5;
export const DRIP_S = 4;
export const DRIP_BYTES = 1000;
export const LIMIT_BYTES = 65_536;
export const HUGE_BYTES = 2_000_000_000;

export interface Outcome { safe: boolean; memory: number; seconds: number }
/** Memory the server sets aside for this one connection, and how long the peer keeps it busy. */
export function face(peer: Peer, limit: boolean, deadline: Deadline): Outcome {
  if (peer === "huge") return limit ? { safe: true, memory: 0, seconds: 0 } : { safe: false, memory: HUGE_BYTES, seconds: 0 };
  const memory = DRIP_BYTES;
  if (peer === "silent") return deadline === "none" ? { safe: false, memory, seconds: Infinity } : { safe: true, memory, seconds: DEADLINE_S };
  if (deadline === "message") return { safe: true, memory, seconds: DEADLINE_S };
  // Every byte arrives in time for a deadline that starts again at each read.
  return { safe: false, memory, seconds: DRIP_BYTES * DRIP_S };
}

export interface State {
  framing: Framing;
  cuts: string[];
  /** Cuts the reader has tried with the current framing. */
  layouts: number;
  brokenByReader: boolean;
  prediction: Prediction | null;
  revealed: boolean;
  peer: Peer;
  limit: boolean;
  deadline: Deadline;
}

export type Action =
  | { type: "cut"; id: string }
  | { type: "preset"; preset: Preset }
  | { type: "framing"; framing: Framing }
  | { type: "predict"; value: Prediction }
  | { type: "peer"; peer: Peer }
  | { type: "limit"; on: boolean }
  | { type: "deadline"; deadline: Deadline }
  | { type: "reset" };

export const init = (): State => ({
  framing: "none", cuts: preset("local"), layouts: 1, brokenByReader: false, prediction: null, revealed: false,
  peer: "huge", limit: false, deadline: "none",
});

export const results = (s: State) => parse(s.framing, reads(s.framing, s.cuts));
export const allRight = (s: State) => {
  const r = results(s);
  return r.length === MESSAGES.length && r.every((x) => x.verdict === "right");
};

const arranged = (s: State, cuts: string[]): State => {
  const n = { ...s, cuts, layouts: s.layouts + 1, revealed: true };
  return { ...n, brokenByReader: s.brokenByReader || !allRight(n) };
};

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "cut":
      return arranged(s, s.cuts.includes(a.id) ? s.cuts.filter((c) => c !== a.id) : [...s.cuts, a.id]);
    case "preset":
      return arranged(s, preset(a.preset));
    case "framing":
      return a.framing === s.framing ? s : { ...s, framing: a.framing, layouts: 1 };
    case "predict":
      return s.revealed ? s : { ...s, prediction: a.value };
    case "peer":
      return { ...s, peer: a.peer };
    case "limit":
      return { ...s, limit: a.on };
    case "deadline":
      return { ...s, deadline: a.deadline };
    case "reset":
      return init();
  }
}
