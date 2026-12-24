// Purpose: after this, the reader can answer "what does UDP keep, what can go wrong with a
// datagram, and how do I design a message so that it does not matter?"
// Insight: UDP keeps message boundaries and promises nothing else. The same losses ruin a message
// that carries a change and barely touch one that carries the current value and a number.
//
// One pod reports its requests in flight. Eight datagrams cross a link where the reader decides
// what happens to each. Three message designs receive exactly the same arrivals.

export type Fault = "ok" | "lost" | "late" | "twice";
export const FAULTS: Fault[] = ["ok", "lost", "late", "twice"];
/** Change in requests in flight carried by each report. */
export const CHANGES = [3, 2, 4, -1, 5, -2, 3, -4];
/** Reports sent afterwards with "Send another report"; these always arrive. */
export const LATER = [2, -1, 3];
export const TOTALS = [...CHANGES, ...LATER].reduce<number[]>((a, c) => [...a, (a.at(-1) ?? 0) + c], []);

const SEND_GAP = 10;
const DELAY = 5;
const LATE_BY = 24;
const COPY_BY = 14;

export type Design = "change" | "total" | "numbered";
export const DESIGNS: Design[] = ["change", "total", "numbered"];
export const DESIGN_NAME: Record<Design, string> = {
  change: "The change",
  total: "The total",
  numbered: "The total and a number",
};

export interface Arrival { n: number; t: number; copy: boolean }
export type Prediction = "right" | "next" | "never";

export interface State {
  faults: Fault[];
  later: number;
  design: Design;
  cursor: number;
  prediction: Prediction | null;
  revealed: boolean;
}

export type Action =
  | { type: "fault"; n: number }
  | { type: "preset"; preset: "clean" | "lose" | "swap" | "copy" | "rough" }
  | { type: "design"; design: Design }
  | { type: "next" }
  | { type: "toEnd" }
  | { type: "rewind" }
  | { type: "another" }
  | { type: "predict"; value: Prediction }
  | { type: "reset" };

const clean = (): Fault[] => CHANGES.map(() => "ok");
const withFaults = (f: Record<number, Fault>): Fault[] => clean().map((x, i) => f[i + 1] ?? x);

export const PRESETS: Record<"clean" | "lose" | "swap" | "copy" | "rough", Fault[]> = {
  clean: clean(),
  lose: withFaults({ 3: "lost" }),
  swap: withFaults({ 7: "late" }),
  copy: withFaults({ 5: "twice" }),
  rough: withFaults({ 2: "lost", 5: "twice", 7: "late" }),
};

export const init = (): State => ({ faults: PRESETS.lose, later: 0, design: "change", cursor: 0, prediction: null, revealed: false });

/** Datagram numbers start at 1. */
export function arrivals(faults: Fault[], later: number): Arrival[] {
  const out: Arrival[] = [];
  faults.forEach((f, i) => {
    const t = i * SEND_GAP + DELAY;
    if (f === "lost") return;
    out.push({ n: i + 1, t: f === "late" ? t + LATE_BY : t, copy: false });
    if (f === "twice") out.push({ n: i + 1, t: t + COPY_BY, copy: true });
  });
  // The later reports leave well after the first eight have all landed.
  for (let k = 0; k < later; k++) {
    const i = faults.length + k;
    out.push({ n: i + 1, t: (i + 4) * SEND_GAP + DELAY, copy: false });
  }
  return out.sort((a, b) => a.t - b.t);
}

export const change = (n: number) => [...CHANGES, ...LATER][n - 1];
export const total = (n: number) => TOTALS[n - 1];
export const signed = (v: number) => (v < 0 ? `−${-v}` : `+${v}`);

export function payload(d: Design, n: number): string {
  if (d === "change") return `api-7 ${signed(change(n))}`;
  if (d === "total") return `api-7 ${total(n)}`;
  return `api-7 #${n} ${total(n)}`;
}

/** What each receiver shows after the given arrivals, and what it did with each one. */
export function receive(d: Design, got: Arrival[]): { value: number; steps: { value: number; used: boolean }[] } {
  let value = 0, last = 0;
  const steps = got.map((a) => {
    let used = true;
    if (d === "change") value += change(a.n);
    else if (d === "total") value = total(a.n);
    else if (a.n > last) { value = total(a.n); last = a.n; }
    else used = false;
    return { value, used };
  });
  return { value, steps };
}

export const truth = (st: State) => total(CHANGES.length + st.later);

/** Reads made by the same reports sent over TCP: everything arrives in order, cut anywhere. */
export const TCP_READ = 20;
export function tcpReads(faults: Fault[]): string[] {
  const msgs = faults.map((_, i) => `api-7 ${signed(CHANGES[i])}↵`);
  // Bytes behind a missing segment wait for the resend, so the stream arrives in two bursts.
  const hole = faults.findIndex((f) => f === "lost" || f === "late");
  const bursts = hole <= 0 ? [msgs.join("")] : [msgs.slice(0, hole).join(""), msgs.slice(hole).join("")];
  return bursts.flatMap((b) => b.match(new RegExp(`.{1,${TCP_READ}}`, "g")) ?? []);
}

export const count = (faults: Fault[], f: Fault) => faults.filter((x) => x === f).length;

export function step(s: State, a: Action): State {
  const max = (st: State) => arrivals(st.faults, st.later).length;
  const reveal = (st: State): State =>
    st.cursor >= max(st) && st.later > 0 && st.faults.includes("lost") ? { ...st, revealed: true } : st;
  switch (a.type) {
    case "fault": {
      const f = s.faults[a.n - 1];
      const faults = s.faults.map((x, i) => (i === a.n - 1 ? FAULTS[(FAULTS.indexOf(f) + 1) % FAULTS.length] : x));
      return { ...s, faults, later: 0, cursor: 0 };
    }
    case "preset":
      return { ...s, faults: PRESETS[a.preset], later: 0, cursor: 0 };
    case "design":
      return { ...s, design: a.design };
    case "next":
      return reveal({ ...s, cursor: Math.min(max(s), s.cursor + 1) });
    case "toEnd":
      return reveal({ ...s, cursor: max(s) });
    case "rewind":
      return { ...s, cursor: 0, later: 0 };
    case "another": {
      if (s.later >= LATER.length) return s;
      const n = { ...s, later: s.later + 1 };
      return reveal({ ...n, cursor: max(n) });
    }
    case "predict":
      return s.revealed ? s : { ...s, prediction: a.value };
    case "reset":
      return init();
  }
}
